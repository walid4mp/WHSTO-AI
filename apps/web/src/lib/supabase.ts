import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? '';
export const configured = Boolean(url && key && apiUrl);

let client: SupabaseClient | null = null;
/** Browser only. Created on first use so the server never holds a session. */
export function supabase(): SupabaseClient {
  client ??= createClient(url!, key!);
  return client;
}
