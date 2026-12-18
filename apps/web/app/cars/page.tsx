import type { Metadata } from 'next';
import { SearchResults, type SP } from '@/components/search-results';
import { getT } from '@/lib/locale';

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams;
  const type = sp.type === 'NEW' ? 'New' : sp.type === 'USED' ? 'Used' : 'New and used';
  return {
    title: `${type} cars for sale in India`,
    description: `Browse ${type.toLowerCase()} cars from verified dealers and owners. Filter by budget, brand, fuel, transmission, city and PIN code.`,
    alternates: { canonical: sp.type ? `/cars?type=${sp.type}` : '/cars' },
    robots: Object.keys(sp).some((k) => !['type'].includes(k)) ? { index: false, follow: true } : undefined,
  };
}

export default async function CarsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { t } = await getT();
  const heading = typeof sp.q === 'string' && sp.q ? `“${sp.q}”` : sp.type === 'NEW' ? t('nav.newCars') : sp.type === 'USED' ? t('nav.usedCars') : 'Cars for sale';
  return <SearchResults searchParams={sp} heading={heading} />;
}
