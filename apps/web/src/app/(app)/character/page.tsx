'use client';
import { MessagesSquare, Play, RotateCcw, Send, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ACTIVITY_IDS, DEFAULT_CHARACTER, FAMILY_TOPIC_MAX, familyOf, memberName, OUTFIT_IDS, OUTFITS, REACTION_IDS, reactionEmoji, REACTIONS, readOrder,
  RELATIVES, VOICES, type OutfitId,
} from '@whsto/core';
import { useApi, useAppInfo, useCapabilities, useCharacter, useFamilyConversation } from '@whsto/core/react';
import type { Family } from '@whsto/mascot';
import { react } from '@whsto/mascot/states';
import { FamilyStage } from '@/components/family';
import { Stage } from '@/components/mascot';
import { useReactionSound } from '@/components/reactions';
import { Button, Field, PageHeader, Segmented, Switch, useToast } from '@/components/ui';
import { useSpeaker } from '@/lib/audio';
import { asset } from '@/lib/base';
import { usePreferences } from '@/lib/preferences';

export default function CharacterPage() {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const { settings, ready, change } = useCharacter();
  const { data: can } = useCapabilities();
  const off = useAppInfo().data?.wardrobe_off;
  const speaker = useSpeaker(useApi(), can?.tts ?? false, locale);
  const [together, setTogether] = useState(false);
  const [order, setOrder] = useState('');
  const [unknown, setUnknown] = useState(false);
  const family = useRef<Family | null>(null);
  const home = settings.family && together;
  useReactionSound({ hush: speaker.speaking });

  const set = (part: Parameters<typeof change>[0]) => change(part, toast.error);
  const dress = (outfit: OutfitId) => set({ outfit });
  const obey = () => {
    const wish = readOrder(order, settings.outfit);
    setUnknown(!wish);
    if (!wish) return;
    setOrder('');
    if (wish.kind === 'outfit') return dress(wish.outfit);
    if (wish.kind === 'family') set({ family: true });
    setTogether(wish.kind === 'family');
    if (wish.kind === 'acts') react(...wish.acts);
  };
  return (
    <div className="content content-wide character">
      <PageHeader title={t('nav.character')} body={t('character.body')} />
      <div className="character-stage">
        {home ? <FamilyStage key={settings.children} members={familyOf(settings.children)} outfit={settings.outfit} family={family} />
          : <Stage className="mascot-character" pedestal state={speaker.speaking ? 'speak' : 'idle'} mouth={speaker.mouth} />}
        {settings.family ? <Segmented label={t('character.show')} value={home ? 'together' : 'alone'} onChange={(v) => { speaker.stop(); setTogether(v === 'together'); }}
          options={[{ value: 'alone', label: t('character.alone') }, { value: 'together', label: t('character.together') }]} /> : null}
      </div>
      <div className="character-parts" inert={!ready}>
        {home ? <Together family={family} speaker={speaker} childCount={settings.children} /> : (
          <section>
            <h2>{t('character.actions')}</h2>
            <form className="character-order" onSubmit={(e) => { e.preventDefault(); obey(); }}>
              <Field label={t('character.order')} hint={t('character.order_hint')} error={unknown ? t('character.order_unknown') : null}>
                <input className="input" dir={order ? 'auto' : undefined} maxLength={120} value={order} onChange={(e) => { setOrder(e.target.value); setUnknown(false); }} />
              </Field>
              <Button type="submit" icon={Send} disabled={!order.trim()}>{t('character.order_send')}</Button>
            </form>
            <div className="chips moves">{REACTION_IDS.map((id) => <button key={id} type="button" className="chip" onClick={() => react(id)}><span aria-hidden="true">{reactionEmoji(id)}</span>{REACTIONS[id].name[locale]}</button>)}</div>
          </section>
        )}
        <section>
          <h2>{t('character.wardrobe')}</h2>
          <div className="wardrobe" role="group" aria-label={t('character.wardrobe')}>
            {OUTFIT_IDS.filter((id) => !off?.includes(id)).map((id) => (
              <button key={id} type="button" aria-pressed={settings.outfit === id} onClick={() => dress(id)}>
                <img src={asset(`/mascot/${id === 'classic' ? '' : `wear/${id}-`}idle-still.webp`)} alt="" loading="lazy" width={240} height={270} />{OUTFITS[id].name[locale]}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>{t('character.voice')}</h2>
          {can?.tts ? <Field label={t('character.voice_kind')}><select className="input" value={settings.voice} onChange={(e) => set({ voice: e.target.value as typeof settings.voice })}>{VOICES.map((v) => <option key={v} value={v}>{t(`voice.${v}`)}</option>)}</select></Field> : null}
          <Slider label={t('character.pitch')} value={settings.pitch} onDone={(pitch) => set({ pitch })} />
          <Slider label={t('character.speed')} value={settings.speed} onDone={(speed) => set({ speed })} />
          <p className="field-hint">{t('character.voice_hint')}</p>
          <div className="row">
            <Button icon={speaker.speaking ? Square : Play} onClick={() => { if (speaker.speaking) speaker.stop(); else void speaker.speak(t('character.sample')).catch(toast.error); }}>{t(speaker.speaking ? 'character.talk_stop' : 'character.try')}</Button>
          </div>
        </section>
        <section>
          <h2>{t('character.family')}</h2>
          <Switch label={t('character.family_show')} checked={settings.family} onChange={(on) => { set({ family: on }); setTogether(on); }} />
          <p className="field-hint">{t('character.family_hint')}</p>
          {settings.family ? (
            <>
              <div className="setting"><span>{t('character.children')}</span><Segmented label={t('character.children')} value={String(settings.children)} onChange={(v) => set({ children: Number(v) })} options={['1', '2'].map((n) => ({ value: n, label: n }))} /></div>
              <ul className="relatives">
                {familyOf(settings.children).flatMap((id) => (id === 'whsto' ? [] : [
                  <li key={id}><img src={asset(`/mascot/family/${id}-idle-still.webp`)} alt="" width={224} height={252} /><div><h3>{RELATIVES[id].name[locale]}</h3><p className="muted">{RELATIVES[id].role[locale]}. {RELATIVES[id].about[locale]}</p></div></li>,
                ]))}
              </ul>
            </>
          ) : null}
        </section>
        <div><Button variant="plain" icon={RotateCcw} onClick={() => { set(DEFAULT_CHARACTER); setTogether(false); }}>{t('character.reset')}</Button></div>
      </div>
    </div>
  );
}

/** Saves once the person lets go, not at every step on the way. */
function Slider({ label, value, onDone }: { label: string; value: number; onDone: (value: number) => void }) {
  const [now, setNow] = useState<number | null>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (now === null) return;
    const timer = setTimeout(() => { done.current(now); setNow(null); }, 450);
    return () => clearTimeout(timer);
  }, [now]);
  const shown = now ?? value;
  return <Field label={`${label}: ${Math.round(shown * 100)}%`}><input className="slider" type="range" min={0.5} max={2} step={0.05} value={shown} onChange={(e) => setNow(Number(e.target.value))} /></Field>;
}

function Together({ family, speaker, childCount }: { family: React.RefObject<Family | null>; speaker: ReturnType<typeof useSpeaker>; childCount: number }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const { data: can } = useCapabilities();
  const [topic, setTopic] = useState('');
  const { lines, at, ask, play, stop, busy } = useFamilyConversation({ speaker, room: () => family.current, onError: toast.error });
  return (
    <section>
      <h2>{t('character.activities')}</h2>
      <div className="chips">{ACTIVITY_IDS.map((id) => <button key={id} type="button" className="chip" onClick={() => { stop(); family.current?.act(id); }}>{t(`character.act_${id}`)}</button>)}</div>
      <h3>{t('character.talk')}</h3>
      {can && !can.text ? <p className="muted" role="status">{t('error.ai_unavailable')}</p> : (
        <form className="character-order" onSubmit={(e) => {
          e.preventDefault();
          ask({ topic: topic.trim(), children: childCount, locale });
        }}>
          <Field label={t('character.talk_topic')} hint={t('character.talk_hint')}><input className="input" dir={topic ? 'auto' : undefined} maxLength={FAMILY_TOPIC_MAX} placeholder={t('character.talk_example')} value={topic} onChange={(e) => setTopic(e.target.value)} /></Field>
          <Button type="submit" icon={MessagesSquare} busy={busy} disabled={!topic.trim()}>{t('character.talk_start')}</Button>
        </form>
      )}
      {lines.length ? (
        <>
          <ol className="family-lines" aria-live="polite">{lines.map((l, i) => <li key={i} data-who={l.who} aria-current={i === at || undefined}><b>{memberName(l.who, locale)}</b><p dir="auto">{l.text}</p></li>)}</ol>
          <div className="row"><Button icon={at === null ? Play : Square} onClick={() => { if (at === null) play(); else stop(); }}>{t(at === null ? 'character.try' : 'character.talk_stop')}</Button></div>
        </>
      ) : null}
    </section>
  );
}
