import http from 'node:http';
import https from 'node:https';
import { lookup as resolve, type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { detectFile } from '../files/detect.ts';
import { extractDocument } from '../files/extract.ts';

const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT = 10_000;
const MAX_REDIRECTS = 4;
export const MAX_PAGE_CHARS = 60_000;

/** Everything that is not a public address on the internet. */
const reserved = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24],
  ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) reserved.addSubnet(net, bits, 'ipv4');
/** The public part of IPv6, without documentation, tunnels and translated IPv4 addresses. */
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const special6 = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) special6.addSubnet(net, bits, 'ipv6');
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !reserved.check(ip, 'ipv4');
  return family === 6 && global6.check(ip, 'ipv6') && !special6.check(ip, 'ipv6');
}

export class PageError extends Error {}
export interface WebPage { url: string; title: string; text: string; published_at: string | null; truncated: boolean }
export type PageReader = (url: string, signal: AbortSignal) => Promise<WebPage>;

/** The address is checked where the connection is made, so a name cannot point elsewhere between the check and the use. */
const guardedLookup = (allowed: (ip: string) => boolean): LookupFunction => (host, options, done) => {
  resolve(host, { ...options, all: true }, (error, found) => {
    const list = (found as LookupAddress[] | undefined)?.filter((a) => allowed(a.address)) ?? [];
    if (error || !list[0]) return done(error ?? new PageError('address not allowed'), '', 4);
    if (options.all) (done as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    else done(null, list[0].address, list[0].family);
  });
};

function get(url: URL, allowed: (ip: string) => boolean, signal: AbortSignal): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((done, fail) => {
    const request = (url.protocol === 'https:' ? https : http).get(url, {
      lookup: guardedLookup(allowed), signal, agent: false,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; WHSTO-AI page reader)', accept: 'text/html,application/pdf,text/plain;q=0.9,*/*;q=0.1', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'ar,en,fr;q=0.8' },
    }, (response) => {
      const parts: Buffer[] = [];
      let size = 0;
      response.on('data', (part: Buffer) => {
        size += part.length;
        if (size > MAX_BYTES) request.destroy(new PageError('page too large'));
        else parts.push(part);
      });
      response.on('end', () => done({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(parts) }));
      response.on('error', fail);
    });
    request.on('error', fail);
  });
}
function decompress(body: Buffer, encoding: string | undefined): Buffer {
  const options = { maxOutputLength: MAX_BYTES * 3 };
  if (encoding === 'gzip') return gunzipSync(body, options);
  if (encoding === 'br') return brotliDecompressSync(body, options);
  if (encoding === 'deflate') return inflateSync(body, options);
  return body;
}

function checked(address: string, allowed: (ip: string) => boolean, ports: readonly string[] | null): URL {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new PageError('not an address');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || (ports && !ports.includes(url.port))) throw new PageError('address not allowed');
  // A bare IP address never goes through the lookup above.
  if (isIP(host) && !allowed(host)) throw new PageError('address not allowed');
  url.hash = '';
  return url;
}

/** Reads public pages and PDF files. `allowed` and `ports` are only for tests with a local server. */
export function createPageReader(allowed: (ip: string) => boolean = isPublicAddress, ports: readonly string[] | null = ['']): PageReader {
  return async (address, outer) => {
    const signal = AbortSignal.any([outer, AbortSignal.timeout(TIMEOUT)]);
    let url = checked(address, allowed, ports);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { status, headers, body } = await get(url, allowed, signal);
      if (status >= 300 && status < 400 && headers.location) {
        url = checked(new URL(headers.location, url).href, allowed, ports);
        continue;
      }
      if (status < 200 || status >= 300) throw new PageError(`the page answered ${status}`);
      const data = decompress(body, headers['content-encoding']);
      const declared = headers['content-type'] ?? '';
      const html = /html|xml/i.test(declared);
      // Other types are recognised from their content, as for an upload.
      const mime = html ? 'text/html' : (await detectFile(/json|text|markdown/i.test(declared) ? 'page.txt' : 'page', data)).mime;
      if (mime.startsWith('image/')) throw new PageError('not a text');
      const { text, truncated, title, published_at } = await extractDocument(data, mime, { url: url.href, charset: /charset=["']?([\w-]+)/i.exec(declared)?.[1] ?? null });
      if (!text) throw new PageError('no readable text');
      return { url: url.href, title: title || url.hostname, text: text.slice(0, MAX_PAGE_CHARS), published_at: published_at ?? null, truncated: truncated || text.length > MAX_PAGE_CHARS };
    }
    throw new PageError('too many redirects');
  };
}

/** Web addresses written in a text. */
export const linksIn = (text: string): string[] =>
  [...new Set((text.match(/https?:\/\/[^\s<>"'`،؛]+/gi) ?? []).map((l) => l.replace(/[.,;:!?)\]}*_]+$/, '')))];
