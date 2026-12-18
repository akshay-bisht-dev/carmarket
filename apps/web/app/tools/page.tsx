import Link from 'next/link';
import { Calculator, Gauge, IndianRupee, Landmark } from 'lucide-react';

export const metadata = { title: 'Car buying tools', description: 'EMI calculator, used-car valuation, loan eligibility and on-road price calculator.' };

export default function Tools() {
  const tools = [
    ['/tools/emi', Calculator, 'EMI calculator', 'Monthly instalment, interest and year-wise schedule.'],
    ['/tools/valuation', Gauge, 'Used car valuation', 'Instant price estimate for your car.'],
    ['/tools/on-road', IndianRupee, 'On-road price', 'Ex-showroom, road tax, registration and insurance by city.'],
    ['/tools/loan-eligibility', Landmark, 'Loan eligibility', 'How much you could borrow based on income.'],
  ] as const;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="h1 mb-6">Car buying tools</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {tools.map(([href, Icon, title, text]) => (
          <Link key={href} href={href} className="card flex gap-4 p-5 hover:border-brand-500">
            <Icon className="shrink-0 text-brand-600" size={28} />
            <span><span className="block font-semibold">{title}</span><span className="muted">{text}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}
