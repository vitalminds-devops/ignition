import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/m',
    name: 'Ignition',
    short_name: 'Ignition',
    description: 'Ignition Vehicle Management System',
    start_url: '/m',
    display: 'standalone',
    background_color: '#f5f6f6',
    theme_color: '#f5f6f6',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
