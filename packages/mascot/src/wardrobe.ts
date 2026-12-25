import type { FamilyId, OutfitId, RelativeId } from '@whsto/core/character';

/** Materials of model/build.py that belong to the clothes. The face, the shell, the headphones and the gold never change. */
export type Cloth = 'cloth' | 'purple' | 'shirt' | 'pants' | 'trim' | 'mark' | 'label' | 'accent' | 'accent2';
/** Meshes that stay hidden until something wears them. */
export type Extra = 'wear-back' | 'wear-doctor' | 'wear-engineer' | 'wear-programmer' | 'wear-business' | 'wear-sport' | 'wear-winter' | 'wear-summer' | 'wear-hero' | 'fam-bow' | 'fam-lashes' | 'fam-cap' | 'fam-antenna';
export interface Look {
  colors: Partial<Record<Cloth, string>>;
  wear: readonly Extra[];
  /** Height against the character's own, and how much larger the head is: children have large ones. */
  size?: number;
  head?: number;
  /** Only the character itself wears the crown and the sunglasses. */
  bare?: boolean;
}

export const LOOKS: Record<OutfitId, Look> = {
  classic: { colors: {}, wear: [] },
  doctor: { colors: { cloth: '#eef6f8', purple: '#2fb8ac', shirt: '#7fded2', pants: '#22555c', trim: '#2fc9bb', mark: '#0f9c90', label: '#0f7f78', accent: '#e8324f' }, wear: ['wear-back', 'wear-doctor'] },
  engineer: { colors: { cloth: '#f2701c', purple: '#2a2f3d', shirt: '#dfe4ec', pants: '#263654', trim: '#e6ff4d', mark: '#ffffff', accent: '#8a4f22', accent2: '#e6ff4d' }, wear: ['wear-back', 'wear-engineer'] },
  programmer: { colors: { cloth: '#18232b', purple: '#0c7a55', shirt: '#0e1519', pants: '#1c2430', trim: '#2cf59a', mark: '#7dffc4', label: '#c9ffe6' }, wear: ['wear-back', 'wear-programmer'] },
  business: { colors: { cloth: '#26304f', purple: '#8e96b8', shirt: '#ffffff', pants: '#1e2742', trim: '#4a5a8f', mark: '#e9c66a', label: '#ffffff', accent: '#7a2bd8' }, wear: ['wear-back', 'wear-business'] },
  sport: { colors: { cloth: '#1f63e0', purple: '#ffffff', shirt: '#ffffff', pants: '#17398a', trim: '#ff4a3d', mark: '#ffffff' }, wear: ['wear-back', 'wear-sport'] },
  casual: { colors: { cloth: '#4a78b5', purple: '#f3d9b0', shirt: '#ffb347', pants: '#c9b28a', trim: '#f7e3bf', mark: '#fff3d6', label: '#ffffff' }, wear: ['wear-back'] },
  winter: { colors: { cloth: '#b3202e', purple: '#fff4ea', shirt: '#fff4ea', pants: '#2c3b52', trim: '#fff1e2', mark: '#fff1e2', accent: '#1f7a55', accent2: '#fff1e2' }, wear: ['wear-back', 'wear-winter'] },
  summer: { colors: { cloth: '#17b3b8', purple: '#ffe08a', shirt: '#ffffff', pants: '#f2c078', trim: '#ffe08a', mark: '#ffffff', accent: '#ff5f8f', accent2: '#ffd24a' }, wear: ['wear-back', 'wear-summer'] },
  hero: { colors: { cloth: '#1d3fc4', purple: '#ffc044', shirt: '#1d3fc4', pants: '#15308f', trim: '#ffc044', mark: '#ffc044', accent: '#e0213c', accent2: '#8f1029' }, wear: ['wear-hero'] },
};

/** Relatives of the character: the same kind of robot with faces, clothes and sizes of their own. */
export const RELATIVE_LOOKS: Record<RelativeId, Look> = {
  luna: { colors: { cloth: '#d94f8c', purple: '#ffe3f0', shirt: '#fff6fb', pants: '#4a2350', trim: '#ffc1dc', mark: '#ffffff', accent: '#ff5fa0', accent2: '#ffd24a' }, wear: ['wear-back', 'fam-bow', 'fam-lashes'], size: .93, bare: true },
  zizo: { colors: { cloth: '#ff8a2a', purple: '#fff0dc', shirt: '#38b6ff', pants: '#23407a', trim: '#38d6ff', mark: '#ffffff', accent: '#2f7bff', accent2: '#ffc93d' }, wear: ['fam-cap'], size: .56, head: 1.2, bare: true },
  nova: { colors: { cloth: '#7a5cff', purple: '#ffe9a8', shirt: '#fff6d8', pants: '#3b2a8a', trim: '#ffd24a', mark: '#ffe9a8', accent: '#ff7ab8', accent2: '#ffd24a' }, wear: ['fam-antenna', 'fam-lashes'], size: .5, head: 1.25, bare: true },
};
export const lookOf = (who: FamilyId, outfit: OutfitId = 'classic'): Look => (who === 'whsto' ? LOOKS[outfit] : RELATIVE_LOOKS[who]);
