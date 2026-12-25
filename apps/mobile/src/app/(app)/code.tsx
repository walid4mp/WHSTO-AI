import { router } from 'expo-router';
import { useState } from 'react';
import { CODE_TASKS, codeMessage, MAX_CODE, type CodeTask } from '@whsto/core';
import { AttachmentList, useAttachments } from '@/components/composer';
import { Paperclip } from '@/components/icons';
import { Btn, Choice, Input, Screen, Txt } from '@/components/ui';
import { setPendingChat } from '@/lib/pending-chat';
import { pickFiles } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

export default function Code() {
  const { t } = useUi();
  const files = useAttachments();
  const [task, setTask] = useState<CodeTask>('explain');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState('');
  const writing = task === 'generate';
  const ready = !files.uploading && (writing ? notes.trim().length > 0 : code.trim().length > 0 || files.ready.length > 0);
  const send = () => {
    setPendingChat({ content: codeMessage(t(`code.${task}_prompt`), code, notes), attachments: files.ready, mode: 'coding', send: true });
    router.push('/chat');
  };
  const notesField = <Input label={t(writing ? 'code.notes_generate' : task === 'debug' ? 'code.notes_debug' : 'code.notes')} multiline maxLength={3000} value={notes} onChangeText={setNotes} />;
  return (
    <Screen back title={t('code.title')} body={t('code.body')}>
      <Choice label={t('code.task')} value={task} onChange={setTask} options={CODE_TASKS.map((value) => ({ value, label: t(`code.${value}`) }))} />
      {writing ? notesField : null}
      <Input label={t('code.input')} multiline maxLength={MAX_CODE} autoCapitalize="none" autoCorrect={false} spellCheck={false} value={code} onChangeText={setCode} />
      {writing ? null : notesField}
      <AttachmentList files={files} />
      <Btn icon={Paperclip} title={t('chat.attach')} onPress={() => void files.add(pickFiles())} />
      <Btn variant="primary" title={t('code.send')} disabled={!ready} onPress={send} />
      <Txt c="muted">{t('code.not_run')}</Txt>
    </Screen>
  );
}
