'use client';

import { RequireAuth } from '@/components/require-auth';
import { ListingEditor } from '@/components/listing-editor';

export function SellStart() {
  return (
    <RequireAuth>
      <ListingEditor mode="seller" />
    </RequireAuth>
  );
}
