import type { Session } from '@supabase/supabase-js';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { createApi } from '@whsto/core';
import { ApiProvider, queryDefaults, resetCache } from '@whsto/core/react';
import { apiUrl, supabase } from './supabase';

/** undefined while the stored session is being read. */
const SessionContext = createContext<Session | null | undefined>(undefined);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [queries] = useState(() => new QueryClient({ defaultOptions: { queries: queryDefaults } }));
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const api = useMemo(() => createApi({
    baseUrl: apiUrl,
    getToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
    onUnauthorized: () => void supabase().auth.signOut({ scope: 'local' }),
  }), []);

  useEffect(() => {
    let userId: string | null = null;
    const { data } = supabase().auth.onAuthStateChange((_event, next) => {
      if (userId && next?.user.id !== userId) resetCache(queries);
      userId = next?.user.id ?? null;
      setSession(next);
    });
    // Timers stop in the background, so refreshing starts again when the app returns.
    const state = AppState.addEventListener('change', (status) => {
      focusManager.setFocused(status === 'active');
      if (status === 'active') void supabase().auth.startAutoRefresh();
      else void supabase().auth.stopAutoRefresh();
    });
    return () => {
      data.subscription.unsubscribe();
      state.remove();
    };
  }, [queries]);

  return (
    <QueryClientProvider client={queries}>
      <ApiProvider api={api}><SessionContext.Provider value={session}>{children}</SessionContext.Provider></ApiProvider>
    </QueryClientProvider>
  );
}
