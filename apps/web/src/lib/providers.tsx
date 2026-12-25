'use client';
import type { Session } from '@supabase/supabase-js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createApi } from '@whsto/core';
import { ApiProvider, queryDefaults, resetCache, useAppInfo } from '@whsto/core/react';
import { SetupNotice, Splash } from '@/components/brand';
import { ToastProvider } from '@/components/ui';
import { PreferencesProvider, usePreferences } from './preferences';
import { apiUrl, configured, supabase } from './supabase';

/** undefined while the stored session is being read. */
const SessionContext = createContext<Session | null | undefined>(undefined);
export const useSession = () => useContext(SessionContext);

const never = () => () => {};
const useMounted = () => useSyncExternalStore(never, () => true, () => false);

export function Providers({ children }: { children: ReactNode }) {
  if (!useMounted()) return <Splash />;
  return (
    <PreferencesProvider>
      {configured ? <Connected>{children}</Connected> : <SetupNotice />}
    </PreferencesProvider>
  );
}

/** Puts the words an administrator changed in place of the built-in ones. */
function Words() {
  const { setTexts } = usePreferences();
  const texts = useAppInfo().data?.texts;
  useEffect(() => setTexts(texts), [texts, setTexts]);
  return null;
}

function Connected({ children }: { children: ReactNode }) {
  const [queries] = useState(() => new QueryClient({ defaultOptions: { queries: queryDefaults } }));
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const api = useMemo(() => createApi({
    baseUrl: apiUrl,
    getToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
    // The session was revoked elsewhere: drop it here too.
    onUnauthorized: () => void supabase().auth.signOut({ scope: 'local' }),
  }), []);

  useEffect(() => {
    let userId: string | null = null;
    const { data } = supabase().auth.onAuthStateChange((_event, next) => {
      if (userId && next?.user.id !== userId) resetCache(queries);
      userId = next?.user.id ?? null;
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [queries]);

  return (
    <QueryClientProvider client={queries}>
      <ApiProvider api={api}>
        <SessionContext value={session}>
          <Words /><ToastProvider>{children}</ToastProvider>
        </SessionContext>
      </ApiProvider>
    </QueryClientProvider>
  );
}
