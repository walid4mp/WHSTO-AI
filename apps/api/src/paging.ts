import type { Page } from '@whsto/core';
import { ok } from './db.ts';

interface Pageable {
  lt(column: string, value: string): Pageable;
  order(column: string, options: { ascending: boolean }): Pageable;
  limit(count: number): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

/** Newest first. The cursor is the timestamp of the last row returned. */
export async function page<T>(query: unknown, column: string, size: number, before?: string): Promise<Page<T>> {
  let request = query as Pageable;
  if (before) request = request.lt(column, before);
  const rows = ok(await request.order(column, { ascending: false }).limit(size + 1)) as (T & Record<string, unknown>)[];
  const items = rows.slice(0, size);
  return { items, next: rows.length > size ? String(items.at(-1)![column]) : null };
}
