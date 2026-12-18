'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Gallery({ photos, title }: { photos: Array<{ id: string; url: string; caption: string | null }>; title: string }) {
  const [i, setI] = useState(0);
  if (!photos.length) return <div className="card flex aspect-[16/10] items-center justify-center text-slate-400">No photos yet</div>;
  const p = photos[i];
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.url} alt={p.caption ?? `${title} – photo ${i + 1}`} className="aspect-[16/10] w-full object-cover" />
        {photos.length > 1 && (
          <>
            <button aria-label="Previous photo" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow" onClick={() => setI((i - 1 + photos.length) % photos.length)}>
              <ChevronLeft size={18} />
            </button>
            <button aria-label="Next photo" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow" onClick={() => setI((i + 1) % photos.length)}>
              <ChevronRight size={18} />
            </button>
            <span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{i + 1} / {photos.length}</span>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {photos.map((ph, j) => (
            <button key={ph.id} onClick={() => setI(j)} className={`shrink-0 overflow-hidden rounded-md border-2 ${j === i ? 'border-brand-600' : 'border-transparent'}`} aria-label={`Photo ${j + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph.url} alt="" className="h-14 w-20 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
