'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_CHARACTER, type CharacterSettings } from '@whsto/core';
import { useCharacter } from '@whsto/core/react';

const Context = createContext<CharacterSettings>(DEFAULT_CHARACTER);
/** Clothes and voice of the character for everyone who draws or speaks it. The usual ones when nobody is signed in. */
export const useLook = () => useContext(Context);
export function CharacterProvider({ children }: { children: ReactNode }) {
  return <Context value={useCharacter().settings}>{children}</Context>;
}
