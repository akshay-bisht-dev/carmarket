'use client';

import { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useApp } from './providers';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaClient() {
  const { t } = useApp();
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (localStorage.getItem('cm_install_dismissed')) return;
      setInstallEvt(e as BeforeInstallPromptEvent);
    };
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    setOffline(!navigator.onLine);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return (
    <>
      {offline && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-2 bg-slate-900 px-4 py-2 text-sm text-white">
          <WifiOff size={16} /> {t('pwa.offline')}
        </div>
      )}
      {installEvt && !offline && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-lg">
          <Download size={18} className="text-brand-600" />
          <span className="text-sm font-medium">{t('pwa.install')}</span>
          <button
            className="btn btn-primary btn-sm"
            onClick={async () => {
              await installEvt.prompt();
              setInstallEvt(null);
            }}
          >
            Install
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              localStorage.setItem('cm_install_dismissed', '1');
              setInstallEvt(null);
            }}
          >
            {t('common.close')}
          </button>
        </div>
      )}
    </>
  );
}

/** Subscribe the current browser to web push (VAPID key from the API). */
export async function enablePush(api: (p: string, o?: { method?: string; body?: unknown }) => Promise<any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Push notifications are not supported in this browser');
  const { publicKey } = await api('/notifications/push/public-key');
  if (!publicKey) throw new Error('Push notifications are not configured on the server');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notification permission was not granted');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const raw = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (publicKey.length % 4)) % 4));
  const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/notifications/push/subscribe', { method: 'POST', body: sub.toJSON() });
}
