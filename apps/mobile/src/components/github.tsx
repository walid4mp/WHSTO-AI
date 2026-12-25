import type { ComponentType, ReactNode } from 'react';
import { Linking } from 'react-native';
import { useGitHub, useGitHubConnect } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { Btn, Sheet, Txt, useToast } from './ui';

/** Shown only where the server can connect accounts. Public repositories work without it. */
export function GitHubSection({ wrap: Wrap }: { wrap: ComponentType<{ title: string; children: ReactNode }> }) {
  const { t } = useUi();
  const toast = useToast();
  const { data } = useGitHub();
  const { code, ended, connect, disconnect, cancel } = useGitHubConnect();
  if (!data || (!data.available && !data.login)) return null;
  return (
    <Wrap title={t('github.title')}>
      <Txt c="muted">{t('github.body')}</Txt>
      {data.login ? <Txt>{t('github.connected', { login: data.login })}</Txt> : null}
      {data.login ? <Btn title={t('github.disconnect')} busy={disconnect.isPending} onPress={() => disconnect.mutate(undefined, { onError: toast.error })} />
        : <Btn title={t('github.connect')} busy={connect.isPending} onPress={() => connect.mutate(undefined, { onError: toast.error })} />}
      {ended ? <Txt>{t(`github.${ended}`)}</Txt> : null}
      {code ? (
        <Sheet title={t('github.connect')} onClose={cancel}>
          <Txt>{t('github.code')}</Txt>
          <Txt v="title" selectable style={{ textAlign: 'center', letterSpacing: 2 }}>{code.code}</Txt>
          <Btn variant="primary" title={t('github.open')} onPress={() => void Linking.openURL(code.url)} />
          <Txt v="caption" c="muted">{t('github.waiting')}</Txt>
        </Sheet>
      ) : null}
    </Wrap>
  );
}
