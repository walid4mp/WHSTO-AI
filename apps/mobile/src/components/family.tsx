import { Image } from 'expo-image';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { partIn, radius, type ActivityId, type FamilyId, type OutfitId } from '@whsto/core';
import { filmOf, ROOM_ASPECT, spotOf } from '@whsto/mascot/family-spots';
import { isLoop, SECONDS, type MascotState } from '@whsto/mascot/states';
import { FILMS, HOME } from './mascot-films';

export interface Room { act: (activity: ActivityId) => void; set: (who: FamilyId, state: MascotState) => void; speaking: (who: FamilyId | null) => void }

/** The living room as a picture, with a film of each one in their place. */
export function FamilyRoom({ members, outfit, ref }: { members: readonly FamilyId[]; outfit: OutfitId; ref: Ref<Room> }) {
  const calm = useReducedMotion();
  const [doing, setDoing] = useState<Partial<Record<FamilyId, MascotState>>>({});
  const timers = useRef<Partial<Record<FamilyId, ReturnType<typeof setTimeout>>>>({});
  useEffect(() => {
    const running = timers.current;
    return () => Object.values(running).forEach(clearTimeout);
  }, []);
  useImperativeHandle(ref, () => {
    const set = (who: FamilyId, state: MascotState) => {
      clearTimeout(timers.current[who]);
      setDoing((now) => ({ ...now, [who]: state }));
      if (!isLoop(state)) timers.current[who] = setTimeout(() => setDoing((now) => ({ ...now, [who]: 'idle' })), SECONDS[state] * 1000);
    };
    return {
      set,
      act: (activity) => members.forEach((who) => set(who, partIn(activity, who))),
      speaking: (speaker) => members.forEach((who) => set(who, who === speaker ? 'speak' : 'idle')),
    };
  }, [members]);
  return (
    <View testID="family" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: '100%', aspectRatio: ROOM_ASPECT, borderRadius: radius.lg, overflow: 'hidden', direction: 'ltr' }}>
      <Image source={HOME} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="fill" />
      {[...members].sort((a, b) => spotOf(a).z - spotOf(b).z).map((who) => {
        const { left, bottom, width, height } = spotOf(who).picture;
        const state = doing[who] ?? 'idle';
        const film = FILMS[filmOf(who, state, outfit)] ?? FILMS[filmOf(who, 'idle', outfit)]!;
        return <Image key={who} testID={`family-${who}`} source={film[calm ? 1 : 0]} accessibilityLabel={state} cachePolicy="memory" contentFit="contain" style={{ position: 'absolute', left: `${left}%`, bottom: `${bottom}%`, width: `${width}%`, height: `${height}%` }} />;
      })}
    </View>
  );
}
