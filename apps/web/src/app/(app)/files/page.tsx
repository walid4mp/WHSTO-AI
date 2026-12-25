'use client';
import { ExternalLink, FileText, Files, ListPlus, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { FILE_ACCEPT, formatBytes, LOCALES, localeNames, formatMoment, isTable, type Attachment } from '@whsto/core';
import { useApi, useFiles, useRemove, useUploadFile } from '@whsto/core/react';
import { useExtraction } from '@/components/chat-actions';
import { useDrop } from '@/components/composer';
import { Button, Confirm, Dialog, Empty, ErrorState, IconButton, PageHeader, Skeleton, useToast } from '@/components/ui';
import { prepareFile, setPendingChat } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';

export default function FilesPage() {
  const { t, locale } = usePreferences();
  const router = useRouter();
  const api = useApi();
  const toast = useToast();
  const files = useFiles();
  const upload = useUploadFile();
  const remove = useRemove('files');
  const extraction = useExtraction();
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [selected, setSelected] = useState<Attachment | null>(null);
  /** The files ticked for a comparison, or null when nobody is choosing. */
  const [compared, setCompared] = useState<Attachment[] | null>(null);

  const add = async (list: Iterable<File>) => {
    for (const file of list) {
      setUploading(file.name);
      try {
        await upload.mutateAsync(await prepareFile(file));
      } catch (e) {
        toast.error(e);
      }
    }
    setUploading(null);
  };
  const drop = useDrop((list) => void add([...list]));
  const ask = (chosen: Attachment | Attachment[], content: string) => {
    setPendingChat({ content, attachments: [chosen].flat(), send: content !== '' });
    router.push('/chat');
  };
  const open = async (file: Attachment) => {
    // Opened before the request, so the browser treats it as the user's click.
    const tab = window.open('about:blank', '_blank');
    try {
      const { url } = await api.get<{ url: string }>(`/v1/files/${file.id}/url`);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else location.assign(url);
    } catch (e) {
      tab?.close();
      toast.error(e);
    }
  };

  return (
    <div className="content" {...drop}>
      <PageHeader title={t('files.title')} body={t('files.body')}>
        {files.items.length > 1 ? <Button icon={Files} aria-pressed={compared !== null} onClick={() => setCompared(compared ? null : [])}>{t('files.compare')}</Button> : null}
        <Button variant="primary" icon={Upload} busy={uploading !== null} onClick={() => picker.current?.click()}>{t('files.upload')}</Button>
        <input ref={picker} type="file" hidden multiple accept={FILE_ACCEPT} data-testid="files-input"
          onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; void add(list); }} />
      </PageHeader>
      {uploading ? <p role="status" className="muted">{t('files.uploading', { name: uploading })}</p> : null}
      {compared ? (
        <div className="row" role="group" aria-label={t('files.compare')}>
          <span className="muted grow">{t('files.compare_pick')}</span>
          <Button variant="primary" disabled={compared.length < 2} onClick={() => ask(compared, t('files.compare_prompt'))}>{t('files.compare_go', { n: compared.length })}</Button>
          <Button onClick={() => setCompared(null)}>{t('common.cancel')}</Button>
        </div>
      ) : null}
      {files.isPending ? <Skeleton /> : files.error ? <ErrorState error={files.error} retry={() => void files.refetch()} />
        : !files.items.length ? <Empty title={t('files.empty_title')} body={t('files.empty_body')} /> : (
          <ul className="list">
            {files.items.map((f) => {
              const usable = f.kind === 'image' || f.status === 'ready' || f.mime === 'application/pdf';
              return (
                <li key={f.id}>
                  {compared ? (
                    <input type="checkbox" aria-label={f.name} checked={compared.some((x) => x.id === f.id)} disabled={!usable || (compared.length >= 5 && !compared.some((x) => x.id === f.id))}
                      onChange={(e) => setCompared(e.target.checked ? [...compared, f] : compared.filter((x) => x.id !== f.id))} />
                  ) : <FileText size={22} className="muted" aria-hidden="true" />}
                  <button type="button" className="item-button" onClick={() => setSelected(f)} disabled={!usable}>
                    <b className="truncate" dir="auto">{f.name}</b>
                    <span className="row" style={{ gap: 14 }}>
                      <span className="tag">{formatBytes(f.size_bytes, locale)}</span>
                      <span className="tag">{formatMoment(f.created_at, locale)}</span>
                      {f.kind === 'document' && f.status !== 'ready' ? <span className="tag tag-high">{t(`files.${f.status}`)}</span> : null}
                      {f.truncated ? <span className="tag">{t('files.truncated')}</span> : null}
                    </span>
                  </button>
                  <IconButton label={t('common.open')} icon={ExternalLink} onClick={() => void open(f)} />
                  <IconButton label={t('common.delete')} icon={Trash2} onClick={() => setDeleting(f.id)} />
                </li>
              );
            })}
          </ul>
        )}
      {files.hasNextPage ? <Button busy={files.isFetchingNextPage} onClick={() => void files.fetchNextPage()}>{t('common.load_more')}</Button> : null}
      {selected ? (
        <Dialog title={selected.name} onClose={() => setSelected(null)}>
          <div className="row">
            <Button variant="primary" onClick={() => ask(selected, '')}>{t('files.ask')}</Button>
            <Button onClick={() => ask(selected, t('files.summary_prompt'))}>{t('files.summary')}</Button>
            <Button onClick={() => ask(selected, t('files.info_prompt'))}>{t('files.info')}</Button>
            <Button onClick={() => ask(selected, t('files.report_prompt'))}>{t('files.report')}</Button>
            {isTable(selected) ? <Button onClick={() => ask(selected, t('files.table_prompt'))}>{t('files.table')}</Button> : null}
            {selected.kind === 'document' ? LOCALES.map((l) => <Button key={l} onClick={() => ask(selected, t('files.translate_prompt', { language: localeNames[l] }))}>{t('files.translate', { language: localeNames[l] })}</Button>) : null}
            {selected.status === 'ready' && selected.kind === 'document'
              ? <Button icon={ListPlus} busy={extraction.busyId === selected.id} onClick={() => extraction.run('files', selected.id)}>{t('chat.extract')}</Button> : null}
          </div>
        </Dialog>
      ) : null}
      {deleting ? <Confirm title={t('files.delete_title')} body={t('files.delete_body')} busy={remove.isPending} onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting, { onSuccess: () => { setDeleting(null); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </div>
  );
}
