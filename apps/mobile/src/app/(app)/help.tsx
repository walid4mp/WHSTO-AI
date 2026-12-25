import { useState } from 'react';
import { View } from 'react-native';
import { formatMoment, TOPICS, type Topic } from '@whsto/core';
import { useAppInfo, useAskHelp, useTickets } from '@whsto/core/react';
import { TicketSheet } from '@/components/ticket';
import { Btn, Choice, Empty, ErrorState, Forward, Input, Item, Screen, Sheet, Skeleton, Txt, useToast } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Help() {
  const { t, locale, join } = useUi();
  const list = useTickets();
  const open = useAppInfo().data?.support_open !== false;
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState<{ id: string; subject: string } | null>(null);
  return (
    <Screen back title={t('support.title')} body={t(open ? 'support.body' : 'error.support_closed')}>
      {open ? <Btn variant="primary" title={t('support.new')} onPress={() => setAsking(true)} /> : null}
      {list.error && !list.items.length ? <ErrorState error={list.error} retry={() => void list.refetch()} /> : list.isPending ? <Skeleton /> : list.items.length ? (
        <View>{list.items.map((x, i) => (
          <Item key={x.id} last={i === list.items.length - 1} label={x.subject} onPress={() => setShown(x)}>
            <View style={{ flex: 1 }}><Txt w={500}>{x.subject}</Txt><Txt v="caption" c="muted">{join(t(`topic.${x.topic}`), formatMoment(x.updated_at, locale))}</Txt></View>
            <Txt v="caption" c={x.status === 'answered' ? 'gold' : 'muted'}>{t(`support.${x.status}`)}</Txt><Forward />
          </Item>
        ))}</View>
      ) : <Empty title={t('support.empty')} />}
      {list.hasNextPage ? <Btn title={t('common.load_more')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
      {asking ? <Ask onClose={() => setAsking(false)} /> : null}
      {shown ? <TicketSheet id={shown.id} title={shown.subject} onClose={() => setShown(null)} /> : null}
    </Screen>
  );
}

function Ask({ onClose }: { onClose: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const ask = useAskHelp();
  const [topic, setTopic] = useState<Topic>('problem');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  return (
    <Sheet title={t('support.new')} onClose={onClose}>
      <Choice label={t('support.topic')} value={topic} onChange={setTopic} options={TOPICS.map((value) => ({ value, label: t(`topic.${value}`) }))} />
      <Input label={t('support.subject')} maxLength={150} value={subject} onChangeText={setSubject} />
      <Input label={t('support.message')} hint={t('support.no_secrets')} multiline maxLength={4000} value={body} onChangeText={setBody} />
      <Btn variant="primary" title={t('support.send')} busy={ask.isPending} disabled={!subject.trim() || !body.trim()}
        onPress={() => ask.mutate({ topic, subject, body }, { onSuccess: () => { toast.ok(t('support.sent')); onClose(); }, onError: toast.error })} />
    </Sheet>
  );
}
