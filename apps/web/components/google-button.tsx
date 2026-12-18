'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };
  }
}

/** Google Identity Services button. Hidden unless NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured. */
export function GoogleButton({ onToken }: { onToken: (idToken: string) => void }) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready || !clientId || !ref.current || !window.google) return;
    window.google.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => onToken(r.credential) });
    window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 320, text: 'continue_with' });
  }, [ready, clientId, onToken]);
  if (!clientId) return null;
  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onLoad={() => setReady(true)} />
      <div ref={ref} className="flex justify-center" />
    </>
  );
}
