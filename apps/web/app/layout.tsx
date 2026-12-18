import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProvider } from '@/components/providers';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { PwaClient } from '@/components/pwa';
import { getT } from '@/lib/locale';
import { SITE } from '@/lib/server';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'CarMarket – New & Used Cars in India', template: '%s | CarMarket' },
  description: 'Buy and sell new and verified used cars from trusted dealers and owners across India. Compare prices, get on-road quotes and EMI options.',
  applicationName: 'CarMarket',
  manifest: '/manifest.webmanifest',
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'CarMarket', locale: 'en_IN' },
  appleWebApp: { capable: true, title: 'CarMarket', statusBarStyle: 'default' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#1f5ad6', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, t } = await getT();
  return (
    <html lang={locale === 'hi' ? 'hi-IN' : 'en-IN'}>
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased">
        <AppProvider initialLocale={locale}>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
            Skip to content
          </a>
          <Header />
          <main id="main" className="flex-1">
            {children}
          </main>
          <Footer t={t} />
          <PwaClient />
        </AppProvider>
      </body>
    </html>
  );
}
