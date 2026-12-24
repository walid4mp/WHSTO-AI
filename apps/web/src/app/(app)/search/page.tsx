'use client';
import { Copy, Search } from 'lucide-react';
import { useState } from 'react';
import { formatTime } from '@whsto/core';
import { useCapabilities, useTextStream } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { Prose } from '@/components/prose';
import { Sources } from '@/components/sources';
import { Button, Empty, ErrorState, IconButton, PageHeader, useCopy } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function SearchPage() {
  const { t, locale } = usePreferences();
  const { data: can } = useCapabilities();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<Date | null>(null);
  const answer = useTextStream('/v1/search');
  const run = () => {
    setSearched(new Date());
    void answer.start({ query: query.trim(), locale });
  };
  if (can && !can.search) return <div className="content"><PageHeader title={t('search.title')} /><Empty title={t('search.unavailable_title')} body={t('search.unavailable_body')} /></div>;
  return (
    <div className="content">
      <PageHeader title={t('search.title')} body={t('search.body')} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <div className="search-field grow">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" dir={query ? 'auto' : undefined} required minLength={2} maxLength={400} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {answer.busy ? <Button onClick={answer.stop}>{t('common.stop')}</Button> : <Button variant="primary" type="submit" disabled={!can}>{t('nav.search')}</Button>}
      </form>
      {answer.error ? <ErrorState error={answer.error} retry={run} /> : null}
      {answer.busy && !answer.text ? <ThinkingArc label={t('chat.searching')} /> : null}
      {answer.sources?.length === 0 ? <Empty title={t('search.empty')} /> : null}
      {answer.text ? (
        <section className="answer">
          <div className="section-head"><h2>{t('search.summary')}</h2>{searched ? <span className="tag">{t('search.searched_at', { time: formatTime(searched, locale) })}</span> : null}</div>
          <Prose text={answer.text} />
          {!answer.busy ? <div className="answer-tools"><IconButton label={t('common.copy')} icon={Copy} size={18} onClick={() => copy(answer.text)} /></div> : null}
        </section>
      ) : null}
      {answer.sources?.length ? <Sources sources={answer.sources} /> : null}
    </div>
  );
}
