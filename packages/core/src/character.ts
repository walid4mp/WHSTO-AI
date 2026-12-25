import { z } from 'zod';
import type { Voice } from './media.ts';
import { asked, plain, randomReaction, reactionPlan, REACTIONS, type ReactionId } from './reactions.ts';
import type { Locale } from './types.ts';

type Text = Record<Locale, string>;

/** Every outfit in the wardrobe. The W stays on the chest, the belt and the medallion of all of them. How each one looks
    is in packages/mascot/src/wardrobe.ts, which must cover all of them. */
export const OUTFITS = {
  classic: { name: { ar: 'WHSTO الأصلي', en: 'WHSTO original', fr: 'WHSTO d\'origine' }, words: ['classic', 'original', 'normal', 'your clothes', 'الاصلي', 'ملابسك الاصلية', 'العادي', 'ملابسك العادية', 'origine', 'tenue d origine'] },
  doctor: { name: { ar: 'طبيب', en: 'Doctor', fr: 'Médecin' }, words: ['doctor', 'medical', 'nurse', 'طبيب', 'طبية', 'دكتور', 'الطبيب', 'medecin', 'docteur', 'medicale'] },
  engineer: { name: { ar: 'مهندس', en: 'Engineer', fr: 'Ingénieur' }, words: ['engineer', 'builder', 'worker', 'مهندس', 'المهندس', 'هندسية', 'ingenieur', 'chantier'] },
  programmer: { name: { ar: 'مبرمج', en: 'Programmer', fr: 'Programmeur' }, words: ['programmer', 'developer', 'coder', 'hacker', 'مبرمج', 'المبرمج', 'مطور', 'programmeur', 'developpeur', 'codeur'] },
  business: { name: { ar: 'بدلة عمل', en: 'Business suit', fr: 'Costume' }, words: ['business', 'suit', 'business suit', 'formal', 'tie', 'بدلة', 'بدلة عمل', 'رسمي', 'رسمية', 'costume', 'affaires', 'cravate'] },
  sport: { name: { ar: 'رياضي', en: 'Sportswear', fr: 'Sport' }, words: ['sport', 'sports', 'sportswear', 'football', 'رياضي', 'رياضية', 'الرياضة', 'sportif', 'sportive', 'survetement'] },
  casual: { name: { ar: 'كاجوال', en: 'Casual', fr: 'Décontracté' }, words: ['casual', 'jeans', 'denim', 'كاجوال', 'جينز', 'يومية', 'decontracte', 'decontractee', 'jean'] },
  winter: { name: { ar: 'شتوي', en: 'Winter', fr: 'Hiver' }, words: ['winter', 'scarf', 'warm', 'شتوي', 'شتوية', 'الشتاء', 'وشاح', 'hiver', 'd hiver', 'echarpe'] },
  summer: { name: { ar: 'صيفي', en: 'Summer', fr: 'Été' }, words: ['summer', 'beach', 'صيفي', 'صيفية', 'الصيف', 'البحر', 'ete', 'd ete', 'plage'] },
  hero: { name: { ar: 'بطل خارق', en: 'Superhero', fr: 'Super-héros' }, words: ['hero', 'superhero', 'super hero', 'cape', 'funny', 'costume drole', 'بطل خارق', 'البطل الخارق', 'خارق', 'مضحكة', 'heros', 'super heros', 'drole'] },
} as const satisfies Record<string, { name: Text; words: readonly string[] }>;
export type OutfitId = keyof typeof OUTFITS;
export const OUTFIT_IDS = Object.keys(OUTFITS) as OutfitId[];

/** The invented family of the character. Each has a personality and a voice of its own. */
export const RELATIVES = {
  luna: { name: { ar: 'لونا', en: 'Luna', fr: 'Luna' }, role: { ar: 'زوجته', en: 'His wife', fr: 'Sa femme' }, voice: 'calm', pitch: 1.25, speed: 1,
    about: { ar: 'هادئة وذكية، تحب النجوم والكتب.', en: 'Calm and clever. Loves stars and books.', fr: 'Calme et maligne. Aime les étoiles et les livres.' } },
  zizo: { name: { ar: 'زيزو', en: 'Zizo', fr: 'Zizo' }, role: { ar: 'ابنه', en: 'His son', fr: 'Son fils' }, voice: 'bright', pitch: 1.6, speed: 1.12,
    about: { ar: 'كثير الحركة ويحب المقالب.', en: 'Never still, and full of pranks.', fr: 'Toujours en mouvement, plein de farces.' } },
  nova: { name: { ar: 'نوفا', en: 'Nova', fr: 'Nova' }, role: { ar: 'ابنته', en: 'His daughter', fr: 'Sa fille' }, voice: 'bright', pitch: 1.85, speed: 1,
    about: { ar: 'فضولية وتسأل عن كل شيء.', en: 'Curious. Asks about everything.', fr: 'Curieuse, elle pose mille questions.' } },
} as const satisfies Record<string, { name: Text; role: Text; about: Text; voice: Voice; pitch: number; speed: number }>;
export type RelativeId = keyof typeof RELATIVES;
export const RELATIVE_IDS = Object.keys(RELATIVES) as RelativeId[];
export const FAMILY_IDS = ['whsto', ...RELATIVE_IDS] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];
/** Who is there: nobody else, or his wife and one or two children. */
export const familyOf = (children: number): FamilyId[] => ['whsto', 'luna', ...(['zizo', 'nova'] as const).slice(0, children)];
export const memberName = (id: FamilyId, locale: Locale) => (id === 'whsto' ? 'WHSTO' : RELATIVES[id].name[locale]);

/** What the family acts out together, and each one's part. */
export const FAMILY_ACTS = ['greet', 'dance', 'party', 'hug', 'laugh', 'sit', 'doze'] as const satisfies readonly ReactionId[];
export const ACTIVITIES = {
  hello: { greet: ['whsto', 'luna', 'zizo', 'nova'] },
  dance: { dance: ['whsto', 'luna', 'zizo', 'nova'] },
  party: { party: ['whsto', 'zizo', 'nova'], laugh: ['luna'] },
  hug: { hug: ['whsto', 'luna', 'zizo', 'nova'] },
  jokes: { laugh: ['whsto', 'luna', 'nova'], party: ['zizo'] },
  story: { sit: ['whsto', 'luna', 'zizo', 'nova'] },
  bedtime: { doze: ['zizo', 'nova', 'whsto', 'luna'] },
} as const satisfies Record<string, Partial<Record<(typeof FAMILY_ACTS)[number], readonly FamilyId[]>>>;
export type ActivityId = keyof typeof ACTIVITIES;
export const ACTIVITY_IDS = Object.keys(ACTIVITIES) as ActivityId[];
export function partIn(activity: ActivityId, member: FamilyId): (typeof FAMILY_ACTS)[number] {
  const parts = ACTIVITIES[activity] as Partial<Record<(typeof FAMILY_ACTS)[number], readonly FamilyId[]>>;
  return FAMILY_ACTS.find((act) => parts[act]?.includes(member)) ?? 'greet';
}

/** The person's own choices, kept with their profile. How the character feels at the moment is never stored. */
export const characterSchema = z.strictObject({
  outfit: z.enum(OUTFIT_IDS as [OutfitId, ...OutfitId[]]).default('classic'),
  /** The family is off until someone turns it on. */
  family: z.boolean().default(false),
  children: z.number().int().min(1).max(2).default(2),
  /** Ready-made voice of the server, and how the voice sounds. */
  voice: z.enum(['warm', 'bright', 'calm', 'deep']).default('warm'),
  pitch: z.number().min(0.5).max(2).default(1),
  speed: z.number().min(0.5).max(2).default(1),
});
export type CharacterSettings = z.output<typeof characterSchema>;
export const DEFAULT_CHARACTER: CharacterSettings = characterSchema.parse({});
/** Stored settings, with anything unknown or out of range replaced by the usual. */
export const readCharacter = (stored: unknown): CharacterSettings => {
  const all = characterSchema.safeParse(stored ?? {});
  return all.success ? all.data : DEFAULT_CHARACTER;
};

/** How a feeling changes the voice: multiplies pitch and speed. */
const MOODS: Partial<Record<ReactionId, readonly [pitch: number, speed: number]>> = {
  laugh: [1.12, 1.08], roll: [1.15, 1.1], sob: [0.9, 0.82], tear: [0.88, 0.85], angry: [0.84, 1.12], stamp: [0.86, 1.15], throwRock: [0.88, 1.12], jealous: [0.95, 0.95], heartEyes: [1.1, 0.95], adore: [1.08, 0.9], kiss: [1.1, 0.95],
  doze: [0.88, 0.75], shock: [1.25, 1.2], party: [1.18, 1.15], starry: [1.2, 1.15], plead: [1.18, 0.9], smirk: [0.95, 0.92], eyeRoll: [0.92, 0.9], shy: [1.15, 0.9], curious: [1.12, 1], shrug: [1.06, 0.95], calm: [0.92, 0.8], sing: [1.2, 0.95],
  prank: [0.8, 1.1], slip: [1.2, 1.2], dance: [1.1, 1.1], ponder: [0.96, 0.88], disapprove: [0.9, 0.95],
};
const within = (n: number) => Math.min(2, Math.max(0.5, Number(n.toFixed(2))));
export function voiceFor(settings: Pick<CharacterSettings, 'pitch' | 'speed'>, mood?: ReactionId | null) {
  const [pitch, speed] = (mood && MOODS[mood]) || [1, 1];
  return { pitch: within(settings.pitch * pitch), speed: within(settings.speed * speed) };
}

/** Things people ask of the character that change how it is, instead of a short act. */
export type CharacterOrder = { kind: 'outfit'; outfit: OutfitId } | { kind: 'family' };
const WARDROBE = ['change clothes', 'change your clothes', 'change outfit', 'change your outfit', 'get dressed', 'غير ملابسك', 'بدل ملابسك', 'تغيير الملابس', 'غير ثيابك', 'change de vetements', 'change toi', 'change de tenue'].map(plain);
const FAMILY = ['show your family', 'your family', 'family', 'introduce your family', 'عائلتك', 'العائلة', 'عرفني على عائلتك', 'عائلة', 'ta famille', 'famille', 'presente ta famille', 'presente moi ta famille'].map(plain);
const WEAR = /^(?:wear|put on|dress as|dress like|dress up as|البس|ارتد|ارتدي|mets|porte|habille toi en)(?: (?:a|an|the|your|like|ملابس|زي|ثياب|لباس|un|une|le|la|ton|ta|tenue|de|des))* /;
const CLOTHES = / (?:clothes|clothing|outfit|costume|uniform|suit|tenue|vetements)$/;
const outfitByWord = new Map<string, OutfitId>(OUTFIT_IDS.flatMap((id) => OUTFITS[id].words.map((w) => [plain(w), id] as const)));

/** Reads "wear a doctor's coat", "change clothes" or "show your family". `now` decides what a change of clothes changes to. */
export function characterOrder(message: string, now: OutfitId): CharacterOrder | null {
  if (message.length > 80) return null;
  const said = plain(message.replace(/['’]s\b/g, ''));
  return asked(said, (left) => {
    if (WARDROBE.includes(left)) return { kind: 'outfit', outfit: OUTFIT_IDS[(OUTFIT_IDS.indexOf(now) + 1) % OUTFIT_IDS.length]! };
    // A single word such as "family" may be the topic of a question; with "show me" before it, it is an order.
    if (FAMILY.includes(left) && (left !== said || left.includes(' ') || left === 'عائلتك')) return { kind: 'family' };
    const worn = left.replace(WEAR, '');
    if (worn === left) return null;
    const outfit = outfitByWord.get(worn) ?? outfitByWord.get(worn.replace(CLOTHES, ''));
    return outfit ? { kind: 'outfit', outfit } : null;
  });
}
/** Everything the character can be told: movements, clothes or its family. Null when it does not know the words. */
export function readOrder(message: string, now: OutfitId): CharacterOrder | { kind: 'acts'; acts: ReactionId[] } | null {
  const acts = reactionPlan(message, randomReaction);
  return acts.length ? { kind: 'acts', acts } : characterOrder(message, now);
}
const DRESSED: Text = { ar: 'ما رأيك؟ هذا زي: {name}. 😎', en: 'How do I look? This is: {name}. 😎', fr: 'Alors, ça me va ? Tenue : {name}. 😎' };
const TOGETHER: Text = { ar: 'هذه عائلتي! تجدنا معاً في صفحة الشخصية. 👋', en: 'This is my family! You will find us together on the Character page. 👋', fr: 'Voici ma famille ! Retrouvez-nous sur la page Personnage. 👋' };
export function orderReply(order: CharacterOrder, message: string, locale: Locale): string {
  const language = /[\u0621-\u064a]/.test(message) ? 'ar' : locale === 'ar' ? 'en' : locale;
  return order.kind === 'family' ? TOGETHER[language] : DRESSED[language].replace('{name}', OUTFITS[order.outfit].name[language]);
}

/** A short talk of the family about something. Who speaks and what they do comes from the lists above and nothing else. */
export const FAMILY_TOPIC_MAX = 200;
export const familyTalkSchema = z.strictObject({ topic: z.string().trim().min(1).max(FAMILY_TOPIC_MAX), children: z.number().int().min(1).max(2), locale: z.enum(['ar', 'en', 'fr']) });
export interface FamilyLine { who: FamilyId; text: string; act: (typeof FAMILY_ACTS)[number] | null }
export const isReactionId = (id: unknown): id is ReactionId => typeof id === 'string' && Object.hasOwn(REACTIONS, id);
