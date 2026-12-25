import { createHash, createHmac } from 'node:crypto';
import type { Config } from './config.ts';
import type { Db } from './db.ts';

/** Private places for files. Nothing in them is public: people get links that expire. */
export type Area = 'attachments' | 'media' | 'originals';
export interface Bucket { endpoint: string; region: string; name: string; keyId: string; secret: string }
type Method = 'GET' | 'PUT' | 'DELETE';

const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();

/** An address that allows one kind of request to one file for a while (AWS Signature 4, which R2 uses). */
export function presign(bucket: Bucket, method: Method, key: string, seconds: number, query: Record<string, string> = {}, at = new Date()): string {
  const base = new URL(bucket.endpoint);
  const path = `${base.pathname.replace(/\/$/, '')}/${[bucket.name, ...key.split('/')].filter(Boolean).map(encode).join('/')}`;
  const time = at.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = time.slice(0, 8);
  const scope = `${day}/${bucket.region}/s3/aws4_request`;
  const params = Object.entries({
    ...query, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${bucket.keyId}/${scope}`, 'X-Amz-Date': time, 'X-Amz-Expires': String(seconds), 'X-Amz-SignedHeaders': 'host',
  }).map(([k, v]) => [encode(k), encode(v)] as const).sort(([a], [b]) => (a < b ? -1 : 1)).map((p) => p.join('=')).join('&');
  const request = [method, path, params, `host:${base.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', time, scope, createHash('sha256').update(request).digest('hex')].join('\n');
  const signing = ['s3', 'aws4_request'].reduce<Buffer>(hmac, hmac(hmac(`AWS4${bucket.secret}`, day), bucket.region));
  return `${base.origin}${path}?${params}&X-Amz-Signature=${hmac(signing, toSign).toString('hex')}`;
}

export const bucketOf = (c: Config): Bucket | null => (c.R2_BUCKET && c.R2_ACCESS_KEY_ID && c.R2_SECRET_ACCESS_KEY && (c.R2_ENDPOINT ?? c.CLOUDFLARE_ACCOUNT_ID)
  ? { endpoint: c.R2_ENDPOINT ?? `https://${c.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`, region: c.R2_REGION, name: c.R2_BUCKET, keyId: c.R2_ACCESS_KEY_ID, secret: c.R2_SECRET_ACCESS_KEY } : null);

/** Marks a saved path as being in R2. Paths without it are in Supabase, so what was saved before R2 was set up keeps working. */
const MARK = 'r2:';

/** Files in Cloudflare R2 when it is set up, otherwise in Supabase Storage. */
export function createStorage(admin: Db, bucket: Bucket | null) {
  const inR2 = (path: string) => path.startsWith(MARK);
  const key = (area: Area, path: string) => `${area}/${path.slice(MARK.length)}`;
  const need = () => { if (!bucket) throw new Error('This file is in R2, which is not set up on this server.'); return bucket; };
  /** The same request twice has the same result here, so a dropped connection is tried again. */
  async function call(method: Method, name: string, query: Record<string, string> = {}, body?: { data: Buffer; mime: string }): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(presign(need(), method, name, 300, query), {
          method, signal: AbortSignal.timeout(120_000), ...(body ? { body: new Uint8Array(body.data), headers: { 'content-type': body.mime } } : {}),
        });
        if (response.ok) return response;
        await response.body?.cancel();
        const error = Object.assign(new Error(`R2 ${method} answered ${response.status}`), { final: response.status < 500 && response.status !== 429 });
        throw error;
      } catch (error) {
        if (attempt === 3 || (error as { final?: boolean }).final) throw error;
        await new Promise((done) => setTimeout(done, attempt * 400));
      }
    }
  }

  return {
    place: bucket ? 'r2' as const : 'supabase' as const,
    /** Returns the path to save in the database. */
    async put(area: Area, path: string, data: Buffer, mime: string): Promise<string> {
      if (bucket) {
        await call('PUT', `${area}/${path}`, {}, { data, mime });
        return MARK + path;
      }
      const { error } = await admin.storage.from(area).upload(path, data, { contentType: mime, cacheControl: '3600' });
      if (error) throw error;
      return path;
    },
    async get(area: Area, path: string): Promise<Buffer> {
      if (inR2(path)) return Buffer.from(await (await call('GET', key(area, path))).arrayBuffer());
      const { data, error } = await admin.storage.from(area).download(path);
      if (error) throw error;
      return Buffer.from(await data.arrayBuffer());
    },
    async remove(area: Area, paths: string[]): Promise<void> {
      for (const path of paths.filter(inR2)) await call('DELETE', key(area, path));
      const others = paths.filter((p) => !inR2(p));
      const { error } = others.length ? await admin.storage.from(area).remove(others) : { error: null };
      if (error) throw error;
    },
    /** `name` makes the browser save the file under it. */
    async link(area: Area, path: string, seconds: number, name?: string): Promise<string> {
      if (inR2(path)) return presign(need(), 'GET', key(area, path), seconds, name ? { 'response-content-disposition': `attachment; filename*=UTF-8''${encode(name)}` } : {});
      const { data, error } = await admin.storage.from(area).createSignedUrl(path, seconds, name ? { download: name } : {});
      if (error) throw error;
      return data.signedUrl;
    },
    async links(area: Area, paths: string[], seconds: number): Promise<Map<string, string>> {
      const found = new Map<string, string>();
      for (const path of paths) if (inR2(path)) found.set(path, presign(need(), 'GET', key(area, path), seconds));
      const others = paths.filter((p) => !inR2(p));
      if (others.length) {
        const { data, error } = await admin.storage.from(area).createSignedUrls(others, seconds);
        if (error) throw error;
        for (const d of data) if (d.path && d.signedUrl) found.set(d.path, d.signedUrl);
      }
      return found;
    },
    /** Everything a person has here, in both places. */
    async clear(area: Area | 'avatars', folder: string): Promise<void> {
      for (;;) {
        const { data, error } = await admin.storage.from(area).list(folder, { limit: 100 });
        if (error) throw error;
        if (!data.length) break;
        const { error: failed } = await admin.storage.from(area).remove(data.map((f) => `${folder}/${f.name}`));
        if (failed) throw failed;
      }
      if (!bucket || area === 'avatars') return;
      for (;;) {
        const list = await (await call('GET', '', { 'list-type': '2', prefix: `${area}/${folder}/` })).text();
        // Names here are ids and extensions, so nothing in them needs unescaping.
        const names = [...list.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]!);
        if (!names.length) return;
        for (const name of names) await call('DELETE', name);
      }
    },
  };
}
export type Storage = ReturnType<typeof createStorage>;
