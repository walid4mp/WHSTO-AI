import { Suspense, type ReactNode } from 'react';
import { Splash } from '@/components/brand';
import { AppShell } from '@/components/shell';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Splash />}><AppShell>{children}</AppShell></Suspense>;
}
