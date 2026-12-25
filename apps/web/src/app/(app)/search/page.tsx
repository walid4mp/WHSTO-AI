'use client';
import { Check, Copy, Search } from 'lucide-react';
import { useState } from 'react';
import { DEEP_SEARCHES, DEPTHS, formatTime, PERIODS, type Depth, type Period } from '@whsto/core';
import { useCapabilities, useTextStream, useUsage } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { AttachButton, AttachmentList, useAttachments, useDrop } from '@/components/composer';
import { Prose } from '@/components/prose';
import { Sources } from '@/components/sources';
import { Button, Empty, ErrorState, Field, IconButton, PageHeader, Segmented, useCopy } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function SearchPage() {
  const { t, locale } = usePreferences();
  const { data: can } = useCapabilities();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState<Depth>('fast');
  const [period, setPeriod] = useState<Period>('any');
  const files = useAttachments();
  const drop = useDrop((list) => void files.add(list));
  const allowance = useUsage().data?.rows.find((r) => r.kind === 'search')?.day;
  const [searched, setSearched] = useState<Date | null>(null);
  const answer = useTextStream('/v1/search');
  const run = () => {
    setSearched(new Date());
    void answer.start({ query: query.trim(), depth, period, attachment_ids: files.ready.slice(0, 5).map((f) => f.id), locale });
  };
  if (can && !can.search) return <div className="content"><PageHeader title={t('search.title')} /><Empty title={t('search.unavailable_title')} body={t('search.unavailable_body')} /></div>;
  return (
    <div className="content" {...drop}>
      <PageHeader title={t('search.title')} body={t('search.body')} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <div className="search-field grow">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" dir={query ? 'auto' : undefined} required minLength={2} maxLength={2000} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {answer.busy ? <Button onClick={answer.stop}>{t('common.stop')}</Button> : <Button variant="primary" type="submit" disabled={!can || files.uploading}>{t('nav.search')}</Button>}
      </form>
      <div className="form">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Segmented label={t('search.depth')} value={depth} onChange={setDepth} options={DEPTHS.map((value) => ({ value, label: t(`search.${value}`) }))} />
          <Field label={t('search.period')}>
            <select className="input" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>{PERIODS.map((x) => <option key={x} value={x}>{t(`search.period_${x}`)}</option>)}</select>
          </Field>
          <AttachButton files={files} />
        </div>
        <AttachmentList files={files} />
        <p className="muted">{t(`search.${depth}_hint`, { n: DEEP_SEARCHES })}{allowance ? ` ${t('search.left', { n: Math.max(0, allowance.limit - allowance.used) })}.` : ''}</p>
      </div>
      {answer.error ? <ErrorState error={answer.error} retry={run} /> : null}
      {answer.busy && !answer.text ? <ThinkingArc label={t('chat.searching')} /> : null}
      {answer.steps.length > 1 ? (
        <ol className="steps" aria-label={t('search.progress')} aria-live="polite">
          {answer.steps.map((s, i) => {
            const now = answer.busy && i === answer.steps.length - 1;
            return (
              <li key={i} data-now={now || undefined}>
                {now ? <span className="spinner" aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{t(`search.step_${s.step}`)}
                {s.details.length ? <small dir="auto">{s.details.join(locale === 'ar' ? '، ' : ', ')}</small> : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {answer.sources?.length === 0 ? <Empty title={t('search.empty')} /> : null}
      {answer.text ? (
        <section className="answer">
          <div className="section-head"><h2>{t('search.summary')}</h2>{searched ? <span className="tag">{t('search.searched_at', { time: formatTime(searched, locale) })}</span> : null}</div>
          <Prose text={answer.text} />
          {!answer.busy ? <div className="answer-tools"><IconButton label={t('common.copy')} icon={Copy} size={18} onClick={() => copy(answer.text)} /></div> : null}
        </section>
      ) : null}
      {answer.check ? (
        <section className={answer.check.doubts.length ? 'doubts' : undefined}>
          {answer.check.doubts.length ? <><h3>{t('search.check_doubts')}</h3><ul>{answer.check.doubts.map((d, i) => <li key={i} dir="auto">{d.claim}<br /><span className="muted">{d.reason}</span></li>)}</ul></> : <p>{t('search.check_ok', { n: answer.check.claims })}</p>}
          <p className="muted">{t('search.check_hint')}</p>
        </section>
      ) : null}
      {answer.sources?.length ? <Sources sources={answer.sources} /> : null}
    </div>
  );
}
