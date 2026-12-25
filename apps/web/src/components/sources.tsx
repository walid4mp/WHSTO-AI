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
        {sources.map((s, i) => {
          const inside = (
            <>
              <b className="truncate" dir="auto">{`[${i + 1}] ${s.title}`}</b>
              {s.kind === 'file' ? null : <small dir="ltr" className="truncate">{host(s.url)}</small>}
              <small>{[s.kind ? t(`source.${s.kind}`) : '', s.kind === 'file' ? '' : s.published_at ? formatDate(s.published_at, locale) : t('search.no_date')].filter(Boolean).join(locale === 'ar' ? '، ' : ', ')}</small>
              {s.cited === undefined ? null : <small className={s.cited ? 'cited' : undefined}>{t(s.cited ? 'search.cited' : 'search.not_cited')}</small>}
            </>
          );
          // A file has no address of its own; it opens from the Files page.
          return <li key={s.url}>{/^https?:/.test(s.url) ? <a className="source" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{inside}</a> : <div className="source">{inside}</div>}</li>;
        })}
      </ol>
    </section>
  );
}
