'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RequireAuth } from '@/components/require-auth';
import { DealerProvider, useDealer } from '@/components/dealer-context';
import { useApp } from '@/components/providers';
import { Badge } from '@/components/ui';

const NAV: Array<[string, string, string?]> = [
  ['/dealer', 'Dashboard'],
  ['/dealer/leads', 'Leads', 'leads.read'],
  ['/dealer/inventory', 'Inventory', 'inventory.read'],
  ['/dealer/inventory/import', 'Bulk import', 'inventory.write'],
  ['/dealer/offers', 'Offers', 'offers.write'],
  ['/dealer/reviews', 'Reviews', 'reviews.reply'],
  ['/dealer/branches', 'Branches', 'branches.manage'],
  ['/dealer/staff', 'Staff', 'staff.manage'],
  ['/dealer/billing', 'Plan & billing', 'billing.manage'],
  ['/dealer/wallet', 'Wallet & credits', 'billing.manage'],
  ['/dealer/profile', 'Profile & documents', 'profile.write'],
];

function Shell({ children }: { children: React.ReactNode }) {
  const { me } = useApp();
  const { dealer, dealerId, switchTo } = useDealer();
  const path = usePathname();
  if (path.startsWith('/dealer/onboarding')) return <>{children}</>;
  if (me && me.dealerships.length === 0)
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="h1">Dealer portal</h1>
        <p className="muted mt-2">You are not a member of any dealership yet.</p>
        <Link href="/dealer/onboarding" className="btn btn-primary mt-6">Register your dealership</Link>
      </div>
    );
  const role = dealer?.memberRole;
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[230px_1fr]">
      <aside className="space-y-3">
        <div className="card p-3">
          <label className="label" htmlFor="dealership">Dealership</label>
          <select id="dealership" className="input" value={dealerId ?? ''} onChange={(e) => switchTo(e.target.value)}>
            {me?.dealerships.map((d) => <option key={d.id} value={d.id}>{d.displayName}</option>)}
          </select>
          {dealer && <div className="mt-2 flex items-center gap-2 text-xs"><Badge value={dealer.status} /> <span className="text-slate-500">{dealer.memberRole.toLowerCase()}</span></div>}
          <Link href="/dealer/onboarding" className="mt-2 block text-xs text-brand-700">+ Add another dealership</Link>
        </div>
        <nav aria-label="Dealer portal" className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.filter(([, , perm]) => !perm || role !== 'SALES' || ['leads.read', 'inventory.read'].includes(perm)).map(([href, label]) => {
            const on = href === '/dealer' ? path === href : href === '/dealer/inventory' ? path.startsWith(href) && !path.startsWith('/dealer/inventory/import') : path.startsWith(href);
            return (
              <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${on ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}>
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div key={dealerId ?? 'none'} className="min-w-0">{dealerId ? children : null}</div>
    </div>
  );
}

export default function DealerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <DealerProvider>
        <Shell>{children}</Shell>
      </DealerProvider>
    </RequireAuth>
  );
}
