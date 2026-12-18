'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/components/providers';
import { ErrorNote, Field, Notice, Stat } from '@/components/ui';
import { PhoneVerify } from '@/components/phone-verify';
import { useApi } from '@/lib/hooks';

export default function AccountHome() {
  const { me, reload, setLocale, locale } = useApp();
  const [name, setName] = useState(me?.name ?? '');
  const [cityId, setCityId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cities = useApi<Array<{ id: string; name: string }>>('/geo/cities');
  const leads = useApi<{ total: number }>('/leads/mine?pageSize=1');
  const favs = useApi<unknown[]>('/me/favourites');
  const listings = useApi<unknown[]>('/me/listings');
  const full = useApi<{ city: { id: string } | null }>('/auth/me');
  useEffect(() => {
    if (full.data?.city) setCityId(full.data.city.id);
  }, [full.data]);
  if (!me) return null;
  return (
    <div className="space-y-6">
      <h1 className="h1">Hello{me.name ? `, ${me.name.split(' ')[0]}` : ''}</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/account/enquiries"><Stat label="Enquiries" value={leads.data?.total ?? '—'} /></Link>
        <Link href="/account/favourites"><Stat label="Saved cars" value={favs.data?.length ?? '—'} /></Link>
        <Link href="/account/listings"><Stat label="My listings" value={listings.data?.length ?? '—'} /></Link>
      </div>
      {!me.phoneVerified && (
        <div className="card p-5">
          <h2 className="h2 mb-2">Verify your mobile number</h2>
          <PhoneVerify />
        </div>
      )}
      {me.dealerships.length === 0 && (
        <Notice>Are you a car dealer? <Link href="/dealer/onboarding" className="font-semibold underline">Register your dealership</Link> to list inventory and receive leads.</Notice>
      )}
      <form
        className="card grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await api('/auth/me', { method: 'PATCH', body: { name, cityId: cityId || null } });
            await reload();
            setMsg('Profile saved');
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <h2 className="h2 sm:col-span-2">Profile</h2>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} /></Field>
        <Field label="Home city">
          <select className="input" value={cityId} onChange={(e) => setCityId(e.target.value)}>
            <option value="">—</option>
            {cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Email"><input className="input" value={me.email ?? ''} disabled /></Field>
        <Field label="Mobile"><input className="input" value={me.phone ?? ''} disabled /></Field>
        <Field label="Language">
          <select className="input" value={locale} onChange={(e) => setLocale(e.target.value as 'en' | 'hi')}>
            <option value="en">English</option>
            <option value="hi">हिंदी</option>
          </select>
        </Field>
        <div className="flex items-end gap-3 sm:col-span-2">
          <button className="btn btn-primary">Save</button>
          {msg && <span className="text-sm text-green-700">{msg}</span>}
        </div>
        <div className="sm:col-span-2"><ErrorNote error={err} /></div>
      </form>
    </div>
  );
}
