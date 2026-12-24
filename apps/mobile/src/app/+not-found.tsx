import { router } from 'expo-router';
import { Btn, Empty, Screen } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function NotFound() {
  const { t } = useUi();
  return <Screen><Empty title={t('error.not_found')}><Btn title={t('nav.home')} onPress={() => router.replace('/')} /></Empty></Screen>;
}
