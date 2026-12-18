'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { inr } from '@/lib/format';
import { BODY_TYPES, FUELS, TRANSMISSIONS } from '@/lib/i18n';
import { Badge, ErrorNote, Notice } from '@/components/ui';
import { CrudSection, PageHead, rupees } from '@/components/admin/kit';
import { opts, SpecForm, type FieldSpec } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
const yes = (b: boolean) => (b ? 'Active' : <span className="muted">Hidden</span>);

const brandSpec: FieldSpec[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'country', label: 'Country', nullable: true },
  { name: 'logoUrl', label: 'Logo URL', nullable: true },
  { name: 'sortOrder', label: 'Sort order', type: 'number' },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];
const modelSpec: FieldSpec[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'bodyType', label: 'Body type', type: 'select', options: opts(BODY_TYPES), required: true },
  { name: 'imageUrl', label: 'Image URL', nullable: true },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
  { name: 'description', label: 'Description', type: 'textarea', nullable: true },
];
const genSpec: FieldSpec[] = [
  { name: 'name', label: 'Name (e.g. 2nd gen)', required: true },
  { name: 'startYear', label: 'Start year', type: 'number', required: true },
  { name: 'endYear', label: 'End year (blank if current)', type: 'number', nullable: true },
];
const variantSpec: FieldSpec[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'exShowroom', label: 'Ex-showroom (₹, national reference)', type: 'number', nullable: true },
  { name: 'fuel', label: 'Fuel', type: 'select', options: opts(FUELS), required: true },
  { name: 'transmission', label: 'Transmission', type: 'select', options: opts(TRANSMISSIONS), required: true },
  { name: 'engineCc', label: 'Engine (cc)', type: 'number', nullable: true },
  { name: 'batteryKwh', label: 'Battery (kWh)', type: 'number', nullable: true },
  { name: 'powerBhp', label: 'Power (bhp)', type: 'number', nullable: true },
  { name: 'torqueNm', label: 'Torque (Nm)', type: 'number', nullable: true },
  { name: 'mileageKmpl', label: 'Mileage (km/l)', type: 'number', nullable: true },
  { name: 'rangeKm', label: 'EV range (km)', type: 'number', nullable: true },
  { name: 'seating', label: 'Seating', type: 'number', required: true },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
  { name: 'features', label: 'Features', type: 'list' },
  { name: 'specs', label: 'Specification sheet (JSON: {"Section": {"Item": value}})', type: 'json' },
];
const citySpec: FieldSpec[] = [
  { name: 'name', label: 'Name', required: true },
  { name: 'nameHi', label: 'Name (Hindi)' },
  { name: 'stateCode', label: 'State code (2 letters)', required: true },
  { name: 'lat', label: 'Latitude', type: 'number', required: true },
  { name: 'lng', label: 'Longitude', type: 'number', required: true },
  { name: 'isPopular', label: 'Popular city', type: 'checkbox' },
];

export default function AdminCatalog() {
  const [tab, setTab] = useState<'vehicles' | 'cities'>('vehicles');
  return (
    <div>
      <PageHead title="Catalogue" sub="Brands → models → generations → variants, plus cities and PIN codes">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {(['vehicles', 'cities'] as const).map((t) => <button key={t} className={`rounded-md px-3 py-1.5 text-sm capitalize ${tab === t ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => setTab(t)}>{t === 'vehicles' ? 'Vehicles' : 'Cities & PIN codes'}</button>)}
        </div>
      </PageHead>
      {tab === 'vehicles' ? <Vehicles /> : <Cities />}
    </div>
  );
}

function Vehicles() {
  const [brandId, setBrandId] = useState('');
  const [modelId, setModelId] = useState('');
  const [genId, setGenId] = useState('');
  const models = useApi<any[]>(brandId ? `/admin/catalog/models?brandId=${brandId}` : null);
  const model = models.data?.find((m) => m.id === modelId);
  const gen = model?.generations.find((g: any) => g.id === genId);
  return (
    <>
      <CrudSection<any>
        title="Brands"
        listPath="/admin/catalog/brands"
        createPath="/admin/catalog/brands"
        updatePath={(b) => `/admin/catalog/brands/${b.id}`}
        spec={brandSpec}
        cols={[
          ['Brand', (b) => <button className={`font-medium ${b.id === brandId ? 'text-brand-700 underline' : ''}`} onClick={() => { setBrandId(b.id); setModelId(''); setGenId(''); }}>{b.name}</button>],
          ['Country', (b) => b.country ?? '—'],
          ['Models', (b) => b._count?.models ?? 0, 'text-right'],
          ['Order', (b) => b.sortOrder, 'text-right'],
          ['Status', (b) => yes(b.isActive)],
        ]}
      />
      {!brandId && <Notice>Select a brand to manage its models.</Notice>}
      {brandId && (
        <CrudSection<any>
          title="Models"
          rows={models.data ?? []}
          onChanged={models.reload}
          listPath={null}
          createPath="/admin/catalog/models"
          updatePath={(m) => `/admin/catalog/models/${m.id}`}
          spec={modelSpec}
          toBody={(b, editing) => (editing ? b : { ...b, brandId })}
          cols={[
            ['Model', (m) => <button className={`font-medium ${m.id === modelId ? 'text-brand-700 underline' : ''}`} onClick={() => { setModelId(m.id); setGenId(''); }}>{m.name}</button>],
            ['Body', (m) => m.bodyType],
            ['Generations', (m) => m.generations.length, 'text-right'],
            ['Status', (m) => yes(m.isActive)],
          ]}
        />
      )}
      {model && (
        <CrudSection<any>
          title={`Generations — ${model.name}`}
          rows={model.generations}
          onChanged={models.reload}
          listPath={null}
          createPath="/admin/catalog/generations"
          updatePath={(g) => `/admin/catalog/generations/${g.id}`}
          spec={genSpec}
          toBody={(b, editing) => (editing ? b : { ...b, modelId })}
          cols={[
            ['Generation', (g) => <button className={`font-medium ${g.id === genId ? 'text-brand-700 underline' : ''}`} onClick={() => setGenId(g.id)}>{g.name}</button>],
            ['Years', (g) => `${g.startYear}–${g.endYear ?? 'present'}`],
            ['Variants', (g) => g._count?.variants ?? 0, 'text-right'],
          ]}
        />
      )}
      {gen && (
        <CrudSection<any>
          key={gen.id}
          title={`Variants — ${model.name} ${gen.name}`}
          listPath={`/admin/catalog/variants?generationId=${gen.id}`}
          createPath="/admin/catalog/variants"
          updatePath={(v) => `/admin/catalog/variants/${v.id}`}
          spec={variantSpec}
          toInitial={(v) => ({ ...v, exShowroom: rupees(v.exShowroomPaise) })}
          toBody={(b, editing) => (editing ? b : { ...b, generationId: gen.id })}
          cols={[
            ['Variant', (v) => <strong>{v.name}</strong>],
            ['Powertrain', (v) => `${v.fuel} · ${v.transmission}${v.engineCc ? ` · ${v.engineCc}cc` : ''}${v.batteryKwh ? ` · ${v.batteryKwh}kWh` : ''}`],
            ['Ex-showroom', (v) => (v.exShowroomPaise ? inr(v.exShowroomPaise) : '—'), 'text-right'],
            ['Seats', (v) => v.seating, 'text-right'],
            ['Status', (v) => yes(v.isActive)],
          ]}
        />
      )}
    </>
  );
}

function Cities() {
  const [q, setQ] = useState('');
  return (
    <>
      <input className="input mb-3 w-64" placeholder="Search cities…" value={q} onChange={(e) => setQ(e.target.value)} />
      <CrudSection<any>
        key={q}
        title="Cities"
        listPath={`/geo/cities${q ? `?q=${encodeURIComponent(q)}` : ''}`}
        createPath="/admin/catalog/cities"
        updatePath={(c) => `/admin/catalog/cities/${c.id}`}
        spec={citySpec}
        toBody={(b, editing) => (editing && !b.nameHi ? { ...b, nameHi: null } : b)}
        cols={[
          ['City', (c) => <><strong>{c.name}</strong> {c.nameHi && <span className="muted">({c.nameHi})</span>}</>],
          ['State', (c) => c.stateCode],
          ['Coordinates', (c) => `${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}`],
          ['Popular', (c) => (c.isPopular ? <Badge value="POPULAR" /> : '—')],
        ]}
      />
      <Pincode />
    </>
  );
}

function Pincode() {
  const [lookup, setLookup] = useState('');
  const [found, setFound] = useState<any>(null);
  const [saved, setSaved] = useState(false);
  const { error, run } = useAction();
  const cities = useApi<any[]>('/geo/cities');
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">PIN codes</h2>
      <div className="mb-4 flex gap-2">
        <input className="input w-40" placeholder="6-digit PIN" maxLength={6} value={lookup} onChange={(e) => setLookup(e.target.value.replace(/\D/g, ''))} />
        <button className="btn btn-secondary" disabled={lookup.length !== 6} onClick={async () => { setFound(null); setFound((await run(() => api(`/geo/pincodes/${lookup}`))) ?? 'none'); }}>Look up</button>
      </div>
      <ErrorNote error={error} />
      {found && found !== 'none' && <p className="mb-4 text-sm">{found.code} → {found.city?.name ?? found.cityId} {found.area ? `(${found.area})` : ''} at {found.lat}, {found.lng}</p>}
      <div className="card p-4">
        <p className="muted mb-3 text-sm">Add or update a PIN code. Existing codes are overwritten.</p>
        {saved && <Notice tone="success">Saved.</Notice>}
        <SpecForm
          spec={[
            { name: 'code', label: 'PIN code', required: true },
            { name: 'cityId', label: 'City', type: 'select', required: true, options: (cities.data ?? []).map((c) => ({ value: c.id, label: c.name })) },
            { name: 'area', label: 'Area' },
            { name: 'lat', label: 'Latitude', type: 'number', required: true },
            { name: 'lng', label: 'Longitude', type: 'number', required: true },
          ]}
          onSubmit={async (b) => { setSaved(false); await api('/admin/catalog/pincodes', { method: 'POST', body: b }); setSaved(true); }}
        />
      </div>
    </section>
  );
}
