import Link from 'next/link';
import { PartnerOffers } from '@/components/partner-offers';

export const metadata = { title: 'Car loans – compare rates from partner lenders', description: 'Compare indicative car loan interest rates, EMIs and funding from partner lenders.' };

export default function Finance() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="h1">Car loans</h1>
      <p className="muted mb-6 mt-1">Compare partner lenders. Check your <Link href="/tools/loan-eligibility" className="text-brand-700">eligibility</Link> or use the <Link href="/tools/emi" className="text-brand-700">EMI calculator</Link>.</p>
      <PartnerOffers type="FINANCE" />
    </div>
  );
}
