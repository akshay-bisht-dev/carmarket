'use client';

import { useEffect } from 'react';
import { track } from '@/lib/api';

export function ViewTracker({ event, props }: { event: string; props: Record<string, string> }) {
  useEffect(() => {
    track(event, props);
  }, [event, props]);
  return null;
}
