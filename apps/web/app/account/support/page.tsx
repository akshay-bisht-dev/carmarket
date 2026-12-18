'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, ErrorNote, Field, Loading, Modal } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Support() {
  const tickets = useApi<any[]>('/support/tickets');
  const [f, setF] = useState({ subject: '', category: 'OTHER', message: '' });
  const [open, setOpen] = useState<any>(null);
  const [reply, setReply] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const openTicket = async (id: string) => setOpen(await api(`/support/tickets/${id}`));
  return (
    <div className="space-y-6">
      <h1 className="h1">Help & support</h1>
      <form
        className="card grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await api('/support/tickets', { method: 'POST', body: f });
            setF({ subject: '', category: 'OTHER', message: '' });
            tickets.reload();
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <h2 className="h2 sm:col-span-2">Raise a ticket</h2>
        <Field label="Subject"><input className="input" minLength={5} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required /></Field>
        <Field label="Category">
          <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {['ACCOUNT', 'LISTING', 'DEALER', 'PAYMENT', 'OTHER'].map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2"><Field label="How can we help?"><textarea className="input" rows={4} minLength={10} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required /></Field></div>
        <div className="sm:col-span-2"><ErrorNote error={err} /><button className="btn btn-primary mt-2">Submit</button></div>
      </form>
      <section>
        <h2 className="h2 mb-3">My tickets</h2>
        {tickets.loading && <Loading />}
        <ul className="space-y-2">
          {tickets.data?.map((t) => (
            <li key={t.id}>
              <button className="card flex w-full items-center justify-between p-4 text-left hover:border-brand-500" onClick={() => openTicket(t.id)}>
                <span><span className="font-medium">{t.subject}</span><span className="block text-xs text-slate-500">{t.category.toLowerCase()} · {dateTime(t.createdAt)}</span></span>
                <Badge value={t.status} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ''} wide>
        {open && (
          <div className="space-y-3">
            {open.messages.map((m: any) => (
              <div key={m.id} className={`rounded-lg p-3 text-sm ${m.isStaff ? 'bg-brand-50' : 'bg-slate-50'}`}>
                <p className="mb-1 text-xs text-slate-500">{m.isStaff ? 'CarMarket support' : 'You'} · {dateTime(m.createdAt)}</p>
                <p className="whitespace-pre-line">{m.body}</p>
              </div>
            ))}
            {open.status !== 'CLOSED' && (
              <form
                className="flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api(`/support/tickets/${open.id}/messages`, { method: 'POST', body: { body: reply } });
                  setReply('');
                  openTicket(open.id);
                }}
              >
                <input className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" required />
                <button className="btn btn-primary">Send</button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
