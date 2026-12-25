'use client';
import { useEffect, useRef, type RefObject } from 'react';
import type { FamilyId, OutfitId } from '@whsto/core';
import type { Family } from '@whsto/mascot';
import { asset } from '@/lib/base';
import { forced } from './mascot';

/** The living room. It loads after the page, like the character itself, and tells `family` when it can be used. */
export function FamilyStage({ members, outfit, family }: { members: readonly FamilyId[]; outfit: OutfitId; family: RefObject<Family | null> }) {
  const host = useRef<HTMLDivElement>(null);
  const first = useRef({ members, outfit });
  useEffect(() => {
    let gone = false;
    void import('@whsto/mascot').then(({ createFamily }) => createFamily(host.current!, { assets: asset('/mascot'), ...first.current, mode: forced })).then((made) => {
      if (gone) return made.dispose();
      family.current = made;
      made.act('hello');
    }, () => undefined);
    return () => {
      gone = true;
      family.current?.dispose();
      family.current = null;
    };
  }, [family]);
  useEffect(() => {
    first.current.outfit = outfit;
    family.current?.wear(outfit);
  }, [outfit, family]);
  return <div ref={host} className="mascot family-stage" aria-hidden="true" />;
}
