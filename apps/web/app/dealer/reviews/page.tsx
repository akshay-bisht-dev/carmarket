'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Badge, Empty, ErrorNote } from '@/components/ui';
import { Stars } from '@/components/model-tools';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function DealerReviews() {
  const { dealerId } = useDealer();
  const { data, reload } = useDealerApi<any[]>('/dealer/reviews', dealerId);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <h1 className="h1 mb-4">Customer reviews</h1>
      <ErrorNote error={err} />
      {data?.length === 0 && <Empty title="No reviews yet" />}
      <ul className="space-y-3">
        {data?.map((r) => (
          <li key={r.id} className="card p-4">
            <div className="flex items-center justify-between"><span><Stars n={r.rating} /> <span className="ml-2 text-sm text-slate-500">{r.user.name} · {date(r.createdAt)}</span></span><Badge value={r.status} /></div>
            {r.body && <p className="mt-2 text-sm">{r.body}</p>}
            {r.dealerReply ? (
              <p className="mt-2 rounded bg-slate-50 p-2 text-sm"><strong>Your reply:</strong> {r.dealerReply}</p>
            ) : (
              <form
                className="mt-3 flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api(`/dealer/reviews/${r.id}/reply`, { method: 'POST', body: { reply: reply[r.id] }, dealer: true });
                    reload();
                  } catch (x) {
                    setErr(errorMessage(x));
                  }
                }}
              >
                <input className="input" placeholder="Reply publicly" value={reply[r.id] ?? ''} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} minLength={2} required />
                <button className="btn btn-secondary">Reply</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
