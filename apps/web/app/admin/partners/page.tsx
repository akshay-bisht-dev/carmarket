'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime, inr, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal } from '@/components/ui';
import { CrudSection, DataTable, PageHead } from '@/components/admin/kit';
import { opts, SpecForm } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminPartners() {
  const cities = useApi<any[]>('/geo/cities?popular=true');
  const cityOpts = (cities.data ?? []).map((c) => ({ value: c.id, label: c.name }));
  return (
    <div>
      <PageHead title="Service partners" sub="Inspection, finance and insurance partners, their offers and the enquiries routed to them" />
      <CrudSection<any>
        title="Partners"
        listPath="/admin/partners"
        createPath="/admin/partners"
        updatePath={(p) => `/admin/partners/${p.id}`}
        spec={[
          { name: 'type', label: 'Type', type: 'select', options: opts(['INSPECTION', 'FINANCE', 'INSURANCE']), required: true },
          { name: 'name', label: 'Name', required: true },
          { name: 'email', label: 'Email' },
          { name: 'phone', label: 'Phone' },
          { name: 'logoUrl', label: 'Logo URL', wide: true },
          { name: 'isActive', label: 'Active', type: 'checkbox' },
          { name: 'cityIds', label: 'Cities served (none = all)', type: 'multiselect', options: cityOpts },
        ]}
        toInitial={(p) => ({ ...p, email: p.email ?? '', phone: p.phone ?? '', logoUrl: p.logoUrl ?? '' })}
        cols={[
          ['Partner', (p) => <strong>{p.name}</strong>],
          ['Type', (p) => <Badge value={p.type} />],
          ['Offers', (p) => (p.offers?.length ? p.offers.map((o: any) => <p key={o.id} className="text-xs">{o.title}{o.interestRateMin ? ` · ${o.interestRateMin}–${o.interestRateMax}%` : ''}{o.premiumFromPaise ? ` · from ${inr(o.premiumFromPaise)}` : ''}</p>) : <span className="muted">None</span>)],
          ['Cities', (p) => (p.cityIds.length ? p.cityIds.length : 'All')],
          ['Status', (p) => (p.isActive ? 'Active' : <span className="muted">Inactive</span>)],
        ]}
        extraActions={(p, reload) => (p.type !== 'INSPECTION' ? <AddOffer partner={p} onDone={reload} /> : null)}
      />
      <Enquiries />
    </div>
  );
}

function AddOffer({ partner, onDone }: { partner: any; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const finance = partner.type === 'FINANCE';
  return (
    <>
      <button className="btn btn-ghost" onClick={() => setOpen(true)}>Add offer</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`New offer — ${partner.name}`} wide>
        <SpecForm
          spec={[
            { name: 'title', label: 'Title', required: true },
            ...(finance
              ? [
                  { name: 'interestRateMin', label: 'Interest from (% p.a.)', type: 'number' as const },
                  { name: 'interestRateMax', label: 'Interest up to (% p.a.)', type: 'number' as const },
                  { name: 'maxTenureMonths', label: 'Max tenure (months)', type: 'number' as const },
                  { name: 'maxLtvPercent', label: 'Max loan-to-value (%)', type: 'number' as const },
                  { name: 'processingFeePercent', label: 'Processing fee (%)', type: 'number' as const },
                ]
              : [
                  { name: 'premiumFrom', label: 'Premium from (₹)', type: 'number' as const },
                  { name: 'coverType', label: 'Cover type (e.g. Comprehensive)' },
                ]),
            { name: 'highlights', label: 'Highlights', type: 'list' },
          ]}
          onSubmit={async (b) => {
            await api(`/admin/partners/${partner.id}/offers`, { method: 'POST', body: b });
            setOpen(false);
            onDone();
          }}
        />
      </Modal>
    </>
  );
}

function Enquiries() {
  const { data, error, loading, reload } = useApi<any[]>('/admin/partner-enquiries');
  const partners = useApi<any[]>('/admin/partners');
  const { run, error: actErr } = useAction();
  const patch = (id: string, body: Record<string, unknown>) => run(() => api(`/admin/partner-enquiries/${id}`, { method: 'PATCH', body })).then(reload);
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Finance & insurance enquiries</h2>
      <p className="muted mb-3 text-sm">Customers consent to sharing their details before an enquiry reaches a partner.</p>
      <ErrorNote error={error ?? actErr} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data} empty="No enquiries yet" cols={[
          ['Received', (e) => dateTime(e.createdAt)],
          ['Type', (e) => titleCase(e.type)],
          ['Customer', (e) => <>{e.user?.name}<p className="muted text-xs">{e.user?.phone}</p></>],
          ['Details', (e) => <span className="text-xs">{Object.entries(e.details ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</span>],
          ['Partner', (e) => (
            <select className="input w-auto" value={e.partnerId ?? ''} onChange={(x) => patch(e.id, { partnerId: x.target.value, status: e.status === 'NEW' ? 'SENT_TO_PARTNER' : e.status })}>
              <option value="">Unassigned</option>
              {(partners.data ?? []).filter((p) => p.type === e.type).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )],
          ['Status', (e) => (
            <select className="input w-auto" value={e.status} onChange={(x) => patch(e.id, { status: x.target.value })}>
              {['NEW', 'SENT_TO_PARTNER', 'APPROVED', 'DECLINED', 'CLOSED'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ').toLowerCase()}</option>)}
            </select>
          )],
        ]} />
      )}
    </section>
  );
}
