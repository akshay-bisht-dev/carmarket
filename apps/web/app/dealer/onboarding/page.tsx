'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/components/providers';
import { useDealer } from '@/components/dealer-context';
import { ErrorNote, Field, Notice } from '@/components/ui';
import { PhoneVerify } from '@/components/phone-verify';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Onboarding() {
  const { me, reload } = useApp();
  const { switchTo } = useDealer();
  const router = useRouter();
  const [states, setStates] = useState<Array<{ code: string; name: string }>>([]);
  const [cities, setCities] = useState<Array<{ id: string; name: string; stateCode: string }>>([]);
  const [brands, setBrands] = useState<Array<{ name: string; slug: string }>>([]);
  const [f, setF] = useState<any>({ legalName: '', displayName: '', gstin: '', pan: '', stateCode: 'MH', phone: '', whatsapp: '', email: '', website: '', description: '', brandsSold: [] as string[] });
  const [b, setB] = useState({ name: 'Main showroom', address: '', cityId: '', pincode: '', hours: 'Mon–Sun 10:00–19:00' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/geo/states').then(setStates).catch(() => undefined);
    api('/geo/cities').then(setCities).catch(() => undefined);
    api('/catalog/brands').then(setBrands).catch(() => undefined);
  }, []);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="h1">Register your dealership</h1>
      <p className="muted mt-1">Free to start. After registration, upload your GST certificate and PAN — our team verifies dealerships before listings go live or leads are shared (usually within 1–2 working days).</p>
      {me && !me.phoneVerified && (
        <div className="card mt-6 p-5">
          <h2 className="h2 mb-2">First, verify your mobile number</h2>
          <PhoneVerify />
        </div>
      )}
      <form
        className="card mt-6 grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const d = await api('/dealer/register', {
              method: 'POST',
              body: {
                legalName: f.legalName,
                displayName: f.displayName,
                gstin: opt(f.gstin),
                pan: opt(f.pan),
                stateCode: f.stateCode,
                phone: f.phone,
                whatsapp: opt(f.whatsapp),
                email: opt(f.email),
                website: opt(f.website),
                description: opt(f.description),
                brandsSold: f.brandsSold,
                branch: { name: b.name, address: b.address, cityId: b.cityId, pincode: b.pincode, hours: opt(b.hours), phone: f.phone },
              },
            });
            await reload();
            switchTo(d.id);
            router.push('/dealer/profile?welcome=1');
          } catch (x) {
            setErr(errorMessage(x));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="h2 sm:col-span-2">Business details</h2>
        <Field label="Legal name (as on GST certificate)"><input className="input" value={f.legalName} onChange={set('legalName')} required minLength={3} /></Field>
        <Field label="Display name"><input className="input" value={f.displayName} onChange={set('displayName')} required minLength={2} /></Field>
        <Field label="GSTIN" hint="15 characters, e.g. 27AABCP1234Q1Z5"><input className="input uppercase" maxLength={15} value={f.gstin} onChange={set('gstin')} /></Field>
        <Field label="PAN"><input className="input uppercase" maxLength={10} value={f.pan} onChange={set('pan')} /></Field>
        <Field label="State">
          <select className="input" value={f.stateCode} onChange={set('stateCode')}>
            {states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Business phone"><input className="input" type="tel" value={f.phone} onChange={set('phone')} required /></Field>
        <Field label="WhatsApp (optional)"><input className="input" type="tel" value={f.whatsapp} onChange={set('whatsapp')} /></Field>
        <Field label="Email (optional)"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Website (optional)"><input className="input" type="url" placeholder="https://" value={f.website} onChange={set('website')} /></Field>
        <div className="sm:col-span-2">
          <span className="label">Brands you sell or service</span>
          <div className="flex flex-wrap gap-1.5">
            {brands.map((br) => {
              const on = f.brandsSold.includes(br.slug);
              return (
                <button type="button" key={br.slug} className={`chip ${on ? 'chip-on' : ''}`} onClick={() => setF({ ...f, brandsSold: on ? f.brandsSold.filter((x: string) => x !== br.slug) : [...f.brandsSold, br.slug] })}>
                  {br.name}
                </button>
              );
            })}
          </div>
        </div>
        <div className="sm:col-span-2"><Field label="About your dealership (optional)"><textarea className="input" rows={3} value={f.description} onChange={set('description')} /></Field></div>

        <h2 className="h2 sm:col-span-2">Main branch</h2>
        <Field label="Branch name"><input className="input" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} required /></Field>
        <Field label="City">
          <select className="input" value={b.cityId} onChange={(e) => setB({ ...b, cityId: e.target.value })} required>
            <option value="">Select</option>
            {cities.filter((c) => c.stateCode === f.stateCode).concat(cities.filter((c) => c.stateCode !== f.stateCode)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2"><Field label="Address"><input className="input" value={b.address} onChange={(e) => setB({ ...b, address: e.target.value })} required minLength={5} /></Field></div>
        <Field label="PIN code"><input className="input" inputMode="numeric" maxLength={6} value={b.pincode} onChange={(e) => setB({ ...b, pincode: e.target.value })} required pattern="\d{6}" /></Field>
        <Field label="Opening hours"><input className="input" value={b.hours} onChange={(e) => setB({ ...b, hours: e.target.value })} /></Field>
        <div className="sm:col-span-2 space-y-3">
          <ErrorNote error={err} />
          <Notice>You start on the Free plan (5 listings, 3 lead credits a month). Upgrade any time.</Notice>
          <button className="btn btn-primary" disabled={busy}>Register dealership</button>
        </div>
      </form>
    </div>
  );
}
