'use client';
import { useGitHub, useGitHubConnect } from '@whsto/core/react';
import { usePreferences } from '@/lib/preferences';
import { Button, Dialog, useToast } from './ui';

/** Shown only where the server can connect accounts. Public repositories work without it. */
export function GitHubSection() {
  const { t } = usePreferences();
  const toast = useToast();
  const { data } = useGitHub();
  const { code, ended, connect, disconnect, cancel } = useGitHubConnect();
  if (!data || (!data.available && !data.login)) return null;
  return (
    <section className="settings-section">
      <h2>{t('github.title')}</h2>
      <p className="muted" style={{ maxInlineSize: '68ch' }}>{t('github.body')}</p>
      {data.login ? (
        <div className="setting"><span>{t('github.connected', { login: data.login })}</span><Button busy={disconnect.isPending} onClick={() => disconnect.mutate(undefined, { onError: toast.error })}>{t('github.disconnect')}</Button></div>
      ) : <div><Button busy={connect.isPending} onClick={() => connect.mutate(undefined, { onError: toast.error })}>{t('github.connect')}</Button></div>}
      {ended ? <p role="status">{t(`github.${ended}`)}</p> : null}
      {code ? (
        <Dialog title={t('github.connect')} onClose={cancel}>
          <p>{t('github.code')}</p>
          <p className="device-code" dir="ltr">{code.code}</p>
          <div className="row"><a className="button button-primary" href={code.url} target="_blank" rel="noopener noreferrer">{t('github.open')}</a><span className="muted" role="status">{t('github.waiting')}</span></div>
        </Dialog>
      ) : null}
    </section>
  );
}
