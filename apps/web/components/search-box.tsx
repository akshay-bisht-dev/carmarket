'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from './providers';

export function SearchBox({ initial = '', big = false }: { initial?: string; big?: boolean }) {
  const { t } = useApp();
  const router = useRouter();
  const [q, setQ] = useState(initial);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(q.trim() ? `/cars?q=${encodeURIComponent(q.trim())}&smart=true` : '/cars');
      }}
      className={`flex w-full gap-2 ${big ? 'rounded-2xl bg-white p-2 shadow-lg' : ''}`}
    >
      <label className="sr-only" htmlFor="q">{t('home.search')}</label>
      <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('home.searchPlaceholder')} className={`input ${big ? 'border-0 text-base focus:ring-0' : ''}`} />
      <button className="btn btn-primary shrink-0" type="submit">
        <Search size={16} /> <span className="hidden sm:inline">{t('home.search')}</span>
      </button>
    </form>
  );
}
