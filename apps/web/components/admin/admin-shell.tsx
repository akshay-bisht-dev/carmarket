'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '../providers';
import { ErrorNote, Loading } from '../ui';

export const ADMIN_NAV: Array<[string, string, string]> = [
  ['/admin', 'Overview', 'dashboard.read'],
  ['/admin/dealers', 'Dealers', 'dealers.read'],
  ['/admin/listings', 'Listings', 'listings.read'],
  ['/admin/risk', 'Fraud review', 'listings.approve'],
  ['/admin/leads', 'Leads', 'leads.read'],
  ['/admin/disputes', 'Disputes', 'disputes.resolve'],
  ['/admin/users', 'Users', 'users.read'],
  ['/admin/roles', 'Roles', 'roles.manage'],
  ['/admin/catalog', 'Catalogue', 'catalog.write'],
  ['/admin/pricing', 'Pricing', 'pricing.write'],
  ['/admin/payments', 'Payments', 'payments.read'],
  ['/admin/plans', 'Plans & packs', 'plans.manage'],
  ['/admin/moderation', 'Moderation', 'reviews.moderate'],
  ['/admin/tickets', 'Support', 'tickets.manage'],
  ['/admin/partners', 'Partners', 'partners.manage'],
  ['/admin/inspections', 'Inspections', 'inspections.manage'],
  ['/admin/campaigns', 'Campaigns', 'campaigns.manage'],
  ['/admin/cms', 'Content', 'cms.write'],
  ['/admin/reports', 'Reports', 'reports.read'],
  ['/admin/privacy', 'Privacy', 'privacy.manage'],
  ['/admin/audit', 'Audit log', 'audit.read'],
  ['/admin/settings', 'Settings', 'settings.write'],
];

/** Privileged staff must pass two-factor authentication before using the panel (MFA for privileged users). */
function MfaGate({ children }: { children: ReactNode }) {
  const { me } = useApp();
  const [state, setState] = useState<'checking' | 'ok' | 'setup' | 'verify'>('checking');
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const probe = async () => {
    const perm = me?.permissions[0];
    if (!perm) return setState('ok');
    try {
      await api('/admin/overview');
      setState('ok');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'MFA_SETUP_REQUIRED') setState('setup');
      else if (e instanceof ApiError && e.code === 'MFA_REQUIRED') setState('verify');
      else setState('ok'); // lacks dashboard permission etc. — pages show their own errors
    }
  };
  useEffect(() => {
    probe();
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  if (state === 'checking') return <Loading />;
  if (state === 'setup')
    return (
      <div className="card mx-auto mt-10 max-w-md p-6 text-center">
        <ShieldCheck className="mx-auto text-brand-600" size={36} />
        <h1 className="h2 mt-3">Two-factor authentication required</h1>
        <p className="muted mt-2">Staff accounts must use an authenticator app.</p>
        <Link href="/account/security?setup=mfa" className="btn btn-primary mt-4">Set it up</Link>
      </div>
    );
  if (state === 'verify')
    return (
      <form
        className="card mx-auto mt-10 max-w-md space-y-3 p-6 text-center"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('/auth/mfa/verify', { method: 'POST', body: { code } });
            setState('ok');
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <ShieldCheck className="mx-auto text-brand-600" size={36} />
        <h1 className="h2">Enter your authentication code</h1>
        <input className="input text-center text-lg tracking-[0.5em]" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus aria-label="Code" />
        <ErrorNote error={err} />
        <button className="btn btn-primary w-full" disabled={code.length !== 6}>Verify</button>
      </form>
    );
  return <>{children}</>;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { me, can } = useApp();
  const path = usePathname();
  if (!me) return null;
  if (!me.privileged)
    return <div className="mx-auto max-w-lg px-4 py-16 text-center"><h1 className="h1">Not authorised</h1><p className="muted mt-2">This area is for CarMarket staff.</p></div>;
  return (
    <MfaGate>
      <div className="mx-auto grid max-w-[90rem] gap-6 px-4 py-6 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
          <p className="hidden px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400 lg:block">Admin · {me.roles.filter((r) => r !== 'CUSTOMER').join(', ').toLowerCase()}</p>
          {ADMIN_NAV.filter(([, , p]) => can(p) || me.roles.includes('SUPER_ADMIN')).map(([href, label]) => {
            const on = href === '/admin' ? path === href : path.startsWith(href);
            return <Link key={href} href={href} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${on ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</Link>;
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </MfaGate>
  );
}
