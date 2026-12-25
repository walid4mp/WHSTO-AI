import { useState } from 'react';
import { View } from 'react-native';
import { formatMoment, radius } from '@whsto/core';
import { useTicket } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { Btn, Input, QueryView, Sheet, Txt, useToast } from './ui';

/** A request for help, read by the person who asked or by the people who answer. */
export function TicketSheet({ id, title, staff = false, onClose }: { id: string; title: string; staff?: boolean; onClose: () => void }) {
  const { p, t, locale } = useUi();
  const toast = useToast();
  const { query, send } = useTicket(id, staff);
  const [text, setText] = useState('');
  const go = (close: boolean) => send.mutate({ body: text.trim() || null, close }, {
    onSuccess: () => { setText(''); toast.ok(t(close && !text.trim() ? 'support.closed' : 'support.sent')); if (close) onClose(); }, onError: toast.error,
  });
  return (
    <Sheet title={title} onClose={onClose}>
      <QueryView query={query}>
        {(ticket) => (
          <>
            <Txt c="muted">{`${t(`topic.${ticket.topic}`)}. ${t(`support.${ticket.status}`)}`}</Txt>
            {ticket.messages.map((m) => (
              <View key={m.id} style={{ gap: 4, padding: 12, borderRadius: radius.md, backgroundColor: p.raised, borderStartWidth: m.staff ? 3 : 0, borderColor: p.violet }}>
                <Txt w={600}>{t(m.staff ? 'support.team' : staff ? 'support.person' : 'support.you')}</Txt>
                <Txt selectable>{m.body}</Txt><Txt v="caption" c="muted">{formatMoment(m.created_at, locale)}</Txt>
              </View>
            ))}
            {ticket.status === 'closed' && !staff ? null : (
              <>
                <Input label={t(staff ? 'admin.answer' : 'support.reply')} multiline maxLength={4000} value={text} onChangeText={setText} />
                <Btn variant="primary" title={t(staff ? 'admin.answer_send' : 'support.send')} busy={send.isPending} disabled={!text.trim()} onPress={() => go(false)} />
                {ticket.status === 'closed' ? null : <Btn title={t(staff ? (text.trim() ? 'admin.answer_close' : 'admin.close_request') : 'support.close')} busy={send.isPending} onPress={() => go(true)} />}
              </>
            )}
          </>
        )}
      </QueryView>
    </Sheet>
  );
}
