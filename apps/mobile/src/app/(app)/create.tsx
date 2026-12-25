import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Share, View } from 'react-native';
import { formatMoment, IMAGE_STYLES, MAX_PROMPT, radius, RATIOS, type Media } from '@whsto/core';
import { mediaLink, useApi, useDeleteMedia, useImageForm, useMedia, useUploadFile } from '@whsto/core/react';
import { Download, Image as Photo, Share2, Sparkles, Trash2 } from '@/components/icons';
import { Tap } from '@/components/tap';
import { Btn, Choice, Confirm, Empty, ErrorState, Input, Row, Screen, Sheet, Skeleton, Txt, useToast } from '@/components/ui';
import { pickImages } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

export default function Create() {
  const { p, t } = useUi();
  const toast = useToast();
  const media = useMedia('image');
  const image = useImageForm();
  const { form, set, uses, tool } = image;
  const upload = useUploadFile();
  const [open, setOpen] = useState<string | null>(null);
  const shown = media.items.find((m) => m.id === open);
  const choose = async () => {
    try {
      const [picked] = await pickImages(1);
      if (!picked) return;
      const saved = await upload.mutateAsync(picked.upload);
      set({ source: { from: 'file', id: saved.id, url: picked.preview } });
    } catch (e) {
      toast.error(e);
    }
  };
  if (!image.can) return <Screen back title={t('create.title')}><Skeleton rows={6} /></Screen>;
  return (
    <Screen back title={t('create.title')} body={t('create.body')}>
      {!image.can.image ? <Txt c="muted">{t('create.none')}</Txt> : null}
      <Choice value={tool} onChange={(x) => set({ tool: x })} options={image.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.source ? (
        <Row style={{ gap: 14 }}>
          {form.source?.url ? <Image accessibilityLabel={t('create.source')} source={{ uri: form.source.url }} style={{ width: 84, height: 84, borderRadius: radius.md }} /> : null}
          <Btn icon={Photo} title={t(form.source ? 'create.change_source' : 'create.choose')} busy={upload.isPending} onPress={() => void choose()} />
        </Row>
      ) : null}
      {uses.prompt ? <Input multiline maxLength={MAX_PROMPT} label={t(tool === 'generate' ? 'create.prompt' : tool === 'edit' ? 'create.prompt_edit' : 'create.prompt_more')}
        placeholder={tool === 'generate' ? t('create.prompt_example') : ''} value={form.prompt} onChangeText={(prompt) => set({ prompt })} /> : null}
      {uses.style ? <Choice label={t('create.style')} value={form.style} onChange={(style) => set({ style })} options={IMAGE_STYLES.map((x) => ({ value: x, label: t(`style.${x}`) }))} /> : null}
      {uses.ratio ? <Choice label={t('create.ratio')} value={form.ratio} onChange={(ratio) => set({ ratio })} options={RATIOS.map((x) => ({ value: x, label: `\u2066${x}\u2069` }))} /> : null}
      {tool === 'enlarge' ? <Txt c="muted">{t('create.enlarge_hint')}</Txt> : null}
      <Btn variant="primary" icon={Sparkles} title={t('create.start')} disabled={!image.ready || upload.isPending} busy={image.busy} onPress={() => void image.start().catch(toast.error)} />
      <Txt v="lead" w={600} accessibilityRole="header">{t('create.history')}</Txt>
      {media.error && !media.items.length ? <ErrorState error={media.error} retry={() => void media.refetch()} /> : media.isPending ? <Skeleton rows={4} /> : media.items.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {media.items.map((m) => (
            <Tap key={m.id} accessibilityRole="button" accessibilityLabel={m.prompt || t(`create.${m.tool}` as 'create.edit')} onPress={() => setOpen(m.id)}
              style={{ width: '48%', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center' }}>
              {m.url ? <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} />
                : m.status === 'running' ? <View style={{ gap: 10, alignItems: 'center' }}><ActivityIndicator color={p.violet} /><Txt v="caption" c="muted">{t('create.running')}</Txt></View>
                  : <Txt v="caption" c="muted" style={{ padding: 12, textAlign: 'center' }}>{t('create.failed')}</Txt>}
            </Tap>
          ))}
        </View>
      ) : <Empty title={t('create.history_empty')} />}
      {media.items.some((m) => m.status === 'running') ? <Txt c="muted">{t('create.leave')}</Txt> : null}
      {media.hasNextPage ? <Btn title={t('common.load_more')} busy={media.isFetchingNextPage} onPress={() => void media.fetchNextPage()} /> : null}
      {shown ? <Creation media={shown} onClose={() => setOpen(null)} onUse={() => {
        set({ source: { from: 'media', id: shown.id, url: shown.url }, ...(tool === 'generate' ? { tool: image.can?.image_edit ? 'edit' : 'enlarge', prompt: '' } : {}) });
        setOpen(null);
      }} /> : null}
    </Screen>
  );
}

function Creation({ media: m, onClose, onUse }: { media: Media; onClose: () => void; onUse: () => void }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const api = useApi();
  const remove = useDeleteMedia();
  const [asking, setAsking] = useState(false);
  const act = async (purpose: 'download' | 'share') => {
    try {
      const { url } = await mediaLink(api, m.id, purpose);
      if (purpose === 'download') await Linking.openURL(url);
      else await Share.share({ message: url });
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Sheet title={t(`create.${m.tool}` as 'create.edit')} onClose={onClose}>
      {m.url ? <Image accessibilityLabel={m.prompt || t('create.source')} source={{ uri: m.url }} resizeMode="contain" style={{ width: '100%', aspectRatio: (m.width ?? 1) / (m.height ?? 1), maxHeight: 420, borderRadius: radius.md }} />
        : m.status === 'running' ? <Txt>{t('create.running')}</Txt> : <ErrorState error={{ code: m.error_code }} />}
      {m.prompt ? <Txt>{m.prompt}</Txt> : null}
      <View><Txt v="caption" c="muted">{formatMoment(m.created_at, locale)}</Txt>
        {m.width && m.height ? <Txt v="caption" c="muted">{t('create.size', { width: m.width, height: m.height })}</Txt> : null}
        {m.model ? <Txt v="caption" c="muted">{t('create.made_with', { model: `\u2066${m.model}\u2069` })}</Txt> : null}</View>
      {m.url ? <><Btn variant="primary" icon={Download} title={t('create.download')} onPress={() => void act('download')} />
        <Btn icon={Share2} title={t('create.share')} onPress={() => void act('share')} /><Txt v="caption" c="muted">{t('create.share_hint')}</Txt>
        <Btn title={t('create.use')} onPress={onUse} /></> : null}
      <Btn variant="plain" icon={Trash2} title={t('common.delete')} onPress={() => setAsking(true)} />
      {asking ? <Confirm title={t('create.delete')} body={t('create.delete_body')} busy={remove.isPending} onClose={() => setAsking(false)}
        onConfirm={() => remove.mutate(m.id, { onSuccess: onClose, onError: toast.error })} /> : null}
    </Sheet>
  );
}
