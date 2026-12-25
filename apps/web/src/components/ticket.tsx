'use client';
import { useState } from 'react';
import { formatMoment } from '@whsto/core';
import { useTicket } from '@whsto/core/react';
import { usePreferences } from '@/lib/preferences';
import { Button, Dialog, Field, QueryView, useToast } from './ui';

/** A request for help, read by the person who asked or by the people who answer. */
export function TicketDialog({ id, title, staff = false, onClose }: { id: string; title: string; staff?: boolean; onClose: () => void }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const { query, send } = useTicket(id, staff);
  const [text, setText] = useState('');
  const go = (close: boolean) => send.mutate({ body: text.trim() || null, close }, {
    onSuccess: () => { setText(''); toast.ok(t(close && !text.trim() ? 'support.closed' : 'support.sent')); if (close) onClose(); }, onError: toast.error,
  });
  return (
    <Dialog wide title={title} onClose={onClose}>
      <QueryView query={query}>
        {(ticket) => (
          <>
            <p className="muted">{t(`topic.${ticket.topic}`)}. {t(`support.${ticket.status}`)}</p>
            <ol className="ticket">
              {ticket.messages.map((m) => (
                <li key={m.id} data-staff={m.staff || undefined}>
                  <b>{t(m.staff ? 'support.team' : staff ? 'support.person' : 'support.you')}</b>
                  <p dir="auto">{m.body}</p>
                  <time className="tag" dateTime={m.created_at}>{formatMoment(m.created_at, locale)}</time>
                </li>
              ))}
            </ol>
            {ticket.status === 'closed' && !staff ? null : (
              <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) go(false); }} className="admin-form">
                <Field label={t(staff ? 'admin.answer' : 'support.reply')}><textarea className="input" rows={4} maxLength={4000} dir={text ? 'auto' : undefined} value={text} onChange={(e) => setText(e.target.value)} /></Field>
                <footer className="dialog-actions">
                  {ticket.status === 'closed' ? null : <Button busy={send.isPending} onClick={() => go(true)}>{t(staff ? (text.trim() ? 'admin.answer_close' : 'admin.close_request') : 'support.close')}</Button>}
                  <Button type="submit" variant="primary" busy={send.isPending} disabled={!text.trim()}>{t(staff ? 'admin.answer_send' : 'support.send')}</Button>
                </footer>
              </form>
            )}
          </>
        )}
      </QueryView>
    </Dialog>
  );
}
