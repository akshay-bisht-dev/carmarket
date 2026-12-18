'use client';

import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { dateTime, inr } from '@/lib/format';
import { Badge, Empty, Loading } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function FinanceEnquiries() {
  const { data, loading } = useApi<any[]>('/partners/enquiries/mine');
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="h1">Loan & insurance requests</h1>
        <div className="flex gap-2"><Link href="/finance" className="btn btn-secondary btn-sm">Car loans</Link><Link href="/insurance" className="btn btn-secondary btn-sm">Insurance</Link></div>
      </div>
      {loading && <Loading />}
      {data?.length === 0 && <Empty title="No requests yet" />}
      <ul className="space-y-3">
        {data?.map((e) => (
          <li key={e.id} className="card flex items-start justify-between p-4">
            <div>
              <p className="font-semibold">{e.type === 'FINANCE' ? 'Car loan' : 'Insurance'}{e.partner ? ` — ${e.partner.name}` : ''}</p>
              <p className="text-sm text-slate-600">{e.details?.loanAmount ? `Loan ${inr(e.details.loanAmount * 100)} · ` : ''}{dateTime(e.createdAt)}</p>
            </div>
            <Badge value={e.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
