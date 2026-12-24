'use client';
import { formatDate, type Source } from '@whsto/core';
import { usePreferences } from '@/lib/preferences';

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
export function Sources({ sources }: { sources: Source[] }) {
  const { t, locale } = usePreferences();
  return (
    <section aria-label={t('chat.sources')} className="form" style={{ gap: 8 }}>
      <h3 className="muted">{t('chat.sources')}</h3>
      <ol className="sources" style={{ paddingInlineStart: 0, listStyle: 'none' }}>
        {sources.map((s, i) => (
          <li key={s.url}>
            <a className="source" href={s.url} target="_blank" rel="noopener noreferrer nofollow">
              <b className="truncate" dir="auto">{`[${i + 1}] ${s.title}`}</b>
              <small dir="ltr" className="truncate">{host(s.url)}</small>
              <small>{s.published_at ? formatDate(s.published_at, locale) : t('search.no_date')}</small>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
