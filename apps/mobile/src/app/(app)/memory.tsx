import { useState } from 'react';
import { View } from 'react-native';
import { formatMoment, type Memory as Note } from '@whsto/core';
import { useClearMemories, useMemories, useProfile, useRemove, useSaveMemory, useUpdateProfile } from '@whsto/core/react';
import { Pencil, Trash2 } from '@/components/icons';
import { Btn, Confirm, Empty, IconBtn, Input, Item, QueryView, Screen, Sheet, Surface, Toggle, Txt, useToast } from '@/components/ui';
import { useUi } from '@/lib/preferences';

function NoteForm({ note, onDone }: { note?: Note; onDone?: () => void }) {
  const { t } = useUi();
  const toast = useToast();
  const save = useSaveMemory();
  const [content, setContent] = useState(note?.content ?? '');
  return (
    <>
      <Input label={t(note ? 'field.content' : 'memory.add')} hint={t('memory.sensitive')} multiline maxLength={500} placeholder={t('memory.placeholder')} value={content} onChangeText={setContent} style={{ minHeight: 84 }} />
      <Btn variant="primary" title={t('common.save')} busy={save.isPending} disabled={!content.trim()} onPress={() => save.mutate(note ? { id: note.id, content } : { content }, { onSuccess: () => { toast.ok(t('common.saved')); setContent(''); onDone?.(); }, onError: toast.error })} />
    </>
  );
}
export default function Memory() {
  const { t, locale, join } = useUi();
  const toast = useToast();
  const { data: profile } = useProfile();
  const update = useUpdateProfile();
  const memories = useMemories();
  const remove = useRemove('memories');
  const clear = useClearMemories();
  const [editing, setEditing] = useState<Note | null>(null);
  const [clearing, setClearing] = useState(false);
  return (
    <Screen back title={t('memory.title')} body={t('memory.body')}>
      <Surface>
        <Toggle label={t('memory.enable')} value={update.isPending ? (update.variables.memory_enabled ?? true) : (profile?.memory_enabled ?? true)} disabled={!profile} onChange={(memory_enabled) => update.mutate({ memory_enabled }, { onError: toast.error })} />
        {profile && !profile.memory_enabled ? <Txt c="muted">{t('memory.off')}</Txt> : null}
        <NoteForm />
      </Surface>
      <QueryView query={memories}>
        {(list) => list.length ? (
          <>
            <View>{list.map((m, i) => (
              <Item key={m.id} last={i === list.length - 1}>
                <View style={{ flex: 1 }}><Txt>{m.content}</Txt><Txt v="caption" c="muted">{join(t(`memory.from_${m.source}`), formatMoment(m.updated_at, locale))}</Txt></View>
                <IconBtn label={t('common.edit')} icon={Pencil} onPress={() => setEditing(m)} />
                <IconBtn label={t('common.delete')} icon={Trash2} onPress={() => remove.mutate(m.id, { onSuccess: () => toast.ok(t('common.deleted')), onError: toast.error })} />
              </Item>
            ))}</View>
            <Btn variant="danger" icon={Trash2} title={t('memory.clear')} onPress={() => setClearing(true)} />
          </>
        ) : <Empty title={t('memory.empty_title')} body={t('memory.empty_body')} />}
      </QueryView>
      {editing ? <Sheet title={t('common.edit')} onClose={() => setEditing(null)}><NoteForm note={editing} onDone={() => setEditing(null)} /></Sheet> : null}
      {clearing ? <Confirm title={t('memory.clear_title')} body={t('memory.clear_body')} busy={clear.isPending} onClose={() => setClearing(false)} onConfirm={() => clear.mutate(undefined, { onSuccess: () => { setClearing(false); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </Screen>
  );
}
