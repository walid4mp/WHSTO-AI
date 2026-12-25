'use client';
import { useState } from 'react';
import { ApiError } from '@whsto/core';
import { useCreation } from '@whsto/core/react';
import { useT } from '@/lib/preferences';
import { ThinkingArc } from './arc';
import { Creation } from './create/creations';
import { ErrorState } from './ui';

/** A picture made for an answer: a place for it at once, then the picture, or why there is none. */
export function MadePicture({ id, prompt }: { id: string; prompt: string }) {
  const t = useT();
  const { data: m, error, refetch } = useCreation(id);
  const [open, setOpen] = useState(false);
  if (error instanceof ApiError && error.status === 404) return null;
  if (error && !m) return <ErrorState error={error} retry={() => void refetch()} />;
  if (m?.status === 'failed') return <ErrorState error={{ code: m.error_code }} />;
  const [w, h] = String(m?.options.ratio ?? '1:1').split(':');
  return (
    <>
      <button type="button" className="made-picture" style={{ aspectRatio: `${w} / ${h}` }} disabled={!m?.url} onClick={() => setOpen(true)} aria-label={prompt}>
        {m?.url ? <img src={m.url} alt="" /> : <ThinkingArc label={t('create.running')} />}
      </button>
      {open && m ? <Creation media={m} onClose={() => setOpen(false)} onUse={undefined} onVideo={undefined} /> : null}
    </>
  );
}
