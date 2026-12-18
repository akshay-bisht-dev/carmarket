'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CalendarClock, ClipboardCheck, Flag, MessageCircle, Phone, Send } from 'lucide-react';
import { api, errorMessage, track } from '@/lib/api';
import { useApp } from './providers';
import { ErrorNote, Field, Modal, Notice } from './ui';
import { PhoneVerify } from './phone-verify';

type Mode = null | 'ENQUIRY' | 'TEST_DRIVE' | 'BEST_OFFER' | 'INSPECTION' | 'REPORT' | 'VERIFY';

export function ListingContact({ listing }: { listing: { id: string; title: string; type: string; sellerType: string; status: string } }) {
  const { me, loading, t } = useApp();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [pending, setPending] = useState<Mode | 'PHONE' | 'WHATSAPP'>(null);
  const [revealed, setRevealed] = useState<{ phone: string; whatsappUrl: string | null } | null>(null);
  const [message, setMessage] = useState('');
  const [when, setWhen] = useState('');
  const [address, setAddress] = useState('');
  const [reason, setReason] = useState('WRONG_INFO');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const gate = (next: Mode | 'PHONE' | 'WHATSAPP') => {
    if (loading) return false; // buttons are disabled until we know who is signed in
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
      return false;
    }
    if (next !== 'REPORT' && !me.phoneVerified) {
      setPending(next);
      setMode('VERIFY');
      return false;
    }
    return true;
  };

  const reveal = async (channel: 'PHONE' | 'WHATSAPP') => {
    if (!gate(channel)) return;
    try {
      const r = await api<{ phone: string; whatsappUrl: string | null }>(`/listings/${listing.id}/contact`, { method: 'POST', body: { channel } });
      setRevealed(r);
      track('contact_reveal', { listingId: listing.id, channel });
      if (channel === 'WHATSAPP' && r.whatsappUrl) window.open(r.whatsappUrl, '_blank', 'noopener');
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  const open = (m: Mode) => {
    setErr(null);
    setDone(null);
    if (gate(m)) setMode(m);
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (mode === 'INSPECTION') {
        await api('/inspections', { method: 'POST', body: { listingId: listing.id, slotAt: new Date(when).toISOString(), address } });
        setDone('Inspection booked. Our partner will confirm the slot shortly.');
      } else if (mode === 'REPORT') {
        await api('/reports', { method: 'POST', body: { targetType: 'LISTING', targetId: listing.id, reason, details: message || undefined } });
        setDone('Thanks — our moderation team will review this listing.');
      } else {
        const r = await api<{ duplicate: boolean }>('/leads', {
          method: 'POST',
          body: { type: mode, listingId: listing.id, message: message || undefined, ...(mode === 'TEST_DRIVE' ? { preferredAt: new Date(when).toISOString() } : {}) },
        });
        track('lead_submit', { listingId: listing.id, type: mode! });
        setDone(r.duplicate ? 'You already sent an enquiry for this car recently — the seller has it.' : 'Sent! The seller will contact you soon. Track it in My account → Enquiries.');
      }
      setMessage('');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const minSlot = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 16);
  const titles: Record<Exclude<Mode, null>, string> = {
    ENQUIRY: t('listing.enquire'),
    TEST_DRIVE: t('listing.testDrive'),
    BEST_OFFER: 'Get the best offer',
    INSPECTION: t('listing.inspection'),
    REPORT: t('listing.report'),
    VERIFY: 'Verify your mobile number',
  };

  if (listing.status !== 'ACTIVE') return <Notice tone="warn">This listing is not currently available.</Notice>;

  return (
    <div className="space-y-2">
      {revealed ? (
        <a href={`tel:${revealed.phone}`} className="btn btn-primary w-full text-base">
          <Phone size={18} /> {revealed.phone}
        </a>
      ) : (
        <button disabled={loading} className="btn btn-primary w-full text-base" onClick={() => reveal('PHONE')}>
          <Phone size={18} /> {t('listing.call')}
        </button>
      )}
      <button disabled={loading} className="btn w-full bg-green-600 text-white hover:bg-green-700" onClick={() => (revealed?.whatsappUrl ? window.open(revealed.whatsappUrl, '_blank', 'noopener') : reveal('WHATSAPP'))}>
        <MessageCircle size={18} /> {t('listing.whatsapp')}
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={loading} className="btn btn-secondary" onClick={() => open('ENQUIRY')}><Send size={15} /> {t('listing.enquire')}</button>
        <button disabled={loading} className="btn btn-secondary" onClick={() => open('TEST_DRIVE')}><CalendarClock size={15} /> {t('listing.testDrive')}</button>
      </div>
      {listing.type === 'NEW' && (
        <button disabled={loading} className="btn btn-secondary w-full" onClick={() => open('BEST_OFFER')}>Get the best offer</button>
      )}
      {listing.type === 'USED' && (
        <button disabled={loading} className="btn btn-ghost w-full" onClick={() => open('INSPECTION')}><ClipboardCheck size={15} /> {t('listing.inspection')}</button>
      )}
      <button disabled={loading} className="mt-1 flex w-full items-center justify-center gap-1 text-xs text-slate-500 hover:text-red-700" onClick={() => open('REPORT')}>
        <Flag size={12} /> {t('listing.report')}
      </button>
      <ErrorNote error={!mode ? err : null} />

      <Modal open={!!mode} onClose={() => setMode(null)} title={mode ? titles[mode] : ''}>
        {mode === 'VERIFY' ? (
          <PhoneVerify
            onDone={() => {
              const p = pending;
              setMode(null);
              if (p === 'PHONE' || p === 'WHATSAPP') reveal(p);
              else if (p) setMode(p);
            }}
          />
        ) : done ? (
          <div className="space-y-4">
            <Notice tone="success">{done}</Notice>
            <button className="btn btn-primary w-full" onClick={() => setMode(null)}>{t('common.close')}</button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-sm text-slate-600">{listing.title}</p>
            {(mode === 'TEST_DRIVE' || mode === 'INSPECTION') && (
              <Field label="Preferred date & time">
                <input type="datetime-local" className="input" min={minSlot} value={when} onChange={(e) => setWhen(e.target.value)} required />
              </Field>
            )}
            {mode === 'INSPECTION' && (
              <Field label="Inspection address" hint="Where the inspector should meet the seller / car">
                <textarea className="input" rows={2} minLength={10} value={address} onChange={(e) => setAddress(e.target.value)} required />
              </Field>
            )}
            {mode === 'REPORT' && (
              <Field label="Reason">
                <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="WRONG_INFO">Incorrect information</option>
                  <option value="SOLD">Car already sold</option>
                  <option value="FRAUD">Suspected fraud</option>
                  <option value="SPAM">Spam</option>
                  <option value="OFFENSIVE">Offensive content</option>
                  <option value="OTHER">Other</option>
                </select>
              </Field>
            )}
            {mode !== 'INSPECTION' && (
              <Field label={`${t('common.message')} (${t('common.optional')})`}>
                <textarea className="input" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={mode === 'REPORT' ? 'Tell us what is wrong' : 'Is the car still available? What is the best price?'} />
              </Field>
            )}
            {mode !== 'REPORT' && <p className="text-xs text-slate-500">Your verified mobile number {me?.phone} will be shared with the seller.</p>}
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full" disabled={busy}>{t('common.submit')}</button>
          </form>
        )}
      </Modal>
    </div>
  );
}
