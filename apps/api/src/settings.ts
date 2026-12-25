import { DEFAULT_LOOK, lookSchema, type AppInfo, type Feature, type PlatformSettings } from '@whsto/core';
import { ok, type Db } from './db.ts';

type Known = PlatformSettings & AppInfo;
const TTL = 15_000;

/** What administrators set, kept for a moment so it is not read again on every request. */
export class Settings {
  readonly #db: Db;
  #kept: { value: Promise<Known>; until: number } | null = null;
  constructor(db: Db) { this.#db = db; }

  forget() { this.#kept = null; }

  get(): Promise<Known> {
    if (!this.#kept || this.#kept.until < Date.now()) {
      const value = this.#read();
      const kept = this.#kept = { value, until: Date.now() + TTL };
      // A failed read is not kept.
      value.catch(() => { if (this.#kept === kept) this.#kept = null; });
    }
    return this.#kept.value;
  }
  async on(feature: Feature) { return (await this.get()).features[feature] !== false; }

  async #read(): Promise<Known> {
    const [rows, announcements, overrides] = await Promise.all([
      this.#db.from('app_settings').select('key, value').in('key', ['features', 'maintenance', 'support_open', 'watermark', 'wardrobe_off']),
      this.#db.from('announcements').select('id, title, body, tone, link, starts_at, ends_at').eq('enabled', true)
        .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`).lte('starts_at', new Date().toISOString()).order('starts_at', { ascending: false }).limit(3),
      this.#db.from('text_overrides').select('key, locale, text').limit(1000),
    ]);
    const value = Object.fromEntries(ok(rows).map((r) => [r.key as string, r.value as unknown]));
    const texts: Known['texts'] = {};
    for (const o of ok(overrides) as { key: string; locale: 'ar' | 'en' | 'fr'; text: string }[]) (texts[o.locale] ??= {})[o.key] = o.text;
    return {
      features: (value.features ?? {}) as Known['features'], maintenance: value.maintenance === true, support_open: value.support_open !== false,
      watermark: lookSchema.safeParse(value.watermark).data ?? DEFAULT_LOOK, wardrobe_off: (value.wardrobe_off ?? []) as Known['wardrobe_off'],
      announcements: ok(announcements) as Known['announcements'], texts,
    };
  }
}

/** Which switch each piece of work belongs to. Reading and deleting what one already has always works. */
const BEHIND: Record<string, Feature> = {
  '/v1/chat': 'chat', '/v1/conversations/:id/tasks': 'chat', '/v1/voice/transcribe': 'voice', '/v1/voice/speak': 'voice',
  '/v1/files': 'files', '/v1/files/:id/tasks': 'files', '/v1/studio': 'studio', '/v1/search': 'search', '/v1/github/connect': 'github', '/v1/github/finish': 'github',
  '/v1/media/images': 'images', '/v1/media/videos': 'videos', '/v1/media/audio': 'audio', '/v1/media/audio/upload': 'audio', '/v1/character/family-talk': 'family',
};
export const featureOf = (method: string, route: string | undefined): Feature | undefined => (method === 'POST' ? BEHIND[route ?? ''] : undefined);
