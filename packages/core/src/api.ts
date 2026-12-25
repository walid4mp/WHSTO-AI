import type { StreamEvent } from './types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  constructor(status: number, code: string, details: Record<string, unknown> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiOptions {
  baseUrl: string;
  getToken: () => Promise<string | null>;
  /** React Native passes expo/fetch here, because its built-in fetch cannot stream. */
  fetch?: typeof globalThis.fetch;
  onUnauthorized?: () => void;
}

/** Reads a server-sent event stream. Events may be split anywhere, including inside a character. */
export async function* parseEventStream(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
        if (data) yield JSON.parse(data) as StreamEvent;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

export function createApi(options: ApiOptions) {
  const doFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));

  async function raw(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    const token = await options.getToken();
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const headers: Record<string, string> = {};
    if (token) headers['authorization'] = `Bearer ${token}`;
    if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
    let response: Response;
    try {
      response = await doFetch(options.baseUrl + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: isForm ? (body as FormData) : JSON.stringify(body) }),
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(0, 'offline');
    }
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: { code?: string; details?: Record<string, unknown> } } | null;
      if (response.status === 401 || payload?.error?.code === 'suspended') options.onUnauthorized?.();
      throw new ApiError(response.status, payload?.error?.code ?? 'server_error', payload?.error?.details);
    }
    return response;
  }

  async function json<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await raw(method, path, body, signal);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  async function* stream(path: string, body: unknown, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const response = await raw('POST', path, body, signal);
    if (!response.body) throw new ApiError(0, 'offline');
    let finished = false;
    for await (const event of parseEventStream(response.body as ReadableStream<Uint8Array>)) {
      if (event.type === 'done' || event.type === 'error') finished = true;
      yield event;
    }
    if (!finished && !signal.aborted) throw new ApiError(0, 'offline');
  }

  return {
    raw,
    stream,
    get: <T>(path: string, signal?: AbortSignal) => json<T>('GET', path, undefined, signal),
    post: <T>(path: string, body?: unknown, signal?: AbortSignal) => json<T>('POST', path, body, signal),
    patch: <T>(path: string, body: unknown) => json<T>('PATCH', path, body),
    del: <T = void>(path: string, body?: unknown) => json<T>('DELETE', path, body),
  };
}
export type Api = ReturnType<typeof createApi>;
