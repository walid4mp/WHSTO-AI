import { Worker } from 'node:worker_threads';

export const MAX_TEXT_CHARS = 400_000;
const TIMEOUT = 30_000;

export interface Extraction { status: 'ready' | 'no_text' | 'failed'; text: string | null; truncated: boolean; title?: string; published_at?: string | null }
/** What a web page needs besides its bytes. */
export interface PageHints { url: string; charset: string | null }

/**
 * Parses an untrusted document in its own thread with a memory cap and a deadline,
 * so a hostile file can fail but cannot stall or crash the API.
 */
export function extractDocument(data: Buffer, mime: string, page: PageHints | null = null, timeout = TIMEOUT): Promise<Extraction> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./extract.worker.ts', import.meta.url), {
      workerData: { data: new Uint8Array(data), mime, page, maxChars: MAX_TEXT_CHARS },
      resourceLimits: { maxOldGenerationSizeMb: 512 },
      // The worker gets no secrets.
      env: {},
      stdout: true,
      stderr: true,
    });
    const finish = (result: Extraction) => {
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    };
    const failed: Extraction = { status: 'failed', text: null, truncated: false };
    const timer = setTimeout(() => finish(failed), timeout);
    worker.once('message', ({ text, ...rest }: Extraction) =>
      finish(text ? { ...rest, status: 'ready', text } : { status: 'no_text', text: null, truncated: false }));
    worker.once('error', () => finish(failed));
    worker.once('exit', () => finish(failed));
  });
}
