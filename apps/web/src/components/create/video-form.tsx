'use client';
import { ArrowUp, ImagePlus, Sparkles, X } from 'lucide-react';
import { useRef } from 'react';
import { CHARACTER_MOVES, MAX_CAPTION, MAX_PROMPT, REACTIONS, reactionEmoji, soundName, VIDEO_RATIOS } from '@whsto/core';
import { useSounds, useUploadFile, type useVideoForm } from '@whsto/core/react';
import { useDrop } from '@/components/composer';
import { Button, Field, IconButton, Segmented, useToast } from '@/components/ui';
import { prepareFile } from '@/lib/browser';
import { CostNote } from '@/components/cost';
import { usePreferences } from '@/lib/preferences';

export function VideoForm({ video }: { video: ReturnType<typeof useVideoForm> }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const { form, set, uses, tool } = video;
  const upload = useUploadFile();
  const sounds = useSounds();
  const picker = useRef<HTMLInputElement>(null);
  const choose = async (files: FileList | File[]) => {
    try {
      for (const file of [...files].filter((f) => f.type.startsWith('image/')).slice(0, uses.limit === 1 ? 1 : uses.limit - form.clips.length)) {
        const saved = await upload.mutateAsync(await prepareFile(file));
        video.add({ from: 'file', id: saved.id, url: URL.createObjectURL(file) });
      }
    } catch (e) {
      toast.error(e);
    }
  };
  const drop = useDrop((files) => void choose(files));
  if (!video.tools.length) return <p className="muted" role="status">{t('create.no_video')}</p>;
  const prompt = tool === 'advert' ? 'create.advert_about' : tool === 'character' ? 'create.caption' : tool === 'film' ? 'create.film_about' : 'create.film_more';
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void video.start().catch(toast.error); }}>
      <Segmented label={t('create.tool')} value={tool} onChange={(x) => set({ tool: x, prompt: '' })} options={video.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.move ? <Field label={t('create.move')}><select className="input" value={form.move} onChange={(e) => set({ move: e.target.value as typeof form.move })}>{CHARACTER_MOVES.map((x) => <option key={x} value={x}>{`${reactionEmoji(x)} ${REACTIONS[x].name[locale]}`}</option>)}</select></Field> : null}
      {uses.clips ? (
        <>
          {form.clips.length ? (
            <ol className="clips" aria-label={t('create.clips')}>
              {form.clips.map((c, i) => (
                <li key={`${c.id}-${i}`}>
                  {c.url ? <img src={c.url} alt="" /> : <span className="blank" />}
                  {uses.captions ? <input className="input" dir={c.text ? 'auto' : undefined} maxLength={MAX_CAPTION} aria-label={t('create.clip_text', { number: i + 1 })} placeholder={t('create.clip_text', { number: i + 1 })} value={c.text} onChange={(e) => video.describe(i, e.target.value)} /> : <span />}
                  {i > 0 ? <IconButton icon={ArrowUp} label={t('create.clip_earlier', { number: i + 1 })} onClick={() => video.earlier(i)} /> : <span />}
                  <IconButton icon={X} label={t('create.clip_remove', { number: i + 1 })} onClick={() => video.remove(i)} />
                </li>
              ))}
            </ol>
          ) : null}
          <div className={form.clips.length ? 'create-source' : 'dropzone'} {...drop}>
            {uses.limit === 1 || form.clips.length < uses.limit ? <Button icon={ImagePlus} busy={upload.isPending} onClick={() => picker.current?.click()}>{t(uses.limit === 1 ? (form.clips.length ? 'create.change_source' : 'create.choose') : 'create.add_pictures')}</Button> : null}
            <input ref={picker} type="file" hidden multiple={uses.limit > 1} accept="image/png,image/jpeg,image/webp" data-testid="clips-input" onChange={(e) => { void choose([...(e.target.files ?? [])]); e.target.value = ''; }} />
          </div>
          {uses.captions ? <p className="field-hint">{t('create.clips_hint', { count: uses.limit })}</p> : null}
        </>
      ) : null}
      {uses.prompt ? (
        <Field label={t(prompt)}>
          <textarea className="input" dir={form.prompt ? 'auto' : undefined} maxLength={tool === 'character' ? MAX_CAPTION : MAX_PROMPT} placeholder={tool === 'advert' ? t('create.advert_example') : undefined} value={form.prompt} onChange={(e) => set({ prompt: e.target.value })} />
        </Field>
      ) : null}
      {uses.title ? <Field label={t('create.video_title')}><input className="input" dir={form.title ? 'auto' : undefined} maxLength={MAX_CAPTION} value={form.title} onChange={(e) => set({ title: e.target.value })} /></Field> : null}
      {uses.call ? <Field label={t('create.call')}><input className="input" dir={form.call ? 'auto' : undefined} maxLength={MAX_CAPTION} value={form.call} onChange={(e) => set({ call: e.target.value })} /></Field> : null}
      {tool === 'advert' ? <p className="field-hint">{t('create.advert_hint')}</p> : null}
      {uses.title && sounds.length ? <Field label={t('create.soundtrack')}><select className="input" value={form.sound ?? ''} onChange={(e) => set({ sound: e.target.value || null })}><option value="">{t('create.silent')}</option>{sounds.map((m) => <option key={m.id} value={m.id}>{soundName(m, t(`create.${m.tool}` as 'create.edit'))}</option>)}</select></Field> : null}
      <Segmented label={t('create.ratio')} value={form.ratio} onChange={(ratio) => set({ ratio })} options={VIDEO_RATIOS.map((x) => ({ value: x, label: `\u2066${x}\u2069` }))} />
      <Field label={t(uses.captions ? 'create.seconds_each' : 'create.seconds')}><select className="input" value={form.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })}>{video.lengths.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <CostNote cost={video.cost} />
      <Button type="submit" variant="primary" icon={Sparkles} disabled={!video.ready || upload.isPending} busy={video.busy}>{t('create.start')}</Button>
      <p className="field-hint">{t('create.slow')}</p>
    </form>
  );
}
