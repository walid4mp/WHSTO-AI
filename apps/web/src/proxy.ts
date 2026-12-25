import { NextResponse, type NextRequest } from 'next/server';

const origin = (url: string | undefined) => (url ? new URL(url).origin : '');

/** A fresh nonce per page keeps injected scripts from running, which protects the stored session. */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  // Pictures come from here when the server keeps files in Cloudflare R2.
  const files = origin(process.env.NEXT_PUBLIC_FILES_URL);
  const api = origin(process.env.NEXT_PUBLIC_API_URL);
  const dev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabase} ${files}`,
    `media-src 'self' blob: ${supabase} ${files}`,
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${api} ${files}${dev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', csp);
  return response;
}
export const config = { matcher: [{ source: '/((?!_next/static|_next/image|.*\\.(?:svg|png|ico|webmanifest|webp|glb)$).*)' }] };
