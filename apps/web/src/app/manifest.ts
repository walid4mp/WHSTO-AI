import type { MetadataRoute } from 'next';
import { asset } from '@/lib/base';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WHSTO AI', short_name: 'WHSTO AI', start_url: asset('/home/'), scope: asset('/'), display: 'standalone',
    background_color: '#0B1026', theme_color: '#0B1026',
    icons: [{ src: asset('/icon.svg'), sizes: 'any', type: 'image/svg+xml' }],
  };
}
