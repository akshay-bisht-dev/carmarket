/* Development/demo seed. Run: npm run db:seed -- --reset   (wipes all data first) */
import bcrypt from 'bcryptjs';
import { type ListingStatus } from '@prisma/client';
import { createPrismaClient } from '../src/lib/prisma.js';
import { CATALOG, CITIES, PERMISSIONS, ROAD_TAX, ROLES, STATES } from './catalog-data.js';
import { putObject } from '../src/lib/storage.js';
import { blindIndex, encrypt } from '../src/lib/crypto.js';
import { creditWallet } from '../src/modules/wallet.js';
import { invalidate, redis } from '../src/lib/redis.js';

const prisma = createPrismaClient();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const paise = (r: number) => BigInt(Math.round(r * 100));
const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rnd = rand(42);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;

const COLOURS: Array<[string, string]> = [['Pearl White', '#f1f1ef'], ['Midnight Black', '#22252b'], ['Fiery Red', '#c0392b'], ['Ocean Blue', '#2c5aa0'], ['Silky Silver', '#b8bcc2'], ['Grey', '#6b7078'], ['Bronze', '#8a6a46']];

function carSvg(colour: string, label: string, sub: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2f7"/><stop offset="1" stop-color="#d9e0ea"/></linearGradient></defs>
<rect width="800" height="500" fill="url(#bg)"/><ellipse cx="400" cy="372" rx="300" ry="18" fill="#000" opacity=".12"/>
<path d="M120 330 C120 290 150 270 200 262 L280 200 C300 184 330 176 360 176 L500 176 C540 176 570 190 600 214 L650 254 C690 262 700 290 700 330 Z" fill="${colour}" stroke="#1d232b" stroke-width="4"/>
<path d="M300 206 L360 192 L470 192 L470 254 L250 254 Z" fill="#9fb3c8" stroke="#1d232b" stroke-width="3"/><path d="M490 192 L540 196 L600 246 L490 254 Z" fill="#9fb3c8" stroke="#1d232b" stroke-width="3"/>
<circle cx="245" cy="332" r="44" fill="#1d232b"/><circle cx="245" cy="332" r="20" fill="#9aa3ad"/><circle cx="575" cy="332" r="44" fill="#1d232b"/><circle cx="575" cy="332" r="20" fill="#9aa3ad"/>
<text x="400" y="440" font-family="system-ui,sans-serif" font-size="30" font-weight="700" text-anchor="middle" fill="#1d232b">${esc(label)}</text>
<text x="400" y="472" font-family="system-ui,sans-serif" font-size="18" text-anchor="middle" fill="#4a5563">${esc(sub)} · sample photo</text></svg>`;
}

async function reset() {
  const tables = await prisma.$queryRaw<Array<{ schemaname: string; tablename: string }>>`
    SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('marketplace','cms') AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.schemaname}"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  // Cached catalogue/geo data now points at deleted rows, and rate-limit counters belong to the old data set.
  for (const pattern of ['catalog:*', 'geo:*', 'rl:*']) await invalidate(pattern);
}

async function main() {
  const doReset = process.argv.includes('--reset');
  if ((await prisma.user.count()) > 0 && !doReset) {
    console.log('Database already has data. Re-run with --reset to wipe and reseed.');
    return;
  }
  if (doReset) await reset();
  console.log('Seeding…');

  // ── RBAC ──
  for (const [key, description] of PERMISSIONS) await prisma.permission.create({ data: { key, description } });
  const perms = await prisma.permission.findMany();
  const roles: Record<string, string> = {};
  for (const r of ROLES) {
    const role = await prisma.role.create({ data: { key: r.key, name: r.name, description: r.description, privileged: r.privileged, isSystem: true } });
    roles[r.key] = role.id;
    const keys = r.permissions === '*' ? perms.map((p) => p.key) : r.permissions;
    await prisma.rolePermission.createMany({ data: perms.filter((p) => keys.includes(p.key)).map((p) => ({ roleId: role.id, permissionId: p.id })) });
  }

  // ── Geography ──
  for (const [code, name, nameHi] of STATES) await prisma.state.create({ data: { code, name, nameHi } });
  const cityIds: Record<string, { id: string; lat: number; lng: number; state: string; pins: string[] }> = {};
  for (const [name, nameHi, stateCode, lat, lng, isPopular, pins] of CITIES) {
    const c = await prisma.city.create({ data: { name, nameHi, slug: slug(name), stateCode, lat, lng, isPopular } });
    cityIds[name] = { id: c.id, lat, lng, state: stateCode, pins: pins.map((p) => p[0]) };
    for (const [code, area, plat, plng] of pins) await prisma.pincode.create({ data: { code, cityId: c.id, area, lat: plat, lng: plng } });
  }
  for (const [stateCode, fuel, min, max, ratePercent, fee] of ROAD_TAX)
    await prisma.roadTaxRule.create({ data: { stateCode, fuel, minPricePaise: paise(min), maxPricePaise: max === null ? null : paise(max), ratePercent, flatFeePaise: paise(fee) } });

  // ── Catalogue ──
  const variants: Array<{ id: string; brandId: string; modelId: string; brand: string; model: string; name: string; price: number; fuel: never; trans: never; body: never; brandSlug: string; modelSlug: string }> = [];
  for (const [bi, b] of CATALOG.entries()) {
    const brand = await prisma.brand.create({ data: { name: b.brand, slug: slug(b.brand), country: b.country, sortOrder: bi } });
    for (const m of b.models) {
      const model = await prisma.model.create({ data: { brandId: brand.id, name: m.name, slug: slug(m.name), bodyType: m.body, description: m.desc } });
      const gen = await prisma.generation.create({ data: { modelId: model.id, name: `${m.gen[0]} (${m.gen[1]}–present)`, startYear: m.gen[1] } });
      for (const v of m.variants) {
        const specs = {
          Dimensions: { 'Length (mm)': m.length, 'Width (mm)': m.width, 'Height (mm)': m.height, 'Wheelbase (mm)': m.wheelbase, 'Boot space (litres)': m.boot || null },
          Safety: { 'Global NCAP rating': m.ncap ? `${m.ncap} stars` : null, Airbags: v.features.includes('Six airbags') ? 6 : 2 },
          ...(v.kwh ? { Battery: { 'Capacity (kWh)': v.kwh, 'Claimed range (km)': v.range ?? null, 'DC fast charging': 'Yes' } } : {}),
        };
        const variant = await prisma.variant.create({
          data: { generationId: gen.id, name: v.name, slug: slug(v.name), fuel: v.fuel, transmission: v.trans, engineCc: v.cc, batteryKwh: v.kwh, powerBhp: v.bhp, torqueNm: v.nm, seating: v.seats, mileageKmpl: v.kmpl, rangeKm: v.range, exShowroomPaise: paise(v.price), specs, features: v.features },
        });
        variants.push({ id: variant.id, brandId: brand.id, modelId: model.id, brand: b.brand, model: m.name, name: v.name, price: v.price, fuel: v.fuel as never, trans: v.trans as never, body: m.body as never, brandSlug: brand.slug, modelSlug: model.slug });
        // City-wise prices: verified for Pune & Mumbai, estimates elsewhere; one historical revision for price history.
        for (const [city, factor, verified] of [['Pune', 1, true], ['Mumbai', 1.005, true], ['New Delhi', 0.985, false], ['Bengaluru', 1.01, false]] as const) {
          const past = new Date(Date.now() - 120 * 86400_000);
          const now = new Date(Date.now() - 20 * 86400_000);
          await prisma.cityPrice.create({ data: { variantId: variant.id, cityId: cityIds[city]!.id, exShowroomPaise: paise(Math.round(v.price * factor * 0.97)), kind: verified ? 'VERIFIED' : 'ESTIMATE', source: verified ? 'Dealer price list (sample)' : 'Estimated from national price', effectiveFrom: past, effectiveTo: now } });
          await prisma.cityPrice.create({ data: { variantId: variant.id, cityId: cityIds[city]!.id, exShowroomPaise: paise(Math.round(v.price * factor)), kind: verified ? 'VERIFIED' : 'ESTIMATE', source: verified ? 'Dealer price list (sample)' : 'Estimated from national price', effectiveFrom: now } });
        }
      }
    }
  }

  // ── Plans ──
  const plan = async (code: string, name: string, tier: number, interval: 'MONTHLY' | 'QUARTERLY' | 'YEARLY', price: number, credits: number, maxListings: number, maxStaff: number, featuredSlots: number, features: string[]) =>
    prisma.plan.create({ data: { code, name, tier, interval, pricePaise: paise(price), leadCreditsPerCycle: credits, maxListings, maxStaff, featuredSlots, features } });
  const free = await plan('FREE', 'Free', 0, 'MONTHLY', 0, 3, 5, 2, 0, ['5 live listings', '3 lead credits / month', 'Dealer profile page']);
  await plan('STARTER_M', 'Starter', 1, 'MONTHLY', 2999, 25, 50, 5, 1, ['50 live listings', '25 lead credits / month', '1 featured slot', 'Bulk CSV import']);
  await plan('STARTER_Q', 'Starter', 1, 'QUARTERLY', 8499, 80, 50, 5, 1, ['50 live listings', '80 lead credits / quarter', '1 featured slot', 'Bulk CSV import']);
  const growth = await plan('GROWTH_M', 'Growth', 2, 'MONTHLY', 7999, 80, 200, 15, 5, ['200 live listings', '80 lead credits / month', '5 featured slots', 'CRM & follow-ups', 'Branch management']);
  await plan('GROWTH_Y', 'Growth', 2, 'YEARLY', 79990, 1000, 200, 15, 5, ['200 live listings', '1,000 lead credits / year', '5 featured slots', 'CRM & follow-ups', 'Two months free']);
  await plan('ENTERPRISE_Y', 'Enterprise', 3, 'YEARLY', 199990, 3000, 2000, 100, 25, ['2,000 live listings', '3,000 lead credits / year', '25 featured slots', 'Dedicated account manager']);
  await prisma.creditPack.createMany({ data: [{ name: 'Top-up 10', credits: 10, pricePaise: paise(1500) }, { name: 'Top-up 50', credits: 50, pricePaise: paise(6500) }, { name: 'Top-up 100', credits: 100, pricePaise: paise(12000) }] });

  // ── Users ──
  const pw = await bcrypt.hash('Password@123', 12);
  const user = async (name: string, email: string, phone: string | null, roleKeys: string[]) => {
    // Demo accounts are backdated (20–180 days) so they look established: fraud checks treat
    // accounts younger than `fraud.newAccountHours` as new, and reports show realistic sign-up dates.
    const joined = new Date(Date.now() - (20 + rnd() * 160) * 86_400_000);
    const u = await prisma.user.create({ data: { name, email, phone, passwordHash: pw, createdAt: joined, emailVerifiedAt: joined, phoneVerifiedAt: phone ? joined : null, referralCode: slug(name).replace(/-/g, '').slice(0, 6).toUpperCase() + Math.floor(rnd() * 90 + 10) } });
    await prisma.userRole.createMany({ data: ['CUSTOMER', ...roleKeys].map((k) => ({ userId: u.id, roleId: roles[k]! })) });
    for (const purpose of ['TERMS', 'PRIVACY']) await prisma.consent.create({ data: { userId: u.id, purpose, granted: true, version: '2026-01' } });
    return u;
  };
  await user('Asha Admin', 'admin@carmarket.local', '+919800000001', ['SUPER_ADMIN']);
  await user('Manoj Moderator', 'moderator@carmarket.local', '+919800000002', ['MODERATOR']);
  await user('Farah Finance', 'finance@carmarket.local', '+919800000003', ['FINANCE']);
  await user('Sunil Support', 'support@carmarket.local', '+919800000004', ['SUPPORT']);
  const owner = await user('Rohan Deshmukh', 'dealer@carmarket.local', '+919811111111', ['DEALER']);
  const sales = await user('Priya Kulkarni', 'sales@carmarket.local', '+919811111112', ['DEALER']);
  const owner2 = await user('Vikram Shah', 'dealer2@carmarket.local', '+919822222222', ['DEALER']);
  const pendingOwner = await user('Neha Iyer', 'newdealer@carmarket.local', '+919833333333', ['DEALER']);
  const customer = await user('Ananya Sharma', 'customer@carmarket.local', '+919876543210', []);
  const seller = await user('Karan Mehta', 'seller@carmarket.local', '+919876500000', []);
  await user('Unverified Umesh', 'unverified@carmarket.local', null, []);

  // ── Dealers ──
  const mkDealer = async (o: { owner: string; name: string; legal: string; gstin: string; state: string; phone: string; brands: string[]; status: 'VERIFIED' | 'PENDING'; branches: Array<[string, string, string, string]> }) => {
    const d = await prisma.dealer.create({
      data: { legalName: o.legal, displayName: o.name, slug: slug(o.name), gstin: o.gstin, pan: o.gstin.slice(2, 12), stateCode: o.state, phone: o.phone, whatsapp: o.phone, email: `contact@${slug(o.name)}.example`, description: `${o.name} — trusted new and pre-owned cars with transparent pricing.`, brandsSold: o.brands, status: o.status, verifiedAt: o.status === 'VERIFIED' ? new Date() : null, ratingAvg: o.status === 'VERIFIED' ? 4.4 : 0, ratingCount: o.status === 'VERIFIED' ? 2 : 0 },
    });
    const branches = [];
    for (const [i, [bname, city, address, pin]] of o.branches.entries()) {
      const c = cityIds[city]!;
      const p = await prisma.pincode.findUnique({ where: { code: pin } });
      branches.push(await prisma.dealerBranch.create({ data: { dealerId: d.id, name: bname, address, cityId: c.id, pincode: pin, lat: p?.lat ?? c.lat, lng: p?.lng ?? c.lng, phone: o.phone, whatsapp: o.phone, hours: 'Mon–Sun 9:30–19:30', isPrimary: i === 0 } }));
    }
    await prisma.dealerMember.create({ data: { dealerId: d.id, userId: o.owner, role: 'OWNER' } });
    await prisma.wallet.create({ data: { dealerId: d.id } });
    await prisma.dealerPerformance.create({ data: { dealerId: d.id, score: 60 } });
    return { d, branches };
  };
  const hub = await mkDealer({ owner: owner.id, name: 'Pune Auto Hub', legal: 'Pune Auto Hub Private Limited', gstin: '27AABCP1234Q1Z5', state: 'MH', phone: '+919811111111', brands: ['maruti-suzuki', 'hyundai', 'tata'], status: 'VERIFIED', branches: [['Baner Showroom', 'Pune', 'Survey 12, Baner Road, Baner', '411045'], ['Viman Nagar Pre-Owned', 'Pune', 'Nagar Road, Viman Nagar', '411014'], ['Thane Outlet', 'Thane', 'Ghodbunder Road, Thane West', '400601']] });
  await prisma.dealerMember.create({ data: { dealerId: hub.d.id, userId: sales.id, role: 'SALES', branchId: hub.branches[0]!.id, permissions: ['inventory.read', 'inventory.write', 'leads.read', 'leads.write'] } });
  const mumbai = await mkDealer({ owner: owner2.id, name: 'Mumbai Motors', legal: 'Mumbai Motors LLP', gstin: '27AAFFM5678R1Z2', state: 'MH', phone: '+919822222222', brands: ['mahindra', 'kia', 'toyota'], status: 'VERIFIED', branches: [['Andheri Showroom', 'Mumbai', 'SV Road, Andheri West', '400050'], ['Pune Branch', 'Pune', 'Hinjewadi Phase 1', '411057']] });
  // Rohan also manages a second dealership (a user can manage multiple dealerships).
  await prisma.dealerMember.create({ data: { dealerId: mumbai.d.id, userId: owner.id, role: 'MANAGER' } });
  const blr = await mkDealer({ owner: owner2.id, name: 'Bengaluru Car Point', legal: 'BCP Automobiles Pvt Ltd', gstin: '29AACCB9876K1Z1', state: 'KA', phone: '+919844444444', brands: ['honda', 'mg', 'hyundai'], status: 'VERIFIED', branches: [['Koramangala', 'Bengaluru', '80 Feet Road, Koramangala', '560034']] });
  await mkDealer({ owner: pendingOwner.id, name: 'Delhi Drive Deals', legal: 'Delhi Drive Deals Pvt Ltd', gstin: '07AADCD4321M1Z9', state: 'DL', phone: '+919833333333', brands: ['maruti-suzuki'], status: 'PENDING', branches: [['Rohini', 'New Delhi', 'Sector 9, Rohini', '110085']] });

  const now = new Date();
  for (const d of [hub.d, mumbai.d, blr.d]) {
    const sub = await prisma.subscription.create({ data: { dealerId: d.id, planId: growth.id, status: 'ACTIVE', currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000) } });
    await prisma.$transaction((tx) => creditWallet(tx, d.id, { currency: 'CREDIT', amount: 80n, type: 'PLAN_CREDITS', referenceType: 'Subscription', referenceId: sub.id, description: 'Growth plan credits (seed)' }));
    await prisma.$transaction((tx) => creditWallet(tx, d.id, { currency: 'INR', amount: paise(5000), type: 'TOPUP', description: 'Opening balance (seed)' }));
  }
  const pend = await prisma.dealer.findFirstOrThrow({ where: { status: 'PENDING' } });
  await prisma.subscription.create({ data: { dealerId: pend.id, planId: free.id, status: 'ACTIVE', currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000) } });
  await prisma.document.create({ data: { ownerId: pendingOwner.id, dealerId: pend.id, type: 'GST_CERTIFICATE', storageKey: `seed/dealers/${pend.id}/gst.pdf`, originalName: 'gst-certificate.pdf', mimeType: 'application/pdf', sizeBytes: 1024, sha256: 'seed' } });
  await putObject(`seed/dealers/${pend.id}/gst.pdf`, Buffer.from('%PDF-1.4\n% sample GST certificate placeholder\n'), { private: true, contentType: 'application/pdf' });

  // ── Listings ──
  let n = 0;
  const makeListing = async (o: { v: (typeof variants)[0]; type: 'NEW' | 'USED'; dealer?: { d: { id: string }; branches: Array<{ id: string; cityId: string; pincode: string; lat: number; lng: number }> }; sellerId?: string; city?: string; status?: ListingStatus; featured?: boolean }) => {
    n++;
    const year = o.type === 'NEW' ? now.getFullYear() : now.getFullYear() - 1 - Math.floor(rnd() * 7);
    const age = now.getFullYear() - year;
    const km = o.type === 'NEW' ? 0 : Math.round((age * (8000 + rnd() * 9000)) / 100) * 100;
    const factor = o.type === 'NEW' ? 1 : Math.max(0.3, 0.88 - age * 0.08 - rnd() * 0.05);
    const price = Math.round((o.v.price * factor) / 1000) * 1000;
    const branch = o.dealer ? pick(o.dealer.branches) : null;
    const c = branch ? { id: branch.cityId, lat: branch.lat, lng: branch.lng, pin: branch.pincode } : (() => {
      const x = cityIds[o.city ?? 'Pune']!;
      return { id: x.id, lat: x.lat + (rnd() - 0.5) * 0.08, lng: x.lng + (rnd() - 0.5) * 0.08, pin: x.pins[0]! };
    })();
    const [colour, hex] = pick(COLOURS);
    const title = `${year} ${o.v.brand} ${o.v.model} ${o.v.name}`;
    const status = o.status ?? 'ACTIVE';
    const reg = o.type === 'USED' ? `MH12${String.fromCharCode(65 + Math.floor(rnd() * 26))}${String.fromCharCode(65 + Math.floor(rnd() * 26))}${1000 + Math.floor(rnd() * 8999)}` : null;
    const l = await prisma.listing.create({
      data: {
        slug: `${slug(title)}-${n.toString(36)}${Math.floor(rnd() * 1e6).toString(36)}`,
        type: o.type, sellerType: o.dealer ? 'DEALER' : 'INDIVIDUAL', dealerId: o.dealer?.d.id, branchId: branch?.id, sellerUserId: o.sellerId,
        variantId: o.v.id, brandId: o.v.brandId, modelId: o.v.modelId, fuel: o.v.fuel, transmission: o.v.trans, bodyType: o.v.body,
        title, description: o.type === 'NEW' ? `Brand-new ${o.v.model} ${o.v.name} in ${colour}. Ask for the latest offers and exchange bonus.` : `Well-maintained ${o.v.model} in ${colour}. ${age < 3 ? 'Under manufacturer warranty.' : 'Full service history available.'} ${pick(['Single owner, driven gently.', 'Non-accidental, original paint.', 'New tyres fitted recently.', 'All documents clear, insurance valid.'])}`,
        year, kmDriven: km, ownerCount: o.type === 'NEW' ? 0 : 1 + Math.floor(rnd() * 2), color: colour,
        registrationState: o.type === 'USED' ? cityIds[Object.keys(cityIds).find((k) => cityIds[k]!.id === c.id) ?? 'Pune']!.state : null,
        registrationNumber: reg ? encrypt(reg) : null,
        registrationHash: blindIndex('registration', reg),
        pricePaise: paise(price), priceKind: 'VERIFIED', stockCount: o.type === 'NEW' ? 2 + Math.floor(rnd() * 6) : 1,
        cityId: c.id, pincode: c.pin, lat: c.lat, lng: c.lng, status,
        approvedAt: status === 'ACTIVE' ? now : null, publishedAt: status === 'ACTIVE' ? new Date(now.getTime() - rnd() * 20 * 86400_000) : null,
        expiresAt: status === 'ACTIVE' && o.type === 'USED' ? new Date(now.getTime() + 80 * 86400_000) : null,
        featuredUntil: o.featured ? new Date(now.getTime() + 7 * 86400_000) : null, viewCount: Math.floor(rnd() * 400),
        externalRef: o.dealer ? `STK-${1000 + n}` : null,
      },
    });
    const svg = carSvg(hex, `${o.v.brand} ${o.v.model}`, `${o.v.name} · ${colour}`);
    for (const angle of [0, 1]) {
      const obj = await putObject(`seed/${l.id}-${angle}.svg`, Buffer.from(angle ? svg.replace('<svg ', '<svg style="transform:scaleX(-1)" ') : svg), { private: false, contentType: 'image/svg+xml' });
      await prisma.listingPhoto.create({ data: { listingId: l.id, url: obj.url!, sortOrder: angle } });
    }
    await prisma.listingPriceHistory.create({ data: { listingId: l.id, pricePaise: paise(Math.round(price * 1.04)), priceKind: 'VERIFIED', createdAt: new Date(now.getTime() - 25 * 86400_000) } });
    await prisma.listingPriceHistory.create({ data: { listingId: l.id, pricePaise: paise(price), priceKind: 'VERIFIED' } });
    await prisma.listingStatusHistory.create({ data: { listingId: l.id, toStatus: status, note: 'Seeded' } });
    return l;
  };
  const by = (brand: string) => variants.filter((v) => v.brand === brand);
  for (const v of [...by('Maruti Suzuki'), ...by('Hyundai'), ...by('Tata')].filter((_, i) => i % 2 === 0)) await makeListing({ v, type: 'NEW', dealer: hub, featured: rnd() > 0.8 });
  for (let i = 0; i < 14; i++) await makeListing({ v: pick(variants), type: 'USED', dealer: hub, featured: i < 2 });
  for (const v of [...by('Mahindra'), ...by('Kia'), ...by('Toyota')].filter((_, i) => i % 2 === 0)) await makeListing({ v, type: 'NEW', dealer: mumbai });
  for (let i = 0; i < 10; i++) await makeListing({ v: pick(variants), type: 'USED', dealer: mumbai, featured: i === 0 });
  for (const v of [...by('Honda'), ...by('MG')]) await makeListing({ v, type: 'NEW', dealer: blr });
  for (let i = 0; i < 8; i++) await makeListing({ v: pick(variants), type: 'USED', dealer: blr });
  for (const city of ['Pune', 'Mumbai', 'New Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Ahmedabad', 'Kolkata', 'Jaipur', 'Gurugram'])
    await makeListing({ v: pick(variants), type: 'USED', sellerId: seller.id, city });
  const pendingListing = await makeListing({ v: variants.find((v) => v.model === 'Swift')!, type: 'USED', sellerId: seller.id, city: 'Pune', status: 'PENDING_APPROVAL' });
  await putObject(`seed/listings/${pendingListing.id}/rc.pdf`, Buffer.from('%PDF-1.4\n% sample RC placeholder\n'), { private: true, contentType: 'application/pdf' });
  await prisma.document.create({ data: { ownerId: seller.id, listingId: pendingListing.id, type: 'RC', storageKey: `seed/listings/${pendingListing.id}/rc.pdf`, originalName: 'rc-book.pdf', mimeType: 'application/pdf', sizeBytes: 1024, sha256: 'seed' } });
  await makeListing({ v: pick(variants), type: 'USED', dealer: hub, status: 'PENDING_APPROVAL' });

  // ── Engagement ──
  const someListings = await prisma.listing.findMany({ where: { status: 'ACTIVE', type: 'USED' }, take: 4 });
  for (const l of someListings.slice(0, 3)) await prisma.favourite.create({ data: { userId: customer.id, listingId: l.id } });
  await prisma.savedSearch.create({ data: { userId: customer.id, name: 'Automatic SUVs in Pune under ₹15 lakh', query: { type: 'USED', bodyType: ['SUV'], transmission: ['AUTOMATIC', 'AMT', 'CVT', 'DCT'], city: 'pune', maxPrice: 1_500_000 } } });
  const creta = await prisma.model.findFirstOrThrow({ where: { slug: 'creta' } });
  const nexon = await prisma.model.findFirstOrThrow({ where: { slug: 'nexon' } });
  await prisma.modelReview.create({ data: { userId: customer.id, modelId: creta.id, rating: 5, title: 'Comfortable and loaded with features', body: 'Have driven the diesel automatic for 18,000 km. Ride quality is excellent, the cabin is quiet and the mileage in the city is around 15 km/l.', ownership: 'OWNER', status: 'PUBLISHED' } });
  await prisma.modelReview.create({ data: { userId: seller.id, modelId: creta.id, rating: 4, title: 'Great all-rounder', body: 'Strong engine and good after-sales network. Rear seat could have more thigh support but overall a very good family SUV.', ownership: 'TEST_DRIVE', status: 'PUBLISHED' } });
  await prisma.modelReview.create({ data: { userId: customer.id, modelId: nexon.id, rating: 4, title: 'Safe and punchy', body: 'Five-star safety and a punchy turbo engine. The DCT is smooth in traffic. Infotainment occasionally lags but the updates have helped.', ownership: 'OWNER', status: 'PENDING' } });

  // A lead on a dealer listing and a model-level lead
  const hubListing = await prisma.listing.findFirstOrThrow({ where: { dealerId: hub.d.id, status: 'ACTIVE', type: 'USED' } });
  const lead = await prisma.lead.create({ data: { type: 'ENQUIRY', customerId: customer.id, listingId: hubListing.id, modelId: hubListing.modelId, cityId: hubListing.cityId, currentDealerId: hub.d.id, name: customer.name!, phone: customer.phone!, email: customer.email, message: 'Is the price negotiable? Can I see it this weekend?', status: 'ACCEPTED' } });
  await prisma.leadAssignment.create({ data: { leadId: lead.id, dealerId: hub.d.id, status: 'ACCEPTED', reason: 'Listing owner', respondBy: new Date(now.getTime() + 1800_000), acceptedAt: now } });
  await prisma.leadActivity.createMany({ data: [{ leadId: lead.id, type: 'SYSTEM', note: 'Lead created (ENQUIRY)' }, { leadId: lead.id, actorId: owner.id, type: 'CALL', note: 'Spoke to customer, visit planned Saturday' }, { leadId: lead.id, actorId: owner.id, type: 'FOLLOW_UP', note: 'Confirm Saturday visit', dueAt: new Date(now.getTime() + 86400_000) }] });
  await prisma.dealerReview.create({ data: { userId: customer.id, dealerId: hub.d.id, rating: 5, body: 'Transparent pricing and quick paperwork.', status: 'PUBLISHED' } });
  await prisma.dealerOffer.create({ data: { dealerId: hub.d.id, modelId: (await prisma.model.findFirstOrThrow({ where: { slug: 'swift' } })).id, title: 'Year-end cash discount', description: 'Plus exchange bonus on any old car.', discountPaise: paise(25000), validFrom: now, validTo: new Date(now.getTime() + 30 * 86400_000) } });
  await prisma.dealerOffer.create({ data: { dealerId: mumbai.d.id, modelId: (await prisma.model.findFirstOrThrow({ where: { slug: 'xuv700' } })).id, title: 'Free extended warranty', discountPaise: paise(30000), validFrom: now, validTo: new Date(now.getTime() + 20 * 86400_000) } });

  // ── Partners (fictional) ──
  const fin1 = await prisma.servicePartner.create({ data: { type: 'FINANCE', name: 'Sahyadri Auto Finance', slug: 'sahyadri-auto-finance' } });
  const fin2 = await prisma.servicePartner.create({ data: { type: 'FINANCE', name: 'Pragati Car Loans', slug: 'pragati-car-loans' } });
  const ins1 = await prisma.servicePartner.create({ data: { type: 'INSURANCE', name: 'SecureDrive Insurance', slug: 'securedrive-insurance' } });
  const ins2 = await prisma.servicePartner.create({ data: { type: 'INSURANCE', name: 'Kavach General', slug: 'kavach-general' } });
  await prisma.servicePartner.create({ data: { type: 'INSPECTION', name: 'TrustCheck Inspections', slug: 'trustcheck-inspections' } });
  await prisma.partnerOffer.createMany({ data: [
    { partnerId: fin1.id, title: 'New car loan', interestRateMin: 8.75, interestRateMax: 10.5, maxTenureMonths: 84, maxLtvPercent: 90, processingFeePercent: 0.5, highlights: ['Up to 90% on-road funding', 'Approval in 24 hours'] },
    { partnerId: fin1.id, title: 'Used car loan', interestRateMin: 11.5, interestRateMax: 14, maxTenureMonths: 60, maxLtvPercent: 80, processingFeePercent: 1, highlights: ['Cars up to 8 years old'] },
    { partnerId: fin2.id, title: 'Zero-foreclosure car loan', interestRateMin: 9.1, interestRateMax: 11, maxTenureMonths: 84, maxLtvPercent: 85, processingFeePercent: 0.25, highlights: ['No foreclosure charges after 12 EMIs'] },
    { partnerId: ins1.id, title: 'Comprehensive + zero dep', premiumFromPaise: paise(14999), coverType: 'ZERO_DEP', highlights: ['Cashless at 4,000+ garages', 'Roadside assistance'] },
    { partnerId: ins2.id, title: 'Comprehensive', premiumFromPaise: paise(11499), coverType: 'COMPREHENSIVE', highlights: ['Instant policy issuance'] },
  ] });

  // ── CMS ──
  const page = (slugv: string, locale: string, title: string, body: string) => prisma.cmsPage.create({ data: { slug: slugv, locale, title, body, status: 'PUBLISHED', publishedAt: now, seoDescription: title } });
  await page('about', 'en', 'About CarMarket', 'CarMarket connects car buyers with verified dealers and individual sellers across India.\n\n## Why CarMarket\n\n- Every used-car listing is reviewed before it goes live.\n- Dealers are verified before they can publish or receive leads.\n- Prices are clearly marked as **verified** or **estimated**.');
  await page('about', 'hi', 'CarMarket के बारे में', 'CarMarket पूरे भारत में कार खरीदारों को सत्यापित डीलरों और व्यक्तिगत विक्रेताओं से जोड़ता है।\n\n- हर पुरानी कार की लिस्टिंग प्रकाशित होने से पहले जाँची जाती है।\n- डीलर सत्यापन के बाद ही लिस्टिंग प्रकाशित कर सकते हैं।');
  await page('privacy', 'en', 'Privacy policy', 'We collect only what we need to run the marketplace. You can download your data or request deletion from **Account → Privacy**.\n\n## What we collect\n\nAccount details, listings you create, enquiries you send, and consent choices.\n\n## Your rights\n\nAccess, correction, erasure and withdrawal of consent.');
  await page('terms', 'en', 'Terms of use', 'By using CarMarket you agree to list accurate information and to contact sellers only about the vehicles listed.');
  await page('contact', 'en', 'Contact us', 'Email support@carmarket.local or call 1800-000-000 (Mon–Sat, 9am–7pm).');
  await prisma.cmsArticle.createMany({ data: [
    { slug: 'buying-a-used-car-checklist', locale: 'en', title: 'Buying a used car: a 12-point checklist', excerpt: 'What to inspect, which documents to ask for and how to negotiate.', body: '## Documents\n\nAsk for the RC, insurance, PUC and service records.\n\n## Inspection\n\nCheck for uneven panel gaps, tyre wear and warning lights.', tags: ['used', 'guide'], authorName: 'CarMarket Editorial', status: 'PUBLISHED', publishedAt: now },
    { slug: 'on-road-price-explained', locale: 'en', title: 'On-road price explained', excerpt: 'Ex-showroom, road tax, registration and insurance — what makes up the price you pay.', body: 'The on-road price is the ex-showroom price plus road tax, registration charges, insurance and, above ₹10 lakh, 1% TCS.', tags: ['pricing', 'guide'], authorName: 'CarMarket Editorial', status: 'PUBLISHED', publishedAt: now },
    { slug: 'on-road-price-explained', locale: 'hi', title: 'ऑन-रोड कीमत समझें', excerpt: 'एक्स-शोरूम, रोड टैक्स, रजिस्ट्रेशन और बीमा।', body: 'ऑन-रोड कीमत = एक्स-शोरूम + रोड टैक्स + रजिस्ट्रेशन + बीमा।', tags: ['pricing'], authorName: 'CarMarket', status: 'PUBLISHED', publishedAt: now },
  ] });
  await prisma.cmsBanner.createMany({ data: [
    { placement: 'HOME_HERO', locale: 'en', title: 'Find the right car, at the right price', subtitle: 'New and verified used cars from trusted dealers near you.', ctaLabel: 'Browse cars', ctaUrl: '/cars', status: 'PUBLISHED' },
    { placement: 'HOME_HERO', locale: 'hi', title: 'सही कार, सही कीमत पर', subtitle: 'आपके पास के भरोसेमंद डीलरों से नई और जाँची हुई पुरानी कारें।', ctaLabel: 'कारें देखें', ctaUrl: '/cars', status: 'PUBLISHED' },
  ] });

  const counts = { listings: await prisma.listing.count(), variants: variants.length, dealers: await prisma.dealer.count(), users: await prisma.user.count() };
  console.log('Seed complete', counts);
  console.log('Demo logins (password: Password@123): admin@, moderator@, finance@, support@, dealer@, sales@, dealer2@, newdealer@, customer@, seller@carmarket.local');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redis().quit().catch(() => undefined);
  });
