import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Splash } from '@/components/brand';
import { useSession } from '@/lib/session';

export default function Index() {
  const session = useSession();
  const [welcomed, setWelcomed] = useState<boolean | null>(null);
  useEffect(() => { void AsyncStorage.getItem('whsto.welcomed').then((v) => setWelcomed(v !== null)); }, []);
  if (session) return <Redirect href="/home" />;
  if (welcomed === null) return <Splash />;
  return <Redirect href={welcomed ? '/login' : '/welcome'} />;
}
