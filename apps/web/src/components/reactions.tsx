'use client';
import { SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { REACTION_IDS, REACTIONS, reactionEmoji } from '@whsto/core';
import { ACTS, isReaction, onReact } from '@whsto/mascot/states';
import { speechFor } from '@/lib/audio';
import { asset } from '@/lib/base';
import { usePreferences } from '@/lib/preferences';
import { IconButton } from './ui';

/** Plays what the character's reactions sound like. `quiet` is for a spoken conversation, where the answer matters more. */
export function useReactionSound({ quiet = false, hush = false }: { quiet?: boolean; hush?: boolean } = {}) {
  const { mascot, reactionSound, locale } = usePreferences();
  const player = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!mascot || reactionSound === 'off') return;
    const voice = reactionSound === 'voice' && !quiet;
    const off = onReact((state) => {
      if (!isReaction(state)) return;
      player.current?.pause();
      const audio = new Audio(asset(`/mascot/sound-${ACTS[state].sound}.mp3`));
      player.current = audio;
      audio.volume = quiet ? 0.35 : 0.7;
      if (voice && 'speechSynthesis' in window) {
        audio.onended = () => {
          speechSynthesis.cancel();
          speechSynthesis.speak(speechFor(REACTIONS[state].say[locale], locale));
        };
      }
      // Browsers refuse sound until the first tap on the page.
      audio.play().catch(() => undefined);
    });
    return () => {
      off();
      if (player.current) player.current.onended = null;
      player.current?.pause();
    };
  }, [mascot, reactionSound, quiet, locale]);
  // The microphone must not hear it.
  useEffect(() => {
    if (hush) player.current?.pause();
  }, [hush]);
}

/** The emoji the character can act out. Choosing one sends it. */
export function ReactionPicker({ onPick, disabled }: { onPick: (emoji: string) => void; disabled: boolean }) {
  const { t, locale } = usePreferences();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Have the character ready by the time one is chosen.
    void import('@whsto/mascot');
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div ref={box}>
      <IconButton label={t('reaction.open')} icon={SmilePlus} aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)} />
      {open ? (
        <div className="reactions" role="group" aria-label={t('reaction.title')}>
          <div>
            {REACTION_IDS.map((id) => (
              <button key={id} type="button" aria-label={REACTIONS[id].name[locale]} title={REACTIONS[id].name[locale]} disabled={disabled} onClick={() => { setOpen(false); onPick(reactionEmoji(id)); }}>{reactionEmoji(id)}</button>
            ))}
          </div>
          <p>{t('reaction.hint')}</p>
        </div>
      ) : null}
    </div>
  );
}
