import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WHSTO AI', short_name: 'WHSTO AI', start_url: '/home', display: 'standalone',
    background_color: '#0B1026', theme_color: '#0B1026',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
