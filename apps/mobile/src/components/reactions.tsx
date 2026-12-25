import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { radius, REACTION_IDS, REACTIONS, reactionEmoji, voiceFor } from '@whsto/core';
import { ACTS, isReaction, onReact } from '@whsto/mascot/states';
import { speechLanguage } from '@/lib/audio';
import { useLook } from '@/lib/character';
import { useUi } from '@/lib/preferences';
import { SOUNDS } from './mascot-films';
import { Sheet, Txt } from './ui';

/** Plays what the character's reactions sound like. `quiet` is for a spoken conversation, where the answer matters more. */
export function useReactionSound({ quiet = false, hush = false }: { quiet?: boolean; hush?: boolean } = {}) {
  const { mascot, reactionSound, locale } = useUi();
  const look = useLook();
  const player = useRef<AudioPlayer | null>(null);
  useEffect(() => {
    if (!mascot || reactionSound === 'off') return;
    const stop = () => {
      player.current?.remove();
      player.current = null;
    };
    const off = onReact((state) => {
      if (!isReaction(state)) return;
      stop();
      const sound = createAudioPlayer(SOUNDS[ACTS[state].sound]);
      player.current = sound;
      sound.volume = quiet ? 0.35 : 0.7;
      sound.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish || player.current !== sound) return;
        stop();
        if (reactionSound !== 'voice' || quiet) return;
        const { pitch, speed } = voiceFor(look, state);
        Speech.speak(REACTIONS[state].say[locale], { language: speechLanguage(locale), pitch, rate: speed });
      });
      sound.play();
    });
    return () => {
      off();
      stop();
    };
  }, [mascot, reactionSound, quiet, locale, look]);
  // The microphone must not hear it.
  useEffect(() => {
    if (hush) player.current?.pause();
  }, [hush]);
}

/** The emoji the character can act out. Choosing one sends it. */
export function ReactionSheet({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const { p, t, locale } = useUi();
  return (
    <Sheet title={t('reaction.title')} onClose={onClose}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
        {REACTION_IDS.map((id) => (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={REACTIONS[id].name[locale]} onPress={() => { onClose(); onPick(reactionEmoji(id)); }}
            style={({ pressed }) => ({ width: 58, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: pressed ? p.surface : 'transparent', transform: [{ scale: pressed ? 1.15 : 1 }] })}>
            <Text style={{ fontSize: 30, lineHeight: 40 }}>{reactionEmoji(id)}</Text>
          </Pressable>
        ))}
      </View>
      <Txt v="caption" c="muted">{t('reaction.hint')}</Txt>
    </Sheet>
  );
}
