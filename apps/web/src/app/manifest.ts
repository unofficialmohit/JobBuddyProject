import type { MetadataRoute } from 'next';
import { DEFAULT_COLOR, lookOf } from '@jobbuddy/shared/look';

/** Install details for browsers: name, colours and icons (the briefcase on teal, whatever the site's colour is). */
export default function manifest(): MetadataRoute.Manifest {
  const { ground } = lookOf(DEFAULT_COLOR).brand;
  return {
    name: 'JobBuddy',
    short_name: 'JobBuddy',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: ground,
    theme_color: ground,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
