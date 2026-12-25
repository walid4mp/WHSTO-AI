'use client';
import { ImagePlus, Sparkles } from 'lucide-react';
import { useRef } from 'react';
import { IMAGE_STYLES, MAX_PROMPT, RATIOS } from '@whsto/core';
import { useUploadFile, type useImageForm } from '@whsto/core/react';
import { useDrop } from '@/components/composer';
import { Button, Field, Segmented, useToast } from '@/components/ui';
import { prepareFile } from '@/lib/browser';
import { CostNote } from '@/components/cost';
import { usePreferences } from '@/lib/preferences';

export function ImageForm({ image }: { image: ReturnType<typeof useImageForm> }) {
  const { t } = usePreferences();
  const toast = useToast();
  const { form, set, uses, tool } = image;
  const upload = useUploadFile();
  const picker = useRef<HTMLInputElement>(null);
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
    <form className="form" onSubmit={(e) => { e.preventDefault(); void image.start().catch(toast.error); }}>
      {image.can && !image.can.image ? <p className="muted" role="status">{t('create.none')}</p> : null}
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
      <CostNote cost={image.cost} />
      <Button type="submit" variant="primary" icon={Sparkles} disabled={!image.ready || upload.isPending} busy={image.busy}>{t('create.start')}</Button>
    </form>
  );
}
