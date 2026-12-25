import { useState } from 'react';
import { ActivityIndicator, Image } from 'react-native';
import { ApiError, radius } from '@whsto/core';
import { useCreation } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { Creation } from './creation';
import { Tap } from './tap';
import { ErrorState, Txt } from './ui';

/** A picture made for an answer: a place for it at once, then the picture, or why there is none. */
export function MadePicture({ id, prompt }: { id: string; prompt: string }) {
  const { p, t } = useUi();
  const { data: m, error, refetch } = useCreation(id);
  const [open, setOpen] = useState(false);
  if (error instanceof ApiError && error.status === 404) return null;
  if (error && !m) return <ErrorState error={error} retry={() => void refetch()} />;
  if (m?.status === 'failed') return <ErrorState error={{ code: m.error_code }} />;
  const [w = 1, h = 1] = String(m?.options.ratio ?? '1:1').split(':').map(Number);
  return (
    <>
      <Tap accessibilityRole="button" accessibilityLabel={prompt} disabled={!m?.url} onPress={() => setOpen(true)}
        style={{ width: w < h ? '66%' : '100%', aspectRatio: w / h, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        {m?.url ? <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} /> : <><ActivityIndicator color={p.violet} /><Txt v="caption" c="muted">{t('create.running')}</Txt></>}
      </Tap>
      {open && m ? <Creation media={m} onClose={() => setOpen(false)} onUse={undefined} onVideo={undefined} /> : null}
    </>
  );
}
