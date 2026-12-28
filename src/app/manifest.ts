import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BookNest — Digital Public Library & Book Exchange',
    short_name: 'BookNest',
    description:
      'Donate books, browse shared catalogs, manage borrowing and due-date returns, and coordinate peer-to-peer book exchanges.',
    start_url: '/',
    display: 'standalone',
    background_color: '#eef3f9',
    theme_color: '#0f2744',
    orientation: 'any',
    icons: [
      {
        src: '/booknest-logo.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/booknest-logo.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
