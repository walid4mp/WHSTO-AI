import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sessionStorage } from './storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
export const configured = Boolean(url && key && apiUrl);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  client ??= createClient(url!, key!, {
    auth: { ...(sessionStorage ? { storage: sessionStorage } : {}), persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}
