import type { Metadata } from 'next';
import { BadgeCheck, Camera, FileCheck, IndianRupee } from 'lucide-react';
import { SellStart } from './sell-start';

export const metadata: Metadata = {
  title: 'Sell your car – free listing, verified buyers',
  description: 'List your used car for free. Get a valuation, add photos and your RC, and reach verified buyers. Every listing is reviewed before it goes live.',
  alternates: { canonical: '/sell' },
};

export default function SellPage() {
  const steps = [
    [IndianRupee, 'Check your car’s value', 'Get an instant estimate based on model, year, kilometres and condition.'],
    [Camera, 'Add details & photos', 'Describe the car and upload clear photos.'],
    [FileCheck, 'Upload your RC', 'Your registration certificate stays private and proves ownership.'],
    [BadgeCheck, 'We review, buyers call', 'After approval, verified buyers contact you directly.'],
  ] as const;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="h1">Sell your car</h1>
      <p className="muted mt-1">Free for individual sellers. Only buyers with a verified mobile number can contact you.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        {steps.map(([Icon, title, text]) => (
          <div key={title} className="card p-4">
            <Icon className="text-brand-600" />
            <p className="mt-2 font-semibold">{title}</p>
            <p className="muted mt-1 text-xs">{text}</p>
          </div>
        ))}
      </div>
      <div className="mt-8">
        <SellStart />
      </div>
    </div>
  );
}
