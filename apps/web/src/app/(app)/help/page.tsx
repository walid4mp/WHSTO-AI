'use client';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { formatMoment, TOPICS, type Topic } from '@whsto/core';
import { useAppInfo, useAskHelp, useTickets } from '@whsto/core/react';
import { TicketDialog } from '@/components/ticket';
import { Button, Dialog, Empty, ErrorState, Field, PageHeader, Skeleton, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function HelpPage() {
  const { t, locale } = usePreferences();
  const list = useTickets();
  const open = useAppInfo().data?.support_open !== false;
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState<{ id: string; subject: string } | null>(null);
  return (
    <div className="content">
      <PageHeader title={t('support.title')} body={t(open ? 'support.body' : 'error.support_closed')}>{open ? <Button variant="primary" icon={Plus} onClick={() => setAsking(true)}>{t('support.new')}</Button> : null}</PageHeader>
      {list.error && !list.items.length ? <ErrorState error={list.error} retry={() => void list.refetch()} /> : list.isPending ? <Skeleton /> : list.items.length ? (
        <ul className="list">
          {list.items.map((x) => (
            <li key={x.id}>
              <button type="button" className="row-button grow" onClick={() => setShown(x)}><span className="grow"><b dir="auto">{x.subject}</b><small className="muted">{t(`topic.${x.topic}`)}</small></span>
                <span className={x.status === 'answered' ? 'tag tag-now' : 'tag'}>{t(`support.${x.status}`)}</span><time className="tag hide-small" dateTime={x.updated_at}>{formatMoment(x.updated_at, locale)}</time></button>
            </li>
          ))}
        </ul>
      ) : <Empty title={t('support.empty')} />}
      {list.hasNextPage ? <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('common.load_more')}</Button> : null}
      {asking ? <Ask onClose={() => setAsking(false)} /> : null}
      {shown ? <TicketDialog id={shown.id} title={shown.subject} onClose={() => setShown(null)} /> : null}
    </div>
  );
}

function Ask({ onClose }: { onClose: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const ask = useAskHelp();
  const [form, setForm] = useState({ topic: 'problem' as Topic, subject: '', body: '' });
  const set = (part: Partial<typeof form>) => setForm((f) => ({ ...f, ...part }));
  return (
    <Dialog title={t('support.new')} onClose={onClose}>
      <form className="admin-form" onSubmit={(e) => { e.preventDefault(); ask.mutate(form, { onSuccess: () => { toast.ok(t('support.sent')); onClose(); }, onError: toast.error }); }}>
        <Field label={t('support.topic')}><select className="input" value={form.topic} onChange={(e) => set({ topic: e.target.value as Topic })}>{TOPICS.map((x) => <option key={x} value={x}>{t(`topic.${x}`)}</option>)}</select></Field>
        <Field label={t('support.subject')}><input className="input" required maxLength={150} dir={form.subject ? 'auto' : undefined} value={form.subject} onChange={(e) => set({ subject: e.target.value })} /></Field>
        <Field label={t('support.message')} hint={t('support.no_secrets')}><textarea className="input" required rows={6} maxLength={4000} dir={form.body ? 'auto' : undefined} value={form.body} onChange={(e) => set({ body: e.target.value })} /></Field>
        <footer className="dialog-actions"><Button onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" variant="primary" busy={ask.isPending} disabled={!form.subject.trim() || !form.body.trim()}>{t('support.send')}</Button></footer>
      </form>
    </Dialog>
  );
}
