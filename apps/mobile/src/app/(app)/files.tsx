import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { formatBytes, formatMoment, isTable, LOCALES, localeNames, type Attachment } from '@whsto/core';
import { useApi, useFiles, useRemove, useUploadFile } from '@whsto/core/react';
import { useExtraction } from '@/components/chat-menu';
import { Check, ExternalLink, Files as FilesIcon, FileText, ListPlus, Trash2, Upload } from '@/components/icons';
import { Btn, Confirm, Empty, ErrorState, Forward, Item, Row, Screen, Sheet, Skeleton, Txt, useToast } from '@/components/ui';
import { setPendingChat } from '@/lib/pending-chat';
import { pickFiles } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

export default function Files() {
  const { p, t, locale } = useUi();
  const api = useApi();
  const toast = useToast();
  const files = useFiles();
  const upload = useUploadFile();
  const remove = useRemove('files');
  const extraction = useExtraction();
  const [uploading, setUploading] = useState<string | null>(null);
  const [selected, setSelected] = useState<Attachment | null>(null);
  /** The files ticked for a comparison, or null when nobody is choosing. */
  const [compared, setCompared] = useState<Attachment[] | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const add = async () => {
    try {
      for (const file of await pickFiles()) {
        setUploading(file.name);
        await upload.mutateAsync(file.upload).catch(toast.error);
      }
    } catch (e) {
      toast.error(e);
    }
    setUploading(null);
  };
  const ask = (chosen: Attachment | Attachment[], content: string) => () => {
    setSelected(null);
    setPendingChat({ content, attachments: [chosen].flat(), send: content !== '' });
    router.push('/chat');
  };
  const open = async (file: Attachment) => {
    try {
      await Linking.openURL((await api.get<{ url: string }>(`/v1/files/${file.id}/url`)).url);
    } catch (e) {
      toast.error(e);
    }
  };
  const canUse = (f: Attachment) => f.kind === 'image' || f.status === 'ready' || f.mime === 'application/pdf';
  const usable = selected && canUse(selected);
  const tick = (f: Attachment) => {
    if (!compared || !canUse(f)) return;
    if (compared.some((x) => x.id === f.id)) setCompared(compared.filter((x) => x.id !== f.id));
    else if (compared.length < 5) setCompared([...compared, f]);
  };
  return (
    <Screen back title={t('files.title')} body={t('files.body')}>
      <Btn variant="primary" icon={Upload} title={uploading ? t('files.uploading', { name: uploading }) : t('files.upload')} busy={uploading !== null} onPress={() => void add()} />
      {compared ? (
        <View style={{ gap: 10 }}>
          <Txt c="muted">{t('files.compare_pick')}</Txt>
          <Row>
            <Btn variant="primary" title={t('files.compare_go', { n: compared.length })} disabled={compared.length < 2} onPress={ask(compared, t('files.compare_prompt'))} />
            <Btn title={t('common.cancel')} onPress={() => setCompared(null)} />
          </Row>
        </View>
      ) : files.items.length > 1 ? <Btn icon={FilesIcon} title={t('files.compare')} onPress={() => setCompared([])} /> : null}
      {files.isPending ? <Skeleton /> : files.error && !files.items.length ? <ErrorState error={files.error} retry={() => void files.refetch()} />
        : !files.items.length ? <Empty title={t('files.empty_title')} body={t('files.empty_body')} /> : (
          <View>{files.items.map((f, i) => (
            <Item key={f.id} last={i === files.items.length - 1} onPress={() => (compared ? tick(f) : setSelected(f))} label={f.name}>
              {compared?.some((x) => x.id === f.id) ? <Check size={22} color={p.violet} /> : <FileText size={22} color={p.muted} />}
              <View style={{ flex: 1 }}>
                <Txt w={500} numberOfLines={1}>{f.name}</Txt>
                <Row style={{ columnGap: 14, rowGap: 0 }}>
                  <Txt v="caption" c="muted">{formatBytes(f.size_bytes, locale)}</Txt><Txt v="caption" c="muted">{formatMoment(f.created_at, locale)}</Txt>
                  {f.kind === 'document' && f.status !== 'ready' ? <Txt v="caption" c="danger">{t(`files.${f.status}`)}</Txt> : null}{f.truncated ? <Txt v="caption" c="muted">{t('files.truncated')}</Txt> : null}
                </Row>
              </View><Forward />
            </Item>
          ))}</View>
        )}
      {files.hasNextPage ? <Btn title={t('common.load_more')} busy={files.isFetchingNextPage} onPress={() => void files.fetchNextPage()} /> : null}
      {selected ? (
        <Sheet title={selected.name} onClose={() => setSelected(null)}>
          {usable ? (
            <>
              <Btn variant="primary" title={t('files.ask')} onPress={ask(selected, '')} />
              <Btn title={t('files.summary')} onPress={ask(selected, t('files.summary_prompt'))} />
              <Btn title={t('files.info')} onPress={ask(selected, t('files.info_prompt'))} />
              <Btn title={t('files.report')} onPress={ask(selected, t('files.report_prompt'))} />
              {isTable(selected) ? <Btn title={t('files.table')} onPress={ask(selected, t('files.table_prompt'))} /> : null}
              {selected.kind === 'document' ? LOCALES.map((l) => <Btn key={l} title={t('files.translate', { language: localeNames[l] })} onPress={ask(selected, t('files.translate_prompt', { language: localeNames[l] }))} />) : null}
            </>
          ) : null}
          {selected.kind === 'document' && selected.status === 'ready' ? <Btn icon={ListPlus} title={t('chat.extract')} busy={extraction.busyId === selected.id} onPress={() => { extraction.run('files', selected.id); setSelected(null); }} /> : null}
          <Btn icon={ExternalLink} title={t('common.open')} onPress={() => void open(selected)} />
          <Btn variant="danger" icon={Trash2} title={t('common.delete')} onPress={() => { setDeleting(selected); setSelected(null); }} />
        </Sheet>
      ) : null}
      {deleting ? <Confirm title={t('files.delete_title')} body={t('files.delete_body')} busy={remove.isPending} onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => { setDeleting(null); toast.ok(t('common.deleted')); }, onError: toast.error })} /> : null}
    </Screen>
  );
}
