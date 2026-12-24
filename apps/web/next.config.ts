import type { NextConfig } from 'next';
import { cpSync } from 'node:fs';
import path from 'node:path';

// `npm run build:site` makes plain files that live under a folder of another website, such as whsto.com/ai.
const site = process.env.SITE_BASE;

// The character's model and pictures are kept once, in its package.
cpSync(path.join(import.meta.dirname, '../../packages/mascot/assets'), path.join(import.meta.dirname, 'public/mascot'), { recursive: true });

const config: NextConfig = {
  transpilePackages: ['@whsto/core', '@whsto/mascot'],
  // The Docker image needs a self-contained server; `next start` needs the regular output.
  ...(process.env.STANDALONE ? { output: 'standalone' as const } : {}),
  ...(site ? { output: 'export' as const, basePath: site, trailingSlash: true } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: site ?? '' },
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  poweredByHeader: false,
  // A static host sends its own headers.
  ...(site ? {} : { async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    }];
  } }),
};
export default config;
