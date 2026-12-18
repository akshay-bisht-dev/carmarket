import { PartnerOffers } from '@/components/partner-offers';

export const metadata = { title: 'Car insurance – compare plans', description: 'Compare comprehensive, third-party and zero-depreciation car insurance from partner insurers.' };

export default function Insurance() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="h1">Car insurance</h1>
      <p className="muted mb-6 mt-1">Indicative premiums from partner insurers. Your final premium depends on the car, city and claim history.</p>
      <PartnerOffers type="INSURANCE" />
    </div>
  );
}
