import { Suspense } from 'react';
import { CompareView } from './compare-view';

export const metadata = { title: 'Compare cars', description: 'Compare up to 4 cars side by side: price, engine, mileage, dimensions, safety and features.' };

export default function ComparePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="h1 mb-4">Compare cars</h1>
      <Suspense>
        <CompareView />
      </Suspense>
    </div>
  );
}
