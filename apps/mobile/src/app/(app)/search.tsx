import { useState } from 'react';
import { View } from 'react-native';
import { DEEP_SEARCHES, DEPTHS, formatTime, PERIODS, type Depth, type Period } from '@whsto/core';
import { useCapabilities, useTextStream, useUsage } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { AttachmentList, useAttachments } from '@/components/composer';
import { Check, Copy, Paperclip } from '@/components/icons';
import { Markdown } from '@/components/markdown';
import { Sources } from '@/components/sources';
import { Btn, Choice, Empty, ErrorState, Input, Screen, Surface, Txt, useCopy } from '@/components/ui';
import { pickFiles } from '@/lib/pick';
import { gated } from '@/components/platform';
import { useUi } from '@/lib/preferences';

function Search() {
  const { p, t, locale } = useUi();
  const { data: can } = useCapabilities();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState<Depth>('fast');
  const [period, setPeriod] = useState<Period>('any');
  const files = useAttachments();
  const allowance = useUsage().data?.rows.find((r) => r.kind === 'search')?.day;
  const [searched, setSearched] = useState<Date | null>(null);
  const answer = useTextStream('/v1/search');
  const ready = query.trim().length >= 2 && !files.uploading;
  const run = () => {
    if (!ready || answer.busy) return;
    setSearched(new Date());
    void answer.start({ query: query.trim(), depth, period, attachment_ids: files.ready.slice(0, 5).map((f) => f.id), locale });
  };
  if (can && !can.search) return <Screen back title={t('search.title')}><Empty title={t('search.unavailable_title')} body={t('search.unavailable_body')} /></Screen>;
  return (
    <Screen back title={t('search.title')} body={t('search.body')}>
      <Input placeholder={t('search.placeholder')} maxLength={2000} returnKeyType="search" value={query} onChangeText={setQuery} onSubmitEditing={run} />
      <Choice label={t('search.depth')} value={depth} onChange={setDepth} options={DEPTHS.map((value) => ({ value, label: t(`search.${value}`) }))} />
      <Choice label={t('search.period')} value={period} onChange={setPeriod} options={PERIODS.map((value) => ({ value, label: t(`search.period_${value}`) }))} />
      <AttachmentList files={files} />
      <Btn icon={Paperclip} title={t('chat.attach')} onPress={() => void files.add(pickFiles())} />
      <Txt v="caption" c="muted">{t(`search.${depth}_hint`, { n: DEEP_SEARCHES })}{allowance ? ` ${t('search.left', { n: Math.max(0, allowance.limit - allowance.used) })}.` : ''}</Txt>
      {answer.busy ? <Btn title={t('common.stop')} onPress={answer.stop} /> : <Btn variant="primary" title={t('nav.search')} disabled={!ready} onPress={run} />}
      {answer.error ? <ErrorState error={answer.error} retry={run} /> : null}
      {answer.busy && !answer.text ? <ThinkingArc label={t('chat.searching')} /> : null}
      {answer.steps.length > 1 ? (
        <View accessibilityLabel={t('search.progress')} accessibilityLiveRegion="polite" style={{ gap: 10 }}>
          {answer.steps.map((s, i) => {
            const now = answer.busy && i === answer.steps.length - 1;
            return (
              <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                {now ? <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: p.violet }} /> : <Check size={18} color={p.violet} />}
                <View style={{ flex: 1 }}><Txt w={now ? 500 : 400} c={now ? 'text' : 'muted'}>{t(`search.step_${s.step}`)}</Txt>{s.details.length ? <Txt v="caption" c="muted">{s.details.join(locale === 'ar' ? '، ' : ', ')}</Txt> : null}</View>
              </View>
            );
          })}
        </View>
      ) : null}
      {answer.sources?.length === 0 ? <Empty title={t('search.empty')} /> : null}
      {answer.text ? (
        <View style={{ gap: 12 }}>
          <Txt v="lead" w={600}>{t('search.summary')}</Txt>
          {searched ? <Txt v="caption" c="muted">{t('search.searched_at', { time: formatTime(searched, locale) })}</Txt> : null}
          <Markdown text={answer.text} />
          {!answer.busy ? <Btn icon={Copy} title={t('common.copy')} onPress={() => copy(answer.text)} /> : null}
        </View>
      ) : null}
      {answer.check ? (
        <Surface>
          <Txt w={600}>{answer.check.doubts.length ? t('search.check_doubts') : t('search.check_ok', { n: answer.check.claims })}</Txt>
          {answer.check.doubts.map((d, i) => <View key={i}><Txt>{d.claim}</Txt><Txt v="caption" c="muted">{d.reason}</Txt></View>)}
          <Txt v="caption" c="muted">{t('search.check_hint')}</Txt>
        </Surface>
      ) : null}
      {answer.sources?.length ? <Sources sources={answer.sources} /> : null}
    </Screen>
  );
}

export default gated('search', Search);
