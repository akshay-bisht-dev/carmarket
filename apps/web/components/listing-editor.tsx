'use client';

import Link from 'next/link';

import { useEffect, useMemo, useState } from 'react';
import { Check, FileText, Trash2, Upload } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { dateTime, inr } from '@/lib/format';
import { Badge, ErrorNote, Field, Loading, Notice } from './ui';
import { useApp } from './providers';
import { PhoneVerify } from './phone-verify';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Mode = 'seller' | 'dealer';
interface ModelRow { id: string; name: string; slug: string; brand: { id: string; name: string; slug: string } }

const STATES = ['AP', 'AR', 'AS', 'BR', 'CG', 'DL', 'GA', 'GJ', 'HR', 'HP', 'JH', 'KA', 'KL', 'MP', 'MH', 'MN', 'ML', 'MZ', 'NL', 'OD', 'PB', 'RJ', 'SK', 'TN', 'TS', 'TR', 'UP', 'UK', 'WB', 'CH', 'JK', 'LA', 'PY'];

function useCatalog() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    api<{ items: ModelRow[] }>('/catalog/models').then((r) => setModels(r.items)).catch(() => undefined);
    api('/geo/cities').then(setCities).catch(() => undefined);
  }, []);
  return { models, cities };
}

export function ListingEditor({ mode, id }: { mode: Mode; id?: string }) {
  const base = mode === 'dealer' ? '/dealer/inventory' : '/me/listings';
  const dealer = mode === 'dealer';
  const { me } = useApp();
  const { models, cities } = useCatalog();
  const [listing, setListing] = useState<any>(null);
  const [loading, setLoading] = useState(!!id);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [brandId, setBrandId] = useState('');
  const [modelSlug, setModelSlug] = useState('');
  const [variants, setVariants] = useState<Array<{ id: string; name: string; fuel: string; transmission: string; exShowroomPaise: number }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [f, setF] = useState<any>({ type: 'USED', variantId: '', year: new Date().getFullYear() - 3, kmDriven: 30000, ownerCount: 1, color: '', registrationState: '', registrationNumber: '', vin: '', insuranceValidTill: '', price: '', negotiable: true, description: '', cityId: '', pincode: '', branchId: '', stockCount: 1, externalRef: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [docType, setDocType] = useState('RC');
  const [submitted, setSubmitted] = useState<string | null>(null);

  const reload = async (lid = id) => {
    if (!lid) return;
    const l = await api(`${base}/${lid}`, { dealer });
    setListing(l);
    return l;
  };

  useEffect(() => {
    if (dealer) api('/dealer/branches', { dealer: true }).then((b) => setBranches(b)).catch(() => undefined);
  }, [dealer]);

  useEffect(() => {
    if (!id) return;
    reload()
      .then((l: any) => {
        setF({
          type: l.type,
          variantId: l.variantId,
          year: l.year,
          kmDriven: l.kmDriven,
          ownerCount: l.ownerCount,
          color: l.color ?? '',
          registrationState: l.registrationState ?? '',
          registrationNumber: l.registrationNumber ?? '',
          vin: l.vin ?? '',
          insuranceValidTill: l.insuranceValidTill ? l.insuranceValidTill.slice(0, 10) : '',
          price: String(l.pricePaise / 100),
          negotiable: l.negotiable,
          description: l.description ?? '',
          cityId: l.cityId,
          pincode: l.pincode ?? '',
          branchId: l.branchId ?? '',
          stockCount: l.stockCount,
          externalRef: l.externalRef ?? '',
        });
        setBrandId(l.brandId);
      })
      .catch((e) => setErr(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefill model after the catalogue loads
  useEffect(() => {
    if (listing && models.length && !modelSlug) {
      const m = models.find((x) => x.id === listing.modelId);
      if (m) setModelSlug(m.slug);
    }
  }, [listing, models, modelSlug]);

  const brands = useMemo(() => [...new Map(models.map((m) => [m.brand.id, m.brand])).values()], [models]);
  const brandModels = models.filter((m) => m.brand.id === brandId);

  useEffect(() => {
    const m = models.find((x) => x.slug === modelSlug && x.brand.id === brandId);
    if (!m) return setVariants([]);
    api(`/catalog/models/${m.brand.slug}/${m.slug}`).then((d: any) => setVariants(d.generations.flatMap((g: any) => g.variants))).catch(() => undefined);
  }, [modelSlug, brandId, models]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  const saveDetails = async () => {
    setBusy(true);
    setErr(null);
    try {
      const n = (v: string) => (v === '' ? null : v);
      const body: any = {
        variantId: f.variantId,
        year: Number(f.year),
        kmDriven: f.type === 'NEW' ? 0 : Number(f.kmDriven),
        ownerCount: f.type === 'NEW' ? 0 : Number(f.ownerCount),
        color: n(f.color),
        registrationState: n(f.registrationState),
        registrationNumber: f.type === 'NEW' ? null : n(f.registrationNumber),
        vin: n(f.vin),
        insuranceValidTill: f.insuranceValidTill ? new Date(f.insuranceValidTill).toISOString() : null,
        price: Number(f.price),
        negotiable: f.negotiable,
        description: n(f.description),
        pincode: n(f.pincode),
        ...(f.cityId ? { cityId: f.cityId } : {}),
      };
      if (dealer) Object.assign(body, { branchId: f.branchId || undefined, stockCount: Number(f.stockCount), externalRef: n(f.externalRef) });
      if (!id && !listing) {
        if (dealer) body.type = f.type;
        const l = await api(base, { method: 'POST', body, dealer });
        setListing(l);
        // Update the address without remounting the editor, so the seller stays on the next step
        // (a router navigation would mount a fresh editor and could reset the step mid-upload).
        window.history.replaceState(null, '', dealer ? `/dealer/inventory/${l.id}` : `/account/listings/${l.id}`);
      } else {
        const l = await api(`${base}/${listing.id}`, { method: 'PATCH', body, dealer });
        setListing({ ...listing, ...l });
        if (l.status === 'PENDING_APPROVAL' && listing.status === 'ACTIVE') setSubmitted('Your changes need re-approval. The listing is back in the review queue.');
      }
      setStep(2);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const upload = async (files: FileList | null, kind: 'photos' | 'doc') => {
    if (!files?.length || !listing) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      if (kind === 'photos') Array.from(files).forEach((x) => fd.append('photos', x));
      else fd.append('file', files[0]);
      await api(kind === 'photos' ? `${base}/${listing.id}/photos` : `${base}/${listing.id}/documents?type=${docType}`, { method: 'POST', form: fd, dealer });
      await reload(listing.id);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const l = await api(`${base}/${listing.id}/submit`, { method: 'POST', dealer });
      setListing({ ...listing, ...l });
      setSubmitted(l.status === 'ACTIVE' ? 'Published! Your car is now live on CarMarket.' : 'Submitted for review. Our team checks every listing — usually within one working day. We will notify you.');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;
  if (mode === 'seller' && me && !me.phoneVerified)
    return (
      <div className="card max-w-lg p-6">
        <h2 className="h2 mb-2">Verify your mobile number</h2>
        <PhoneVerify />
      </div>
    );

  const year = new Date().getFullYear();
  const editable = !listing || ['DRAFT', 'REJECTED', 'INACTIVE', 'EXPIRED', 'ACTIVE', 'PENDING_APPROVAL'].includes(listing.status);
  const steps = ['Car details', 'Photos', 'Documents', 'Review & submit'];

  return (
    <div className="space-y-5">
      {listing && (
        <div className="flex flex-wrap items-center gap-3">
          <Badge value={listing.status} />
          <span className="font-medium">{listing.title}</span>
          {listing.status === 'ACTIVE' && <Link href={`/cars/${listing.slug}`} className="text-sm text-brand-700">View live listing →</Link>}
        </div>
      )}
      {listing?.status === 'REJECTED' && listing.rejectionReason && <Notice tone="warn">Rejected: {listing.rejectionReason}. Fix the details and submit again.</Notice>}
      {submitted && <Notice tone="success">{submitted}</Notice>}

      <ol className="flex flex-wrap gap-2">
        {steps.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              disabled={!listing && i > 0}
              onClick={() => setStep((i + 1) as 1 | 2 | 3 | 4)}
              className={`chip ${step === i + 1 ? 'chip-on' : ''}`}
            >
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>
      <ErrorNote error={err} />

      {step === 1 && (
        <form
          className="card grid gap-4 p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveDetails();
          }}
        >
          {dealer && !listing && (
            <Field label="Condition">
              <select className="input" value={f.type} onChange={set('type')}>
                <option value="USED">Used</option>
                <option value="NEW">New</option>
              </select>
            </Field>
          )}
          <Field label="Brand">
            <select className="input" value={brandId} onChange={(e) => { setBrandId(e.target.value); setModelSlug(''); setF({ ...f, variantId: '' }); }} required disabled={!editable}>
              <option value="">Select brand</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Model">
            <select className="input" value={modelSlug} onChange={(e) => { setModelSlug(e.target.value); setF({ ...f, variantId: '' }); }} required disabled={!brandId}>
              <option value="">Select model</option>
              {brandModels.map((m) => <option key={m.id} value={m.slug}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Variant">
            <select className="input" value={f.variantId} onChange={set('variantId')} required disabled={!variants.length}>
              <option value="">Select variant</option>
              {variants.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.fuel.toLowerCase()} · {v.transmission.toLowerCase()}</option>)}
            </select>
          </Field>
          <Field label="Manufacturing year">
            <select className="input" value={f.year} onChange={set('year')}>
              {Array.from({ length: 25 }, (_, i) => year + 1 - i).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          {f.type === 'USED' && (
            <>
              <Field label="Kilometres driven"><input className="input" type="number" min={0} value={f.kmDriven} onChange={set('kmDriven')} required /></Field>
              <Field label="Number of owners">
                <select className="input" value={f.ownerCount} onChange={set('ownerCount')}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
              <Field label="Registration number" hint="Kept private — buyers see only the state code">
                <input className="input uppercase" value={f.registrationNumber} onChange={set('registrationNumber')} placeholder="MH12AB1234" required={!dealer} />
              </Field>
              <Field label="Registration state">
                <select className="input" value={f.registrationState} onChange={set('registrationState')}>
                  <option value="">—</option>
                  {STATES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="Insurance valid till"><input className="input" type="date" value={f.insuranceValidTill} onChange={set('insuranceValidTill')} /></Field>
            </>
          )}
          <Field label="VIN / chassis number (optional)" hint="Encrypted, never shown publicly"><input className="input uppercase" maxLength={20} value={f.vin} onChange={set('vin')} /></Field>
          <Field label="Colour"><input className="input" value={f.color} onChange={set('color')} /></Field>
          <Field label="Price (₹)" hint={f.price ? inr(Number(f.price) * 100) : undefined}>
            <input className="input" type="number" min={10000} value={f.price} onChange={set('price')} required />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.negotiable} onChange={set('negotiable')} /> Price negotiable</label>
          {dealer ? (
            <>
              <Field label="Branch">
                <select className="input" value={f.branchId} onChange={set('branchId')} required>
                  <option value="">Select branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
              <Field label="Units in stock"><input className="input" type="number" min={0} value={f.stockCount} onChange={set('stockCount')} /></Field>
              <Field label="Stock reference (optional)" hint="Used to match rows in bulk imports"><input className="input" value={f.externalRef} onChange={set('externalRef')} /></Field>
            </>
          ) : (
            <Field label="City">
              <select className="input" value={f.cityId} onChange={set('cityId')} required>
                <option value="">Select city</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="PIN code"><input className="input" inputMode="numeric" maxLength={6} pattern="\d{6}" value={f.pincode} onChange={set('pincode')} /></Field>
          <div className="sm:col-span-2">
            <Field label="Description"><textarea className="input" rows={4} maxLength={5000} value={f.description} onChange={set('description')} placeholder="Service history, condition, accessories, reason for selling…" /></Field>
          </div>
          <div className="sm:col-span-2">
            <button className="btn btn-primary" disabled={busy}>{listing ? 'Save & continue' : 'Create draft & continue'}</button>
          </div>
        </form>
      )}

      {step === 2 && listing && (
        <div className="card p-5">
          <p className="mb-3 text-sm text-slate-600">Add clear photos: front, rear, both sides, interior, dashboard (odometer) and tyres. JPEG/PNG/WebP up to 8 MB each.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {listing.photos?.map((p: any) => (
              <div key={p.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                <button
                  className="absolute right-1 top-1 rounded-full bg-white/90 p-1.5 text-red-600 shadow"
                  aria-label="Delete photo"
                  onClick={async () => {
                    await api(`${base}/${listing.id}/photos/${p.id}`, { method: 'DELETE', dealer }).catch((e) => setErr(errorMessage(e)));
                    reload(listing.id);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-brand-500">
              <Upload size={20} /> Add photos
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => upload(e.target.files, 'photos')} disabled={busy} />
            </label>
          </div>
          <button className="btn btn-primary mt-4" onClick={() => setStep(3)} disabled={!listing.photos?.length}>Continue</button>
        </div>
      )}

      {step === 3 && listing && (
        <div className="card space-y-4 p-5">
          <p className="text-sm text-slate-600">
            {dealer ? 'Attach vehicle documents (optional for dealers).' : 'Upload your Registration Certificate (RC) to prove ownership. Documents are stored privately and seen only by our verification team.'}
          </p>
          <ul className="space-y-2">
            {listing.documents?.map((d: any) => (
              <li key={d.id} className="flex items-center gap-2 text-sm">
                <FileText size={16} /> {d.type} — {d.originalName} <Badge value={d.status} />
                {d.reviewNote && <span className="text-xs text-red-700">{d.reviewNote}</span>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Document type">
              <select className="input" value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="RC">Registration certificate (RC)</option>
                <option value="INSURANCE">Insurance</option>
                <option value="PUC">PUC certificate</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
            <label className="btn btn-secondary cursor-pointer">
              <Upload size={16} /> Upload PDF or image
              <input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" onChange={(e) => upload(e.target.files, 'doc')} disabled={busy} />
            </label>
          </div>
          <button className="btn btn-primary" onClick={() => setStep(4)}>Continue</button>
        </div>
      )}

      {step === 4 && listing && (
        <div className="card space-y-4 p-5">
          <ul className="space-y-1 text-sm">
            <li className="flex items-center gap-2"><Check size={16} className="text-green-600" /> {listing.title} — {inr(listing.pricePaise)}</li>
            <li className="flex items-center gap-2">{listing.photos?.length ? <Check size={16} className="text-green-600" /> : '✗'} {listing.photos?.length ?? 0} photos</li>
            {!dealer && <li className="flex items-center gap-2">{listing.documents?.some((d: any) => d.type === 'RC') ? <Check size={16} className="text-green-600" /> : '✗'} RC uploaded</li>}
          </ul>
          {['DRAFT', 'REJECTED', 'INACTIVE', 'EXPIRED'].includes(listing.status) ? (
            <button className="btn btn-primary" disabled={busy} onClick={submit}>{dealer ? 'Publish' : 'Submit for approval'}</button>
          ) : (
            <p className="muted">Status: {listing.status.replace(/_/g, ' ').toLowerCase()}.</p>
          )}
          {listing.statusHistory?.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-semibold">History</p>
              <ul className="text-xs text-slate-600">
                {listing.statusHistory.map((h: any) => (
                  <li key={h.id}>{dateTime(h.createdAt)} — {h.fromStatus ?? 'new'} → {h.toStatus}{h.note ? ` (${h.note})` : ''}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
