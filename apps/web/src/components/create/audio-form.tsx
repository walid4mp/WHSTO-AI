'use client';
import { AudioLines, Sparkles, X } from 'lucide-react';
import { useRef } from 'react';
import { MAX_CLIPS, MAX_NARRATION, soundName, VOICES } from '@whsto/core';
import { useAddSound, type useAudioForm } from '@whsto/core/react';
import { Button, Field, IconButton, Segmented, useToast } from '@/components/ui';
import { CostNote } from '@/components/cost';
import { usePreferences } from '@/lib/preferences';

export function AudioForm({ audio }: { audio: ReturnType<typeof useAudioForm> }) {
  const { t } = usePreferences();
  const toast = useToast();
  const { form, set, uses, tool, choices } = audio;
  const add = useAddSound();
  const picker = useRef<HTMLInputElement>(null);
  if (!audio.tools.length) return <p className="muted" role="status">{t('create.no_sound')}</p>;
  const name = (m: (typeof choices)[number]) => soundName(m, t(`create.${m.tool}` as 'create.edit'));
  const pick = (id: string) => { if (id) set({ sources: uses.many ? [...form.sources, id] : [id] }); };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void audio.start().catch(toast.error); }}>
      {audio.can && !audio.can.tts ? <p className="muted" role="status">{t('create.no_voice')}</p> : null}
      <Segmented label={t('create.tool')} value={tool} onChange={(x) => set({ tool: x })} options={audio.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.words ? (
        <>
          <Field label={t('create.words')}><textarea className="input" rows={6} dir={form.prompt ? 'auto' : undefined} maxLength={MAX_NARRATION} value={form.prompt} onChange={(e) => set({ prompt: e.target.value })} /></Field>
          <Field label={t('create.voice')} hint={t('create.voice_hint')}><select className="input" value={form.voice} onChange={(e) => set({ voice: e.target.value as typeof form.voice })}>{VOICES.map((v) => <option key={v} value={v}>{t(`voice.${v}`)}</option>)}</select></Field>
        </>
      ) : (
        <>
          {uses.many && form.sources.length ? (
            <ol className="clips sounds" aria-label={t('create.join')}>
              {form.sources.map((id, i) => <li key={`${id}-${i}`}><span dir="auto">{name(choices.find((c) => c.id === id)!)}</span>
                <IconButton icon={X} label={t('create.clip_remove', { number: i + 1 })} onClick={() => set({ sources: form.sources.filter((_, at) => at !== i) })} /></li>)}
            </ol>
          ) : null}
          {choices.length ? form.sources.length < MAX_CLIPS || !uses.many ? (
            <Field label={t(uses.many && form.sources.length ? 'create.next_sound' : 'create.pick_sound')}>
              <select className="input" value={uses.many ? '' : form.sources[0] ?? ''} onChange={(e) => pick(e.target.value)}>
                <option value="">{t('create.pick_first')}</option>
                {choices.map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
              </select>
            </Field>
          ) : null : <p className="muted">{t('create.sound_first')}</p>}
          <Button icon={AudioLines} busy={add.isPending} onClick={() => picker.current?.click()}>{t('create.add_sound')}</Button>
          <input ref={picker} type="file" hidden accept="audio/*" data-testid="sound-input" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) add.mutate(file, { onError: toast.error });
            e.target.value = '';
          }} />
        </>
      )}
      {uses.times ? (
        <div className="times">
          <Field label={t('create.from')}><input className="input" inputMode="decimal" dir="ltr" value={form.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label={t('create.until')}><input className="input" inputMode="decimal" dir="ltr" value={form.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
      ) : null}
      {tool === 'clean' ? <p className="field-hint">{t('create.clean_hint')}</p> : tool === 'subtitles' ? <p className="field-hint">{t('create.subtitles_hint')}</p> : null}
      <CostNote cost={audio.cost} />
      <Button type="submit" variant="primary" icon={Sparkles} disabled={!audio.ready} busy={audio.busy}>{t('create.start')}</Button>
    </form>
  );
}
