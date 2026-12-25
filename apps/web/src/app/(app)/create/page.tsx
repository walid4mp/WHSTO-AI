'use client';
import { Download, ImagePlus, Share2, Sparkles, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatMoment, IMAGE_STYLES, MAX_PROMPT, RATIOS, type Media } from '@whsto/core';
import { mediaLink, useApi, useDeleteMedia, useImageForm, useMedia, useUploadFile } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { useDrop } from '@/components/composer';
import { Button, Confirm, Dialog, Empty, ErrorState, Field, PageHeader, Segmented, Skeleton, useToast } from '@/components/ui';
import { prepareFile } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';

export default function CreatePage() {
  const { t } = usePreferences();
  const toast = useToast();
  const media = useMedia('image');
  const image = useImageForm();
  const { form, set, uses, tool } = image;
  const upload = useUploadFile();
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const shown = media.items.find((m) => m.id === open);
  const choose = async (file: File | undefined) => {
    if (!file?.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    try {
      const saved = await upload.mutateAsync(await prepareFile(file));
      set({ source: { from: 'file', id: saved.id, url } });
    } catch (e) {
      toast.error(e);
    }
  };
  const drop = useDrop((files) => void choose(files[0]));

  return (
    <div className="content content-wide">
      <PageHeader title={t('create.title')} body={t('create.body')} />
      {image.can && !image.can.image ? <p className="muted" role="status">{t('create.none')}</p> : null}
      {image.can ? (
        <div className="create">
          <form className="form" onSubmit={(e) => { e.preventDefault(); void image.start().catch(toast.error); }}>
            <Segmented label={t('create.tool')} value={tool} onChange={(x) => set({ tool: x })} options={image.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
            {uses.source ? (
              <div className={form.source ? 'create-source' : 'dropzone'} {...drop}>
                {form.source?.url ? <img src={form.source.url} alt={t('create.source')} /> : null}
                <Button icon={ImagePlus} busy={upload.isPending} onClick={() => picker.current?.click()}>{t(form.source ? 'create.change_source' : 'create.choose')}</Button>
                <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" data-testid="create-input" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
            ) : null}
            {uses.prompt ? (
              <Field label={t(tool === 'generate' ? 'create.prompt' : tool === 'edit' ? 'create.prompt_edit' : 'create.prompt_more')}>
                <textarea className="input" dir={form.prompt ? 'auto' : undefined} maxLength={MAX_PROMPT} placeholder={tool === 'generate' ? t('create.prompt_example') : undefined} value={form.prompt} onChange={(e) => set({ prompt: e.target.value })} />
              </Field>
            ) : null}
            {uses.style ? <Field label={t('create.style')}><select className="input" value={form.style} onChange={(e) => set({ style: e.target.value as typeof form.style })}>{IMAGE_STYLES.map((x) => <option key={x} value={x}>{t(`style.${x}`)}</option>)}</select></Field> : null}
            {uses.ratio ? <Segmented label={t('create.ratio')} value={form.ratio} onChange={(ratio) => set({ ratio })} options={RATIOS.map((x) => ({ value: x, label: `\u2066${x}\u2069` }))} /> : null}
            {tool === 'enlarge' ? <p className="muted">{t('create.enlarge_hint')}</p> : null}
            <Button type="submit" variant="primary" icon={Sparkles} disabled={!image.ready || upload.isPending} busy={image.busy}>{t('create.start')}</Button>
          </form>
          <section>
            <h2>{t('create.history')}</h2>
            {media.error && !media.items.length ? <ErrorState error={media.error} retry={() => void media.refetch()} /> : media.isPending ? <Skeleton rows={4} /> : media.items.length ? (
              <ul className="gallery">
                {media.items.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => setOpen(m.id)} aria-label={m.prompt || t(`create.${m.tool}` as 'create.edit')}>
                      {m.url ? <img className={m.mime === 'image/png' ? 'clear-back' : undefined} src={m.url} alt="" loading="lazy" />
                        : <span className="state">{m.status === 'running' ? <><ThinkingArc label={t('create.running')} /></> : t('create.failed')}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <Empty title={t('create.history_empty')} />}
            {media.items.some((m) => m.status === 'running') ? <p className="muted">{t('create.leave')}</p> : null}
            {media.hasNextPage ? <Button busy={media.isFetchingNextPage} onClick={() => void media.fetchNextPage()}>{t('common.load_more')}</Button> : null}
          </section>
        </div>
      ) : <Skeleton rows={6} />}
      {shown ? <Creation media={shown} onClose={() => setOpen(null)} onUse={image.tools.length ? () => {
        set({ source: { from: 'media', id: shown.id, url: shown.url }, ...(tool === 'generate' ? { tool: image.can?.image_edit ? 'edit' : 'enlarge', prompt: '' } : {}) });
        setOpen(null);
        scrollTo({ top: 0 });
      } : undefined} /> : null}
    </div>
  );
}

function Creation({ media: m, onClose, onUse }: { media: Media; onClose: () => void; onUse: (() => void) | undefined }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const api = useApi();
  const remove = useDeleteMedia();
  const [asking, setAsking] = useState(false);
  const save = async () => {
    try {
      const link = document.createElement('a');
      link.href = (await mediaLink(api, m.id, 'download')).url;
      link.click();
    } catch (e) {
      toast.error(e);
    }
  };
  const share = async () => {
    try {
      const { url } = await mediaLink(api, m.id, 'share');
      if (matchMedia('(pointer: coarse)').matches && navigator.share) await navigator.share({ url }).catch(() => undefined);
      else {
        await navigator.clipboard.writeText(url);
        toast.ok(t('create.shared'));
      }
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Dialog wide title={t(`create.${m.tool}` as 'create.edit')} onClose={onClose}>
      {m.url ? <div className="creation"><img className={m.mime === 'image/png' ? 'clear-back' : undefined} src={m.url} alt={m.prompt} /></div>
        : m.status === 'running' ? <p role="status">{t('create.running')}</p> : <ErrorState error={{ code: m.error_code }} />}
      {m.prompt ? <p dir="auto">{m.prompt}</p> : null}
      <p className="tag">{formatMoment(m.created_at, locale)}
        {m.width && m.height ? <><br />{t('create.size', { width: m.width, height: m.height })}</> : null}
        {m.model ? <><br />{t('create.made_with', { model: `\u2066${m.model}\u2069` })}</> : null}</p>
      {m.url ? <p className="field-hint">{t('create.share_hint')}</p> : null}
      <footer className="dialog-actions">
        <Button variant="plain" icon={Trash2} onClick={() => setAsking(true)}>{t('common.delete')}</Button>
        {m.url && onUse ? <Button onClick={onUse}>{t('create.use')}</Button> : null}
        {m.url ? <Button icon={Share2} onClick={() => void share()}>{t('create.share')}</Button> : null}
        {m.url ? <Button variant="primary" icon={Download} onClick={() => void save()}>{t('create.download')}</Button> : null}
      </footer>
      {asking ? <Confirm title={t('create.delete')} body={t('create.delete_body')} busy={remove.isPending} onClose={() => setAsking(false)}
        onConfirm={() => remove.mutate(m.id, { onSuccess: onClose, onError: toast.error })} /> : null}
    </Dialog>
  );
}
