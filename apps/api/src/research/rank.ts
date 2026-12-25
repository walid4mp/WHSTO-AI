import type { Source, SourceKind } from '@whsto/core';
import { lexicalScores, words } from '../files/passages.ts';

/** The same page under its different addresses. */
export function canonical(address: string): string {
  try {
    const url = new URL(address);
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|ref_|igshid|spm$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return `${url.hostname.replace(/^(www|m|mobile|amp)\./, '')}${url.pathname.replace(/\/(amp|index\.html?)?$/, '')}${url.search}`.toLowerCase();
  } catch {
    return address;
  }
}
const hostOf = (address: string) => canonical(address).split(/[/?]/)[0]!;

const on = (list: string) => new RegExp(`(^|\\.)(${list.trim().split(/\s+/).map((d) => d.replaceAll('.', '\\.')).join('|')})$`);
const COMMUNITY = on('reddit.com quora.com medium.com x.com twitter.com facebook.com instagram.com tiktok.com youtube.com pinterest.com stackoverflow.com stackexchange.com substack.com blogspot.com wordpress.com tumblr.com linkedin.com');
const REFERENCE = on('wikipedia.org britannica.com wikidata.org developer.mozilla.org merriam-webster.com larousse.fr');
const ACADEMIC = on('nature.com science.org sciencedirect.com springer.com arxiv.org jstor.org plos.org pubmed.ncbi.nlm.nih.gov ncbi.nlm.nih.gov doi.org ieee.org acm.org cochranelibrary.com');
const NEWS = on('reuters.com apnews.com bbc.com bbc.co.uk aljazeera.net aljazeera.com afp.com france24.com dw.com theguardian.com nytimes.com washingtonpost.com lemonde.fr lefigaro.fr economist.com ft.com bloomberg.com cnn.com npr.org alarabiya.net asharq.com aps.dz elkhabar.com echoroukonline.com');
const OFFICIAL = on('who.int un.org europa.eu worldbank.org imf.org unesco.org unicef.org oecd.org');
/** What sort of site a page is on. It says who speaks there, not that a page is right. */
export function kindOf(address: string): SourceKind {
  const host = hostOf(address);
  if (OFFICIAL.test(host) || /(^|\.)(gov|gouv|gob|mil)(\.[a-z]{2})?$/.test(host)) return 'official';
  if (ACADEMIC.test(host) || /(^|\.)(edu|ac)(\.[a-z]{2})?$/.test(host)) return 'academic';
  if (REFERENCE.test(host)) return 'reference';
  if (NEWS.test(host)) return 'news';
  return COMMUNITY.test(host) ? 'community' : 'web';
}
const TRUST: Record<SourceKind, number> = { file: 1, official: 1, academic: 1, reference: .8, news: .8, web: .5, community: .15 };

const DAY = 86_400_000;
const freshness = (date: string | null, now: number) => {
  const at = date ? Date.parse(date) : NaN;
  return Number.isNaN(at) ? 0 : Math.max(0, 1 - Math.max(0, now - at) / (365 * DAY));
};
/** How much of the smaller text is also in the other, by words. Copies of one article are one source. */
function overlap(a: Set<string>, b: Set<string>) {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  let same = 0;
  for (const w of small) if (large.has(w)) same++;
  return small.size ? same / small.size : 0;
}

/** One list out of several searches: no page twice, the closest and most dependable first, and no site crowding out the others. */
export function rank(lists: Source[][], question: string, options: { limit: number; recent?: boolean; perSite?: number; now?: number }): Source[] {
  const { limit, recent = false, perSite = 2, now = Date.now() } = options;
  const pages = new Map<string, Source & { found: number }>();
  for (const hits of lists) hits.forEach((hit, i) => {
    const key = canonical(hit.url);
    const known = pages.get(key);
    // Several searches that agree on a page speak for it, and so does a place near the top.
    if (known) known.found += 1 / (i + 2);
    else pages.set(key, { ...hit, found: 1 / (i + 2) });
  });
  const all = [...pages.values()];
  const relevance = lexicalScores(all.map((h) => `${h.title} ${h.title} ${h.snippet}`), question);
  const top = Math.max(...relevance, 1e-9);
  const scored = all.map((hit, i) => ({
    hit, bag: new Set(words(hit.snippet)),
    score: relevance[i]! / top + hit.found + .5 * TRUST[kindOf(hit.url)] + (recent ? .8 : .15) * freshness(hit.published_at, now),
  })).sort((a, b) => b.score - a.score);
  const kept: typeof scored = [];
  const sites = new Map<string, number>();
  for (const item of scored) {
    if (kept.length === limit) break;
    const site = hostOf(item.hit.url);
    if ((sites.get(site) ?? 0) >= perSite || kept.some((k) => item.bag.size > 25 && overlap(k.bag, item.bag) > .9)) continue;
    sites.set(site, (sites.get(site) ?? 0) + 1);
    kept.push(item);
  }
  return kept.map(({ hit: { found: _, ...source } }) => ({ ...source, kind: kindOf(source.url) }));
}
