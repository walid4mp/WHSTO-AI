'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CODE_TASKS, codeMessage, MAX_CODE, type CodeTask } from '@whsto/core';
import { AttachButton, AttachmentList, useAttachments, useDrop } from '@/components/composer';
import { Button, Field, PageHeader, Segmented } from '@/components/ui';
import { setPendingChat } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';

export default function CodePage() {
  const { t } = usePreferences();
  const router = useRouter();
  const files = useAttachments();
  const drop = useDrop((list) => void files.add(list));
  const [task, setTask] = useState<CodeTask>('explain');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState('');
  const writing = task === 'generate';
  const ready = !files.uploading && (writing ? notes.trim().length > 0 : code.trim().length > 0 || files.ready.length > 0);
  const send = () => {
    setPendingChat({ content: codeMessage(t(`code.${task}_prompt`), code, notes), attachments: files.ready, mode: 'coding', send: true });
    router.push('/chat');
  };
  const notesField = (
    <Field label={t(writing ? 'code.notes_generate' : task === 'debug' ? 'code.notes_debug' : 'code.notes')}>
      <textarea className="input" dir="auto" rows={writing ? 6 : 3} maxLength={3000} required={writing} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </Field>
  );
  return (
    <div className="content" {...drop}>
      <PageHeader title={t('code.title')} body={t('code.body')} />
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (ready) send(); }}>
        <Segmented label={t('code.task')} value={task} onChange={setTask} options={CODE_TASKS.map((value) => ({ value, label: t(`code.${value}`) }))} />
        {writing ? notesField : null}
        <Field label={t('code.input')}>
          <textarea className="input source-input" dir="ltr" rows={writing ? 5 : 12} spellCheck={false} autoCapitalize="off" autoComplete="off" maxLength={MAX_CODE} value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        {writing ? null : notesField}
        <AttachmentList files={files} />
        <div className="row">
          <Button variant="primary" type="submit" disabled={!ready}>{t('code.send')}</Button>
          <AttachButton files={files} />
        </div>
        <p className="muted">{t('code.not_run')}</p>
      </form>
    </div>
  );
}
