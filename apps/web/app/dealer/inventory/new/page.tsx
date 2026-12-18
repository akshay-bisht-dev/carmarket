'use client';

import { ListingEditor } from '@/components/listing-editor';

export default function NewVehicle() {
  return (
    <div>
      <h1 className="h1 mb-4">Add vehicle</h1>
      <ListingEditor mode="dealer" />
    </div>
  );
}
