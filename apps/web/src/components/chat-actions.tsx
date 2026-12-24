'use client';
import { MoreHorizontal, ListPlus, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useExtractTasks, useRemove, useRenameConversation } from '@whsto/core/react';
import { timezone, usePreferences } from '@/lib/preferences';
import { Button, Confirm, Dialog, Field, IconButton, useToast } from './ui';

export function useExtraction() {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const router = useRouter();
  const extract = useExtractTasks();
  const run = (from: 'conversations' | 'files', id: string) =>
    extract.mutate({ from, id, locale, timezone: timezone() }, {
      onError: toast.error,
      onSuccess: (list) => {
        toast.ok(list.length ? t('chat.extracted', { n: list.length }) : t('chat.extracted_none'));
        if (list.length) router.push('/actions');
      },
    });
  return { run, busyId: extract.isPending ? extract.variables.id : null };
}

export function ChatMenu({ id, title, onRenamed, onDeleted }: { id: string; title: string; onRenamed?: (title: string) => void; onDeleted?: () => void }) {
  const { t } = usePreferences();
  const toast = useToast();
  const rename = useRenameConversation();
  const remove = useRemove('conversations');
  const extraction = useExtraction();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  const [name, setName] = useState(title);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <div className="menu" ref={box}>
      {extraction.busyId ? <span className="icon-button"><span className="spinner" role="status" aria-label={t('common.loading')} /></span>
        : <IconButton label={t('common.more')} icon={MoreHorizontal} aria-expanded={open} onClick={() => setOpen(!open)} />}
      {open ? (
        <div>
          <button type="button" onClick={choose(() => { setName(title); setDialog('rename'); })}><Pencil size={17} aria-hidden="true" />{t('chat.rename')}</button>
          <button type="button" onClick={choose(() => extraction.run('conversations', id))}><ListPlus size={17} aria-hidden="true" />{t('chat.extract')}</button>
          <button type="button" className="danger" onClick={choose(() => setDialog('delete'))}><Trash2 size={17} aria-hidden="true" />{t('common.delete')}</button>
        </div>
      ) : null}
      {dialog === 'rename' ? (
        <Dialog title={t('chat.rename_title')} onClose={() => setDialog(null)}>
          <form className="form" onSubmit={(e) => {
            e.preventDefault();
            rename.mutate({ id, title: name.trim() }, { onSuccess: () => { onRenamed?.(name.trim()); setDialog(null); }, onError: toast.error });
          }}>
            <Field label={t('tasks.title')}><input className="input" dir={name ? 'auto' : undefined} required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <footer className="dialog-actions">
              <Button onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
              <Button variant="primary" type="submit" busy={rename.isPending}>{t('common.save')}</Button>
            </footer>
          </form>
        </Dialog>
      ) : null}
      {dialog === 'delete' ? (
        <Confirm title={t('chat.delete_title')} body={t('chat.delete_body')} busy={remove.isPending} onClose={() => setDialog(null)}
          onConfirm={() => remove.mutate(id, { onError: toast.error, onSuccess: () => { setDialog(null); toast.ok(t('common.deleted')); onDeleted?.(); } })} />
      ) : null}
    </div>
  );
}
