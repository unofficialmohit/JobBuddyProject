import type { MetadataRoute } from 'next';

/** Install details for browsers: name, colours and icons (the J on pine). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'JobBuddy',
    short_name: 'JobBuddy',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#15372b',
    theme_color: '#15372b',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
