'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RequireAuth } from '@/components/require-auth';

const NAV = [
  ['/account', 'Overview'],
  ['/account/enquiries', 'Enquiries'],
  ['/account/favourites', 'Saved cars'],
  ['/account/searches', 'Saved searches'],
  ['/account/listings', 'My listings'],
  ['/account/notifications', 'Notifications'],
  ['/account/inspections', 'Inspections'],
  ['/account/finance', 'Loans & insurance'],
  ['/account/reviews', 'My reviews'],
  ['/account/support', 'Help & support'],
  ['/account/referrals', 'Refer a friend'],
  ['/account/security', 'Security'],
  ['/account/privacy', 'Privacy & data'],
];

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <RequireAuth>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Account" className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map(([href, label]) => {
            const on = href === '/account' ? path === href : path.startsWith(href);
            return (
              <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${on ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </RequireAuth>
  );
}
