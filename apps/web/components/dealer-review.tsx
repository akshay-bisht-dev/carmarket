'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from './providers';
import { ErrorNote, Field, Modal, Notice } from './ui';

export function DealerReviewForm({ dealerId }: { dealerId: string }) {
  const { me } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button className="btn btn-secondary btn-sm" onClick={() => (me ? setOpen(true) : router.push(`/login?next=${encodeURIComponent(location.pathname)}`))}>Rate this dealer</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Rate this dealer">
        {done ? (
          <Notice tone="success">Thanks! Your rating will appear after moderation.</Notice>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/reviews/dealers/${dealerId}`, { method: 'PUT', body: { rating, body: body || undefined } });
                setDone(true);
              } catch (x) {
                setErr(errorMessage(x));
              }
            }}
          >
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <button type="button" key={i} onClick={() => setRating(i)} aria-label={`${i} stars`}><Star size={28} className={i <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} /></button>
              ))}
            </div>
            <Field label="Your experience (optional)"><textarea className="input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <p className="text-xs text-slate-500">You can rate a dealer after they have handled one of your enquiries.</p>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Submit</button>
          </form>
        )}
      </Modal>
    </>
  );
}
