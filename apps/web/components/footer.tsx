import Link from 'next/link';
import type { T } from '@/lib/i18n';

export function Footer({ t }: { t: T }) {
  const cols = [
    { title: 'Buy', links: [['/cars?type=USED', t('nav.usedCars')], ['/new-cars', t('nav.newCars')], ['/compare', t('nav.compare')], ['/dealers', t('nav.dealers')]] },
    { title: 'Sell & tools', links: [['/sell', t('nav.sell')], ['/tools/valuation', 'Car valuation'], ['/tools/emi', 'EMI calculator'], ['/tools/on-road', 'On-road price']] },
    { title: 'Finance', links: [['/finance', t('nav.finance')], ['/tools/loan-eligibility', 'Loan eligibility'], ['/insurance', t('nav.insurance')]] },
    { title: 'Company', links: [['/p/about', t('footer.about')], ['/p/privacy', t('footer.privacy')], ['/p/terms', t('footer.terms')], ['/articles', t('home.guides')], ['/account/support', t('footer.contact')], ['/dealer/onboarding', 'For dealers']] },
  ];
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <p className="text-lg font-bold text-brand-700">CarMarket</p>
          <p className="muted mt-2 text-sm">{t('footer.tagline')}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="mb-2 text-sm font-semibold">{c.title}</p>
            <ul className="space-y-1.5">
              {c.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-slate-600 hover:text-brand-700">{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-100 py-4 text-center text-xs text-slate-500">© {new Date().getFullYear()} CarMarket. Prices in INR. Estimated prices are indicative.</div>
    </footer>
  );
}
