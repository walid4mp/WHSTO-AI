import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { cssVariables } from '@whsto/core';
import { bootScript } from '@/lib/preferences-boot';
import { asset } from '@/lib/base';
import { Providers } from '@/lib/providers';

export const metadata: Metadata = {
  title: 'WHSTO AI',
  description: 'One AI. Infinite possibilities. A personal assistant in Arabic, English and French.',
  icons: { icon: asset('/icon.svg') },
};
export const viewport: Viewport = { themeColor: '#0B1026', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The static build has no server to make a nonce: scripts/build-site.mjs allows its scripts by hash instead.
  const nonce = process.env.SITE_BASE ? undefined : (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: cssVariables() }} />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
