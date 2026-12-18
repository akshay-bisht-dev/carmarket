import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CarMarket – New & Used Cars',
    short_name: 'CarMarket',
    description: 'Buy and sell new and used cars across India.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#1f5ad6',
    lang: 'en-IN',
    categories: ['shopping', 'lifestyle'],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Used cars', url: '/cars?type=USED' },
      { name: 'Saved cars', url: '/account/favourites' },
      { name: 'Sell your car', url: '/sell' },
    ],
  };
}
