'use client';
import { ArrowUp, FileText, Globe, Mic, Paperclip, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { FILE_ACCEPT, type Attachment } from '@whsto/core';
import { useApi, useCapabilities, useUploadFile, type SendInput } from '@whsto/core/react';
import { transcribe, useRecorder } from '@/lib/audio';
import { prepareFile } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';
import { ModePicker } from './mode-picker';
import { ReactionPicker } from './reactions';
import { Button, IconButton, useToast } from './ui';

const MAX_ATTACHMENTS = 8;
interface Item { key: string; name: string; preview: string | null; attachment: Attachment | null }

/** Uploads files and tracks them until they are sent. Used by the composer and the Vision page. */
export function useAttachments(initial: Attachment[] = []) {
  const toast = useToast();
  const upload = useUploadFile();
  const [items, setItems] = useState<Item[]>(() => initial.map((a) => ({ key: a.id, name: a.name, preview: a.url ?? null, attachment: a })));
  const count = useRef(items.length);
  const add = async (files: Iterable<File>) => {
    await Promise.all([...files].slice(0, MAX_ATTACHMENTS - count.current).map(async (file) => {
      count.current++;
      const key = crypto.randomUUID();
      setItems((list) => [...list, { key, name: file.name, preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null, attachment: null }]);
      try {
        const attachment = await upload.mutateAsync(await prepareFile(file));
        setItems((list) => list.map((x) => (x.key === key ? { ...x, attachment: { ...attachment, url: x.preview } } : x)));
      } catch (e) {
        toast.error(e);
        remove(key);
      }
    }));
  };
  const remove = (key: string) => {
    count.current--;
    setItems((list) => list.filter((x) => x.key !== key));
  };
  const clear = () => {
    count.current = 0;
    setItems([]);
  };
  const uploading = items.some((x) => !x.attachment);
  const ready = items.flatMap((x) => (x.attachment ? [x.attachment] : []));
  return { items, add, remove, clear, uploading, ready };
}

type Attachments = ReturnType<typeof useAttachments>;
export function AttachmentList({ files }: { files: Attachments }) {
  const { t } = usePreferences();
  if (!files.items.length) return null;
  return (
    <ul className="attachments">
      {files.items.map((x) => (
        <li key={x.key} className="attachment">
          {!x.attachment ? <span className="spinner" role="status" aria-label={t('files.uploading', { name: x.name })} /> : x.preview ? <img src={x.preview} alt="" /> : <FileText size={18} aria-hidden="true" />}
          <bdi className="truncate">{x.name}</bdi>
          <IconButton label={t('chat.remove_file', { name: x.name })} icon={X} size={16} onClick={() => files.remove(x.key)} />
        </li>
      ))}
    </ul>
  );
}
/** A button that adds files, for pages without the chat's composer. */
export function AttachButton({ files, accept = FILE_ACCEPT }: { files: Attachments; accept?: string }) {
  const { t } = usePreferences();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={picker} type="file" hidden multiple accept={accept} data-testid="attach-input" onChange={(e) => { if (e.target.files) void files.add([...e.target.files]); e.target.value = ''; }} />
      <Button icon={Paperclip} onClick={() => picker.current?.click()}>{t('chat.attach')}</Button>
    </>
  );
}

export function useDrop(onFiles: (files: FileList) => void) {
  const [over, setOver] = useState(false);
  return {
    'data-drag': over || undefined,
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
    },
  };
}

export function Composer({ onSend, busy = false, onStop, large, placeholder, initialText = '', initialAttachments, initialSearch = false, attachRef }: {
  onSend: (input: SendInput) => void;
  busy?: boolean;
  onStop?: () => void;
  large?: boolean;
  placeholder: string;
  initialText?: string;
  initialAttachments?: Attachment[];
  initialSearch?: boolean;
  /** Lets a shortcut elsewhere on the page open the file picker with its own filter and prompt. */
  attachRef?: { current: ((accept: string, prompt?: string) => void) | null };
}) {
  const { t, mode } = usePreferences();
  const toast = useToast();
  const api = useApi();
  const { data: can } = useCapabilities();
  const files = useAttachments(initialAttachments);
  const [text, setText] = useState(initialText);
  const [search, setSearch] = useState(initialSearch);
  const [transcribing, setTranscribing] = useState(false);
  const recorder = useRecorder();
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const drop = useDrop((list) => void files.add(list));
  const ready = !busy && !files.uploading && (text.trim().length > 0 || files.ready.length > 0);

  useEffect(() => {
    // Opening the keyboard uninvited is unwelcome on touch screens.
    if (matchMedia('(pointer: fine)').matches) input.current?.focus();
  }, []);
  useEffect(() => {
    if (!attachRef) return;
    attachRef.current = (accept, prompt) => {
      if (prompt) setText((current) => current || prompt);
      if (!picker.current) return;
      picker.current.accept = accept;
      picker.current.click();
    };
    return () => { attachRef.current = null; };
  }, [attachRef]);

  const submit = () => {
    if (!ready) return;
    onSend({ content: text.trim(), attachments: files.ready, search, mode });
    setText('');
    files.clear();
  };
  const dictate = async () => {
    if (recorder.recording) return recorder.finish();
    try {
      const recording = await recorder.record({ untilSilence: false });
      if (!recording) return;
      setTranscribing(true);
      const spoken = await transcribe(api, recording.blob);
      setText((current) => (current ? `${current} ${spoken}` : spoken));
      input.current?.focus();
    } catch (e) {
      if (e instanceof DOMException) toast.notice(t('voice.denied'));
      else toast.error(e);
    } finally {
      setTranscribing(false);
    }
  };
  const paste = (e: ClipboardEvent) => {
    if (!e.clipboardData.files.length) return;
    e.preventDefault();
    void files.add(e.clipboardData.files);
  };

  return (
    <form className={large ? 'composer composer-large' : 'composer'} {...drop} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <AttachmentList files={files} />
      <textarea
        ref={input} rows={1} dir={text ? 'auto' : undefined} value={text} placeholder={placeholder} aria-label={placeholder} maxLength={32_000}
        onChange={(e) => setText(e.target.value)} onPaste={paste}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="composer-tools">
        <input ref={picker} type="file" hidden multiple accept={FILE_ACCEPT} data-testid="composer-file"
          onChange={(e) => { if (e.target.files) void files.add([...e.target.files]); e.target.value = ''; }} />
        <IconButton label={t('chat.attach')} icon={Paperclip} onClick={() => { if (picker.current) { picker.current.accept = FILE_ACCEPT; picker.current.click(); } }} />
        <ReactionPicker disabled={busy} onPick={(emoji) => onSend({ content: emoji })} />
        <ModePicker />
        {can?.search ? (
          <button type="button" className="composer-toggle" aria-pressed={search} aria-label={t('chat.web')} onClick={() => setSearch(!search)}>
            <Globe size={18} aria-hidden="true" /><span>{t('chat.web')}</span>
          </button>
        ) : null}
        <span className="spacer" />
        {can?.stt && 'MediaRecorder' in window ? (
          transcribing ? <span className="icon-button"><span className="spinner" role="status" aria-label={t('voice.processing')} /></span> : (
            <IconButton className={recorder.recording ? 'recording' : ''} label={t(recorder.recording ? 'chat.dictate_stop' : 'chat.dictate')} icon={recorder.recording ? Square : Mic} onClick={() => void dictate()} />
          )
        ) : null}
        {busy && onStop
          ? <IconButton className="solid" label={t('common.stop')} icon={Square} onClick={onStop} />
          : <IconButton className="solid" type="submit" label={t('common.send')} icon={ArrowUp} disabled={!ready} />}
      </div>
    </form>
  );
}
