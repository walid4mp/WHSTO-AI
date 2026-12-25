'use client';
import { Copy, FileText, RotateCcw, Square, Volume2 } from 'lucide-react';
import { memo } from 'react';
import { errorKey, type ActionProposal, type Message } from '@whsto/core';
import type { ChatPhase } from '@whsto/core/react';
import { useT } from '@/lib/preferences';
import { ActionCard } from './action-card';
import { ThinkingArc } from './arc';
import { Prose } from './prose';
import { MadePicture } from './made-picture';
import { Sources } from './sources';
import { Button, IconButton, useCopy } from './ui';

export const UserMessage = memo(function UserMessage({ message }: { message: Message }) {
  const t = useT();
  const images = message.attachments.filter((a) => a.kind === 'image' && a.url);
  const others = message.attachments.filter((a) => !images.includes(a));
  return (
    <article className="bubble" aria-label={t('chat.you')}>
      {images.length ? <div className="bubble-images">{images.map((a) => <img key={a.id} src={a.url!} alt={a.name} loading="lazy" />)}</div> : null}
      {others.map((a) => <span key={a.id} className="attachment"><FileText size={18} aria-hidden="true" /><bdi className="truncate">{a.name}</bdi></span>)}
      {message.content ? <div className="bubble-text">{message.content}</div> : null}
    </article>
  );
});

export const AssistantMessage = memo(function AssistantMessage({ message, phase, last, reading, onRead, onRegenerate, onAction }: {
  message: Message; phase: ChatPhase | null; last: boolean; reading: boolean;
  onRead: ((message: Message) => void) | null; onRegenerate: () => void; onAction: (action: ActionProposal) => void;
}) {
  const t = useT();
  const copy = useCopy();
  const waiting = phase === 'thinking' ? t('chat.thinking') : phase === 'searching' ? t('chat.searching') : phase === 'reading' ? t('chat.reading') : phase === 'proposing' ? t('chat.proposing') : phase === 'drawing' ? t('chat.drawing') : null;
  return (
    <article className="answer" aria-label="WHSTO AI" aria-busy={phase !== null}>
      {message.content ? <Prose text={message.content} /> : null}
      {waiting ? <ThinkingArc label={waiting} /> : null}
      {message.creations?.map((c) => <MadePicture key={c.id} id={c.id} prompt={c.prompt} />)}
      {message.sources.length ? <Sources sources={message.sources} /> : null}
      {message.actions.map((a) => <ActionCard key={a.id} action={a} onChange={onAction} />)}
      {message.status === 'stopped' ? <span className="tag">{t('chat.stopped')}</span> : null}
      {message.status === 'error' ? (
        <div className="error-state" role="alert">
          <p>{t(errorKey({ code: message.error_code ?? '' }))}</p>
          {last ? <Button onClick={onRegenerate}>{t('common.retry')}</Button> : null}
        </div>
      ) : null}
      {phase === null && message.content ? (
        <div className="answer-tools">
          <IconButton label={t('common.copy')} icon={Copy} size={18} onClick={() => copy(message.content)} />
          {onRead ? <IconButton label={t(reading ? 'chat.stop_reading' : 'chat.read_aloud')} icon={reading ? Square : Volume2} size={18} onClick={() => onRead(message)} /> : null}
          {last && message.status !== 'error' ? <IconButton label={t('chat.regenerate')} icon={RotateCcw} size={18} onClick={onRegenerate} /> : null}
        </div>
      ) : null}
    </article>
  );
});
