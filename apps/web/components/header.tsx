'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bell, Car, Heart, Menu, User, X } from 'lucide-react';
import { useApp } from './providers';
import { useCompare } from '@/lib/hooks';
import { api } from '@/lib/api';

export function Header() {
  const { me, t, locale, setLocale, logout, loading } = useApp();
  const compare = useCompare();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!me) return;
    api<{ unread: number }>('/notifications?pageSize=1').then((r) => setUnread(r.unread ?? 0)).catch(() => undefined);
  }, [me, path]);

  const links = [
    { href: '/cars?type=USED', label: t('nav.usedCars') },
    { href: '/new-cars', label: t('nav.newCars') },
    { href: '/sell', label: t('nav.sell') },
    { href: '/dealers', label: t('nav.dealers') },
    { href: '/tools', label: t('nav.tools') },
    { href: '/finance', label: t('nav.finance') },
  ];
  const isAdmin = !!me?.privileged;
  const isDealer = !!me?.dealerships.length;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <button className="lg:hidden" aria-label="Menu" onClick={() => setOpen(!open)}>
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <Link href="/" className="flex items-center gap-2 text-lg font-bold text-brand-700">
          <Car className="text-brand-600" /> CarMarket
        </Link>
        <nav className="hidden flex-1 items-center gap-1 lg:flex" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setLocale(locale === 'en' ? 'hi' : 'en')}
            className="rounded-md px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100"
            aria-label="Change language"
          >
            {locale === 'en' ? 'हिंदी' : 'English'}
          </button>
          {compare.items.length > 0 && (
            <Link href="/compare" className="chip chip-on hidden sm:inline-flex">
              {t('nav.compare')} ({compare.items.length})
            </Link>
          )}
          {me && (
            <>
              <Link href="/account/favourites" aria-label="Saved cars" className="rounded-md p-2 hover:bg-slate-100">
                <Heart size={20} />
              </Link>
              <Link href="/account/notifications" aria-label="Notifications" className="relative rounded-md p-2 hover:bg-slate-100">
                <Bell size={20} />
                {unread > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{unread}</span>}
              </Link>
            </>
          )}
          {!loading && !me && (
            <Link href={`/login?next=${encodeURIComponent(path)}`} className="btn btn-primary btn-sm">
              {t('nav.login')}
            </Link>
          )}
          {me && (
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md p-2 hover:bg-slate-100">
                <User size={20} /> <span className="hidden max-w-[10rem] truncate text-sm sm:inline">{me.name ?? me.email ?? me.phone}</span>
              </summary>
              <div className="absolute right-0 mt-1 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                <Link href="/account" className="block px-4 py-2 text-sm hover:bg-slate-50">{t('nav.account')}</Link>
                {isDealer && <Link href="/dealer" className="block px-4 py-2 text-sm hover:bg-slate-50">{t('nav.dealerPortal')}</Link>}
                {!isDealer && <Link href="/dealer/onboarding" className="block px-4 py-2 text-sm hover:bg-slate-50">Register as dealer</Link>}
                {isAdmin && <Link href="/admin" className="block px-4 py-2 text-sm hover:bg-slate-50">{t('nav.admin')}</Link>}
                <button onClick={logout} className="block w-full px-4 py-2 text-left text-sm text-red-700 hover:bg-slate-50">{t('nav.logout')}</button>
              </div>
            </details>
          )}
        </div>
      </div>
      {open && (
        <nav className="border-t border-slate-200 bg-white px-4 py-2 lg:hidden" aria-label="Mobile">
          {[...links, { href: '/compare', label: t('nav.compare') }, { href: '/insurance', label: t('nav.insurance') }].map((l) => (
            <Link key={l.href} href={l.href} className="block py-2 text-sm font-medium">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
