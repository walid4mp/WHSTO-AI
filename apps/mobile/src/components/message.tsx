import { memo } from 'react';
import { Image, View } from 'react-native';
import { errorKey, radius, type ActionProposal, type Message } from '@whsto/core';
import type { ChatPhase } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { ActionCard } from './action-card';
import { ThinkingArc } from './arc';
import { Copy, FileText, RotateCcw, Square, Volume2 } from './icons';
import { Markdown } from './markdown';
import { MadePicture } from './made-picture';
import { Sources } from './sources';
import { ErrorState, IconBtn, Txt, useCopy } from './ui';

export const UserMessage = memo(function UserMessage({ message }: { message: Message }) {
  const { p } = useUi();
  const images = message.attachments.filter((a) => a.kind === 'image' && a.url);
  const others = message.attachments.filter((a) => !images.includes(a));
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '86%', gap: 8, alignItems: 'flex-end' }}>
      {images.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>{images.map((a) => <Image key={a.id} accessibilityLabel={a.name} source={{ uri: a.url! }} style={{ width: 150, height: 150, borderRadius: radius.md, backgroundColor: p.raised }} />)}</View> : null}
      {others.map((a) => <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: p.raised, maxWidth: '100%' }}><FileText size={18} color={p.muted} /><Txt numberOfLines={1} style={{ flexShrink: 1, fontSize: 14 }}>{a.name}</Txt></View>)}
      {message.content ? <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderBottomEndRadius: 6, backgroundColor: p.raised }}><Txt selectable>{message.content}</Txt></View> : null}
    </View>
  );
});

export const AssistantMessage = memo(function AssistantMessage({ message, phase, last, reading, onRead, onRegenerate, onAction }: {
  message: Message; phase: ChatPhase | null; last: boolean; reading: boolean;
  onRead: (message: Message) => void; onRegenerate: () => void; onAction: (action: ActionProposal) => void;
}) {
  const { t } = useUi();
  const copy = useCopy();
  const waiting = phase === 'thinking' ? t('chat.thinking') : phase === 'searching' ? t('chat.searching') : phase === 'reading' ? t('chat.reading') : phase === 'proposing' ? t('chat.proposing') : phase === 'drawing' ? t('chat.drawing') : null;
  return (
    <View style={{ gap: 12 }}>
      {message.content ? <Markdown text={message.content} /> : null}
      {waiting ? <ThinkingArc label={waiting} /> : null}
      {message.creations?.map((c) => <MadePicture key={c.id} id={c.id} prompt={c.prompt} />)}
      {message.sources.length ? <Sources sources={message.sources} /> : null}
      {message.actions.map((a) => <ActionCard key={a.id} action={a} onChange={onAction} />)}
      {message.status === 'stopped' ? <Txt v="caption" c="muted">{t('chat.stopped')}</Txt> : null}
      {message.status === 'error' ? <ErrorState error={{ code: message.error_code ?? '' }} {...(last ? { retry: onRegenerate } : {})} /> : null}
      {phase === null && message.content ? (
        <View style={{ flexDirection: 'row', marginStart: -11 }}>
          <IconBtn label={t('common.copy')} icon={Copy} size={18} onPress={() => copy(message.content)} />
          <IconBtn label={t(reading ? 'chat.stop_reading' : 'chat.read_aloud')} icon={reading ? Square : Volume2} size={18} onPress={() => onRead(message)} />
          {last && message.status !== 'error' ? <IconBtn label={t('chat.regenerate')} icon={RotateCcw} size={18} onPress={onRegenerate} /> : null}
        </View>
      ) : null}
    </View>
  );
});
export const messageError = (m: Message | undefined) => (m?.status === 'error' ? errorKey({ code: m.error_code ?? '' }) : null);
