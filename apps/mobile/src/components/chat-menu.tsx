import { router } from 'expo-router';
import { useState } from 'react';
import { useExtractTasks, useRemove, useRenameConversation } from '@whsto/core/react';
import { timezone, useUi } from '@/lib/preferences';
import { Ellipsis, ListPlus, Pencil, Trash2 } from './icons';
import { Btn, Confirm, IconBtn, Input, Sheet, SheetActions, useToast } from './ui';

export function useExtraction() {
  const { t, locale } = useUi();
  const toast = useToast();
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
  const { t } = useUi();
  const toast = useToast();
  const rename = useRenameConversation();
  const remove = useRemove('conversations');
  const extraction = useExtraction();
  const [view, setView] = useState<'menu' | 'rename' | 'delete' | null>(null);
  const [name, setName] = useState(title);
  const close = () => setView(null);
  return (
    <>
      <IconBtn label={t('common.more')} icon={Ellipsis} onPress={() => { setName(title); setView('menu'); }} />
      {view === 'menu' ? (
        <Sheet title={title || t('chat.untitled')} onClose={close}>
          <Btn icon={Pencil} title={t('chat.rename')} onPress={() => setView('rename')} />
          <Btn icon={ListPlus} title={t('chat.extract')} busy={extraction.busyId !== null} onPress={() => { close(); extraction.run('conversations', id); }} />
          <Btn icon={Trash2} variant="danger" title={t('common.delete')} onPress={() => setView('delete')} />
        </Sheet>
      ) : null}
      {view === 'rename' ? (
        <Sheet title={t('chat.rename_title')} onClose={close}>
          <Input label={t('tasks.title')} autoFocus maxLength={160} value={name} onChangeText={setName} />
          <SheetActions onClose={close} busy={rename.isPending} disabled={!name.trim()} onSave={() => rename.mutate({ id, title: name.trim() }, { onSuccess: () => { onRenamed?.(name.trim()); close(); }, onError: toast.error })} />
        </Sheet>
      ) : null}
      {view === 'delete' ? <Confirm title={t('chat.delete_title')} body={t('chat.delete_body')} busy={remove.isPending} onClose={close}
        onConfirm={() => remove.mutate(id, { onError: toast.error, onSuccess: () => { close(); toast.ok(t('common.deleted')); onDeleted?.(); } })} /> : null}
    </>
  );
}
