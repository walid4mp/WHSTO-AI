import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Config } from './config.ts';
import { AppError, notFound } from './errors.ts';

export type Db = SupabaseClient;
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** Bypasses RLS. Every query made with it must filter by user_id. */
export const createAdminDb = (config: Config): Db =>
  createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, { auth });

/** Acts as the signed-in user, so RLS decides what it can touch. */
export const createUserDb = (config: Config, token: string): Db =>
  createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

interface Result<T> { data: T; error: { code?: string; message: string } | null }

/** Unwraps a Supabase result. Only the SQLSTATE decides what the client sees. */
export function ok<T>(result: Result<T>): NonNullable<T> {
  const { data, error } = result;
  if (error) {
    if (['PGRST116', '23503', 'P0002'].includes(error.code ?? '')) throw notFound();
    if (error.code === '42501') throw new AppError(403, 'forbidden');
    if (error.code === '23505') throw new AppError(409, 'duplicate');
    if (error.code === '23514' || error.code?.startsWith('22')) throw new AppError(400, 'validation');
    throw new Error(`Database error ${error.code ?? ''}: ${error.message}`);
  }
  return data as NonNullable<T>;
}
