import { Image } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';
import {
  ACTIVITY_IDS, DEFAULT_CHARACTER, FAMILY_TOPIC_MAX, familyOf, memberName, OUTFIT_IDS, OUTFITS, radius, REACTION_IDS, reactionEmoji, REACTIONS, readOrder, RELATIVES, VOICES, type CharacterSettings,
} from '@whsto/core';
import { useApi, useAppInfo, useCapabilities, useCharacter, useFamilyConversation } from '@whsto/core/react';
import { filmOf } from '@whsto/mascot/family-spots';
import { react } from '@whsto/mascot/states';
import { FamilyRoom, type Room } from '@/components/family';
import { MessagesSquare, Minus, Play, Plus, RotateCcw, Send, Square } from '@/components/icons';
import { MascotView } from '@/components/mascot';
import { FILMS } from '@/components/mascot-films';
import { useReactionSound } from '@/components/reactions';
import { Tap } from '@/components/tap';
import { Btn, Chip, Choice, IconBtn, Input, Row, Screen, Surface, Toggle, Txt, useToast } from '@/components/ui';
import { useSpeaker } from '@/lib/audio';
import { useUi } from '@/lib/preferences';

export default function Character() {
  const { p, t, locale } = useUi();
  const toast = useToast();
  const { settings, change } = useCharacter();
  const { data: can } = useCapabilities();
  const off = useAppInfo().data?.wardrobe_off;
  const speaker = useSpeaker(useApi(), can?.tts ?? false, locale);
  const [together, setTogether] = useState(false);
  const [order, setOrder] = useState('');
  const [unknown, setUnknown] = useState(false);
  const room = useRef<Room>(null);
  const members = useMemo(() => familyOf(settings.children), [settings.children]);
  const home = settings.family && together;
  useReactionSound({ hush: speaker.speaking });

  const set = (part: Partial<CharacterSettings>) => change(part, toast.error);
  const obey = () => {
    const wish = readOrder(order, settings.outfit);
    setUnknown(!wish);
    if (!wish) return;
    setOrder('');
    // The keyboard hides the character.
    Keyboard.dismiss();
    if (wish.kind === 'outfit') return set({ outfit: wish.outfit });
    if (wish.kind === 'family') set({ family: true });
    setTogether(wish.kind === 'family');
    if (wish.kind === 'acts') react(...wish.acts);
  };
  return (
    <Screen back title={t('nav.character')} pinned={<>
      {home ? <FamilyRoom ref={room} members={members} outfit={settings.outfit} /> : <MascotView always state={speaker.speaking ? 'speak' : 'idle'} height={220} />}
      {settings.family ? <View style={{ alignItems: 'center' }}><Choice value={home ? 'together' : 'alone'} onChange={(v) => { speaker.stop(); setTogether(v === 'together'); }}
        options={[{ value: 'alone', label: t('character.alone') }, { value: 'together', label: t('character.together') }]} /></View> : null}
    </>}>
      <Txt c="muted">{t('character.body')}</Txt>
      {home ? <Together room={room} speaker={speaker} childCount={settings.children} /> : (
        <Surface>
          <Txt v="lead" w={600} accessibilityRole="header">{t('character.actions')}</Txt>
          <Input label={t('character.order')} hint={t('character.order_hint')} error={unknown ? t('character.order_unknown') : null} maxLength={120} value={order} onChangeText={(v) => { setOrder(v); setUnknown(false); }} onSubmitEditing={obey} returnKeyType="send" />
          <Btn icon={Send} title={t('character.order_send')} disabled={!order.trim()} onPress={obey} />
          <Row>{REACTION_IDS.map((id) => <Chip key={id} title={`${reactionEmoji(id)} ${REACTIONS[id].name[locale]}`} onPress={() => react(id)} />)}</Row>
        </Surface>
      )}
      <Surface>
        <Txt v="lead" w={600} accessibilityRole="header">{t('character.wardrobe')}</Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('character.wardrobe')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {OUTFIT_IDS.filter((id) => !off?.includes(id)).map((id) => {
            const on = settings.outfit === id;
            return (
              <Tap key={id} accessibilityRole="radio" aria-checked={on} accessibilityLabel={OUTFITS[id].name[locale]} onPress={() => set({ outfit: id })}
                style={{ flexGrow: 1, flexBasis: '29%', alignItems: 'center', gap: 4, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: on ? p.violet : 'transparent', backgroundColor: p.raised }}>
                <Image source={FILMS[filmOf('whsto', 'idle', id)]![1]} style={{ width: 72, height: 81 }} contentFit="contain" />
                <Txt v="caption" w={on ? 600 : 400} style={{ textAlign: 'center' }}>{OUTFITS[id].name[locale]}</Txt>
              </Tap>
            );
          })}
        </View>
      </Surface>
      <Surface>
        <Txt v="lead" w={600} accessibilityRole="header">{t('character.voice')}</Txt>
        {can?.tts ? <Choice label={t('character.voice_kind')} value={settings.voice} onChange={(voice) => set({ voice })} options={VOICES.map((v) => ({ value: v, label: t(`voice.${v}`) }))} /> : null}
        <Stepper label={t('character.pitch')} value={settings.pitch} onChange={(pitch) => set({ pitch })} />
        <Stepper label={t('character.speed')} value={settings.speed} onChange={(speed) => set({ speed })} />
        <Txt v="caption" c="muted">{t('character.voice_hint')}</Txt>
        <Btn icon={speaker.speaking ? Square : Play} title={t(speaker.speaking ? 'character.talk_stop' : 'character.try')} onPress={() => { if (speaker.speaking) speaker.stop(); else void speaker.speak(t('character.sample')).catch(toast.error); }} />
      </Surface>
      <Surface>
        <Txt v="lead" w={600} accessibilityRole="header">{t('character.family')}</Txt>
        <Toggle label={t('character.family_show')} value={settings.family} onChange={(on) => { set({ family: on }); setTogether(on); }} />
        <Txt v="caption" c="muted">{t('character.family_hint')}</Txt>
        {settings.family ? (
          <>
            <Choice label={t('character.children')} value={String(settings.children)} onChange={(v) => set({ children: Number(v) })} options={['1', '2'].map((n) => ({ value: n, label: n }))} />
            {members.flatMap((id) => (id === 'whsto' ? [] : [
              <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Image source={FILMS[filmOf(id, 'idle')]![1]} style={{ width: 60, height: 68 }} contentFit="contain" />
                <View style={{ flex: 1 }}><Txt w={600}>{RELATIVES[id].name[locale]}</Txt><Txt v="caption" c="muted">{`${RELATIVES[id].role[locale]}. ${RELATIVES[id].about[locale]}`}</Txt></View>
              </View>,
            ]))}
          </>
        ) : null}
      </Surface>
      <Btn variant="plain" icon={RotateCcw} title={t('character.reset')} onPress={() => { set(DEFAULT_CHARACTER); setTogether(false); }} />
    </Screen>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const move = (by: number) => onChange(Math.min(2, Math.max(0.5, Math.round((value + by) * 10) / 10)));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <IconBtn label={`${label} −`} icon={Minus} disabled={value <= 0.5} onPress={() => move(-0.1)} />
      <Txt w={600} accessibilityLiveRegion="polite" style={{ minWidth: 52, textAlign: 'center' }}>{`${Math.round(value * 100)}%`}</Txt>
      <IconBtn label={`${label} +`} icon={Plus} disabled={value >= 2} onPress={() => move(0.1)} />
    </View>
  );
}

function Together({ room, speaker, childCount }: { room: React.RefObject<Room | null>; speaker: ReturnType<typeof useSpeaker>; childCount: number }) {
  const { p, t, locale } = useUi();
  const toast = useToast();
  const { data: can } = useCapabilities();
  const [topic, setTopic] = useState('');
  const { lines, at, ask, play, stop, busy } = useFamilyConversation({ speaker, room: () => room.current, onError: toast.error });
  return (
    <Surface>
      <Txt v="lead" w={600} accessibilityRole="header">{t('character.activities')}</Txt>
      <Row>{ACTIVITY_IDS.map((id) => <Chip key={id} title={t(`character.act_${id}`)} onPress={() => { stop(); room.current?.act(id); }} />)}</Row>
      <Txt v="lead" w={600} accessibilityRole="header">{t('character.talk')}</Txt>
      {can && !can.text ? <Txt c="muted">{t('error.ai_unavailable')}</Txt> : (
        <>
          <Input label={t('character.talk_topic')} hint={t('character.talk_hint')} placeholder={t('character.talk_example')} maxLength={FAMILY_TOPIC_MAX} value={topic} onChangeText={setTopic} />
          <Btn icon={MessagesSquare} title={t('character.talk_start')} busy={busy} disabled={!topic.trim()} onPress={() => ask({ topic: topic.trim(), children: childCount, locale })} />
        </>
      )}
      {lines.length ? (
        <>
          <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
            {lines.map((l, i) => (
              <View key={i} testID={i === at ? 'family-line-now' : undefined} style={{ padding: 10, borderRadius: radius.md, backgroundColor: i === at ? p.raised : 'transparent' }}>
                <Txt v="caption" w={600}>{memberName(l.who, locale)}</Txt><Txt>{l.text}</Txt>
              </View>
            ))}
          </View>
          <Btn icon={at === null ? Play : Square} title={t(at === null ? 'character.try' : 'character.talk_stop')} onPress={() => { if (at === null) play(); else stop(); }} />
        </>
      ) : null}
    </Surface>
  );
}
