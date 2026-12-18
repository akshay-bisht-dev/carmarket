'use client';

import { use } from 'react';
import { ListingEditor } from '@/components/listing-editor';

export default function EditListing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div>
      <h1 className="h1 mb-4">Edit listing</h1>
      <ListingEditor mode="seller" id={id} />
    </div>
  );
}
