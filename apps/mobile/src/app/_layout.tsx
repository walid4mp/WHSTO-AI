import { IBMPlexMono_400Regular } from '@expo-google-fonts/ibm-plex-mono/400Regular';
import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_500Medium } from '@expo-google-fonts/ibm-plex-sans/500Medium';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SetupNotice, Splash } from '@/components/brand';
import { ToastProvider } from '@/components/ui';
import { PreferencesProvider, useUi } from '@/lib/preferences';
import { SessionProvider, useSession } from '@/lib/session';
import { configured } from '@/lib/supabase';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexSans_600SemiBold, IBMPlexMono_400Regular,
    IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_600SemiBold,
  });
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        {configured ? <SessionProvider><ToastProvider><Routes /></ToastProvider></SessionProvider> : <Unconfigured />}
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}
function Unconfigured() {
  useEffect(() => { void SplashScreen.hideAsync(); }, []);
  return <SetupNotice />;
}

function Routes() {
  const { p, scheme } = useUi();
  const session = useSession();
  useEffect(() => {
    if (session !== undefined) void SplashScreen.hideAsync();
  }, [session]);
  if (session === undefined) return <Splash />;
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
        <Stack.Protected guard={session !== null}><Stack.Screen name="(app)" /></Stack.Protected>
        <Stack.Protected guard={session === null}>
          <Stack.Screen name="welcome" /><Stack.Screen name="login" /><Stack.Screen name="signup" />
        </Stack.Protected>
        {/* Stays open after the code signs the user in, so the new password can be set. */}
        <Stack.Screen name="forgot" />
      </Stack>
    </>
  );
}
