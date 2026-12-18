'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Bell, SlidersHorizontal } from 'lucide-react';
import { useApp } from './providers';
import { BODY_TYPES, FUELS, TRANSMISSIONS, enumLabel } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';

interface Facet { value: string; label?: string; count: number }
interface Props {
  brands: Array<{ name: string; slug: string }>;
  cities: Array<{ name: string; nameHi: string | null; slug: string }>;
  facets?: Record<string, Facet[]>;
  locked?: string[]; // params fixed by a landing page
}

const SORTS = ['relevance', 'price_asc', 'price_desc', 'year_desc', 'km_asc', 'newest', 'distance'] as const;

export function useSearchUpdate() {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in changes)) next.delete('page');
    start(() => router.push(`${path}?${next.toString()}`, { scroll: false }));
  };
  return { sp, update, pending };
}

function CsvChips({ name, options, label, facet }: { name: string; options: Array<{ value: string; label: string }>; label: string; facet?: Facet[] }) {
  const { sp, update } = useSearchUpdate();
  const selected = (sp.get(name) ?? '').split(',').filter(Boolean);
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = selected.includes(o.value);
          const count = facet?.find((f) => f.value === o.value)?.count;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              className={`chip ${on ? 'chip-on' : ''}`}
              onClick={() => update({ [name]: (on ? selected.filter((s) => s !== o.value) : [...selected, o.value]).join(',') || null })}
            >
              {o.label}
              {count !== undefined && <span className="text-slate-400">{count}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SearchFilters({ brands, cities, facets, locked = [] }: Props) {
  const { t, locale, me } = useApp();
  const { sp, update, pending } = useSearchUpdate();
  const [open, setOpen] = useState(false);
  const [minPrice, setMin] = useState(sp.get('minPrice') ?? '');
  const [maxPrice, setMax] = useState(sp.get('maxPrice') ?? '');
  const [pincode, setPin] = useState(sp.get('pincode') ?? '');
  useEffect(() => {
    setMin(sp.get('minPrice') ?? '');
    setMax(sp.get('maxPrice') ?? '');
    setPin(sp.get('pincode') ?? '');
  }, [sp]);
  const year = new Date().getFullYear();

  const body = (
    <div className={`space-y-5 ${pending ? 'opacity-60' : ''}`}>
      {!locked.includes('type') && (
        <fieldset>
          <legend className="label">{t('search.type')}</legend>
          <div className="flex gap-1.5">
            {[['', t('search.any')], ['USED', t('search.used')], ['NEW', t('search.new')]].map(([v, l]) => (
              <button key={v} type="button" className={`chip ${(sp.get('type') ?? '') === v ? 'chip-on' : ''}`} onClick={() => update({ type: v || null })}>{l}</button>
            ))}
          </div>
        </fieldset>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update({ minPrice: minPrice || null, maxPrice: maxPrice || null });
        }}
      >
        <span className="label">{t('search.budget')} (₹)</span>
        <div className="flex gap-2">
          <input className="input" inputMode="numeric" placeholder={t('search.min')} value={minPrice} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} aria-label="Minimum price" />
          <input className="input" inputMode="numeric" placeholder={t('search.max')} value={maxPrice} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} aria-label="Maximum price" />
          <button className="btn btn-secondary btn-sm">Go</button>
        </div>
      </form>
      {!locked.includes('city') && (
        <div>
          <label className="label" htmlFor="f-city">{t('search.city')}</label>
          <select id="f-city" className="input" value={sp.get('city') ?? ''} onChange={(e) => update({ city: e.target.value || null, pincode: null })}>
            <option value="">All India</option>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>{locale === 'hi' && c.nameHi ? c.nameHi : c.name}</option>
            ))}
          </select>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update({ pincode: /^\d{6}$/.test(pincode) ? pincode : null, city: null, radiusKm: sp.get('radiusKm') ?? '25' });
        }}
      >
        <label className="label" htmlFor="f-pin">{t('search.pincode')}</label>
        <div className="flex gap-2">
          <input id="f-pin" className="input" inputMode="numeric" maxLength={6} value={pincode} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="411045" />
          <select className="input w-28" aria-label={t('search.radius')} value={sp.get('radiusKm') ?? '25'} onChange={(e) => update({ radiusKm: e.target.value })}>
            {[10, 25, 50, 100, 200].map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </div>
        <button
          type="button"
          className="mt-2 text-xs font-medium text-brand-700"
          onClick={() =>
            navigator.geolocation?.getCurrentPosition((p) =>
              update({ lat: p.coords.latitude.toFixed(4), lng: p.coords.longitude.toFixed(4), radiusKm: sp.get('radiusKm') ?? '25', sort: 'distance', city: null, pincode: null }),
            )
          }
        >
          Use my location
        </button>
      </form>
      {!locked.includes('brand') && <CsvChips name="brand" label={t('search.brand')} options={brands.map((b) => ({ value: b.slug, label: b.name }))} facet={facets?.brand} />}
      <CsvChips name="bodyType" label={t('search.bodyType')} options={BODY_TYPES.map((v) => ({ value: v, label: enumLabel(v, locale) }))} facet={facets?.bodyType} />
      <CsvChips name="fuel" label={t('search.fuel')} options={FUELS.map((v) => ({ value: v, label: enumLabel(v, locale) }))} facet={facets?.fuel} />
      <CsvChips name="transmission" label={t('search.transmission')} options={TRANSMISSIONS.map((v) => ({ value: v, label: enumLabel(v, locale) }))} facet={facets?.transmission} />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label" htmlFor="f-year">{t('search.year')}</label>
          <select id="f-year" className="input" value={sp.get('minYear') ?? ''} onChange={(e) => update({ minYear: e.target.value || null })}>
            <option value="">{t('search.any')}</option>
            {Array.from({ length: 12 }, (_, i) => year - i).map((y) => <option key={y} value={y}>{y}+</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-km">{t('search.km')}</label>
          <select id="f-km" className="input" value={sp.get('maxKm') ?? ''} onChange={(e) => update({ maxKm: e.target.value || null })}>
            <option value="">{t('search.any')}</option>
            {[10000, 30000, 50000, 75000, 100000].map((k) => <option key={k} value={k}>≤ {k / 1000}k km</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-own">{t('search.owners')}</label>
          <select id="f-own" className="input" value={sp.get('maxOwners') ?? ''} onChange={(e) => update({ maxOwners: e.target.value || null })}>
            <option value="">{t('search.any')}</option>
            <option value="1">1st owner</option>
            <option value="2">Up to 2</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-seat">{t('common.seats')}</label>
          <select id="f-seat" className="input" value={sp.get('minSeats') ?? ''} onChange={(e) => update({ minSeats: e.target.value || null })}>
            <option value="">{t('search.any')}</option>
            <option value="5">5+</option>
            <option value="7">7+</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="f-seller">Seller</label>
        <select id="f-seller" className="input" value={sp.get('sellerType') ?? ''} onChange={(e) => update({ sellerType: e.target.value || null })}>
          <option value="">{t('search.any')}</option>
          <option value="DEALER">Dealer</option>
          <option value="INDIVIDUAL">Individual</option>
        </select>
      </div>
      <button
        type="button"
        className="btn btn-ghost btn-sm w-full"
        onClick={() => update(Object.fromEntries([...sp.keys()].filter((k) => !locked.includes(k)).map((k) => [k, null])))}
      >
        {t('search.clear')}
      </button>
      {!me && <p className="muted text-xs">Sign in to save searches and get alerts for new matches.</p>}
    </div>
  );

  return (
    <>
      <button className="btn btn-secondary w-full lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open}>
        <SlidersHorizontal size={16} /> {t('search.filters')}
      </button>
      <div className={`${open ? 'block' : 'hidden'} card mt-3 p-4 lg:mt-0 lg:block`}>{body}</div>
    </>
  );
}

export function SortSelect() {
  const { t } = useApp();
  const { sp, update } = useSearchUpdate();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-slate-500">{t('search.sort')}</span>
      <select className="input w-auto py-1.5" value={sp.get('sort') ?? 'relevance'} onChange={(e) => update({ sort: e.target.value })}>
        {SORTS.map((s) => <option key={s} value={s}>{t(`search.sort.${s}` as never)}</option>)}
      </select>
    </label>
  );
}

export function PageLinks({ page, totalPages }: { page: number; totalPages: number }) {
  const { t } = useApp();
  const { update } = useSearchUpdate();
  if (totalPages <= 1) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-3 text-sm">
      <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => { update({ page: String(page - 1) }); scrollTo(0, 0); }}>{t('search.prev')}</button>
      <span>{page} / {totalPages}</span>
      <button className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => { update({ page: String(page + 1) }); scrollTo(0, 0); }}>{t('search.next')}</button>
    </div>
  );
}

export function SaveSearch({ fixed = {} }: { fixed?: Record<string, string> }) {
  const { me, t } = useApp();
  const sp = useSearchParams();
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'saved' | string>('idle');
  return (
    <button
      className="btn btn-secondary btn-sm"
      disabled={state === 'saved'}
      onClick={async () => {
        if (!me) return router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        const query: Record<string, unknown> = { ...fixed };
        sp.forEach((v, k) => {
          if (k !== 'page' && k !== 'pageSize') query[k] = v;
        });
        const name = prompt('Name this search', String(query.q ?? 'My search')) ?? '';
        if (!name.trim()) return;
        try {
          await api('/me/saved-searches', { method: 'POST', body: { name: name.trim(), query, notify: true } });
          setState('saved');
        } catch (e) {
          setState(errorMessage(e));
        }
      }}
      title={state !== 'idle' && state !== 'saved' ? state : undefined}
    >
      <Bell size={14} /> {state === 'saved' ? t('search.saved') : t('search.save')}
    </button>
  );
}
