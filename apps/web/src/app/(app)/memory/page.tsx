'use client';
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatMoment, type Memory } from '@whsto/core';
import { useClearMemories, useMemories, useProfile, useRemove, useSaveMemory, useUpdateProfile } from '@whsto/core/react';
import { Button, Confirm, Dialog, Empty, Field, IconButton, PageHeader, QueryView, Switch, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

function NoteForm({ memory, onDone }: { memory?: Memory; onDone?: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const save = useSaveMemory();
  const [content, setContent] = useState(memory?.content ?? '');
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      save.mutate(memory ? { id: memory.id, content } : { content }, {
        onSuccess: () => { toast.ok(t('common.saved')); setContent(''); onDone?.(); }, onError: toast.error,
      });
    }}>
      <Field label={t(memory ? 'field.content' : 'memory.add')} hint={t('memory.sensitive')}>
        <textarea className="input" dir={content ? 'auto' : undefined} required maxLength={500} style={{ minBlockSize: 80 }} placeholder={t('memory.placeholder')} value={content} onChange={(e) => setContent(e.target.value)} />
      </Field>
      <div className="dialog-actions"><Button variant="primary" type="submit" busy={save.isPending} disabled={!content.trim()}>{t('common.save')}</Button></div>
    </form>
  );
}
export default function MemoryPage() {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const memories = useMemories();
  const remove = useRemove('memories');
  const clear = useClearMemories();
  const [editing, setEditing] = useState<Memory | null>(null);
  const [clearing, setClearing] = useState(false);
  return (
    <div className="content">
      <PageHeader title={t('memory.title')} body={t('memory.body')} />
      <section className="surface form">
        <div>
          <Switch label={t('memory.enable')} checked={update.isPending ? (update.variables.memory_enabled ?? true) : (profile?.memory_enabled ?? true)} disabled={!profile}
            onChange={(memory_enabled) => update.mutate({ memory_enabled }, { onError: toast.error })} />
          {profile && !profile.memory_enabled ? <p className="muted">{t('memory.off')}</p> : null}
        </div>
        <NoteForm />
      </section>
      <QueryView query={memories}>
        {(list) => list.length ? (
          <>
            <ul className="list">
              {list.map((m) => (
                <li key={m.id}>
                  <div className="grow"><p dir="auto">{m.content}</p><span className="tag">{t(`memory.from_${m.source}`)}, {formatMoment(m.updated_at, locale)}</span></div>
                  <IconButton label={t('common.edit')} icon={Pencil} onClick={() => setEditing(m)} />
                  <IconButton label={t('common.delete')} icon={Trash2} onClick={() => remove.mutate(m.id, { onSuccess: () => toast.ok(t('common.deleted')), onError: toast.error })} />
                </li>
              ))}
            </ul>
            <div><Button variant="danger" icon={Trash2} onClick={() => setClearing(true)}>{t('memory.clear')}</Button></div>
          </>
        ) : <Empty title={t('memory.empty_title')} body={t('memory.empty_body')} />}
      </QueryView>
      {editing ? <Dialog title={t('common.edit')} onClose={() => setEditing(null)}><NoteForm memory={editing} onDone={() => setEditing(null)} /></Dialog> : null}
      {clearing ? <Confirm title={t('memory.clear_title')} body={t('memory.clear_body')} busy={clear.isPending} onClose={() => setClearing(false)}
        onConfirm={() => clear.mutate(undefined, { onSuccess: () => { setClearing(false); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </div>
  );
}
