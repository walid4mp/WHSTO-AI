import { describe, expect, it } from 'vitest';
import { bucketOf, presign } from '../../src/storage.ts';
import { loadConfig } from '../../src/config.ts';

const base = { SUPABASE_URL: 'http://localhost:1', SUPABASE_PUBLISHABLE_KEY: 'x'.repeat(20), SUPABASE_SECRET_KEY: 'x'.repeat(20) };
describe('file links', () => {
  it('are signed as in the example Amazon publishes', () => {
    const url = presign({ endpoint: 'https://examplebucket.s3.amazonaws.com', region: 'us-east-1', name: '', keyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
      'GET', 'test.txt', 86_400, {}, new Date('2013-05-24T00:00:00Z'));
    expect(new URL(url).searchParams.get('X-Amz-Signature')).toBe('aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
  });
  it('use R2 only when everything it needs is there', () => {
    expect(bucketOf(loadConfig(base))).toBeNull();
    const keys = { ...base, R2_BUCKET: 'files', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret' };
    expect(bucketOf(loadConfig(keys))).toBeNull();
    expect(bucketOf(loadConfig({ ...keys, CLOUDFLARE_ACCOUNT_ID: 'abc' }))).toMatchObject({ endpoint: 'https://abc.r2.cloudflarestorage.com', region: 'auto' });
  });
});
