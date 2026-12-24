'use client';
import { useT } from '@/lib/preferences';
export function NotFoundText() {
  return <h1>{useT()('error.not_found')}</h1>;
}
