import { useState } from 'react';
import { View } from 'react-native';
import { formatTime } from '@whsto/core';
import { useCapabilities, useTextStream } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { Copy } from '@/components/icons';
import { Markdown } from '@/components/markdown';
import { Sources } from '@/components/sources';
import { Btn, Empty, ErrorState, Input, Screen, Txt, useCopy } from '@/components/ui';
import { useUi } from '@/lib/preferences';

export default function Search() {
  const { t, locale } = useUi();
  const { data: can } = useCapabilities();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<Date | null>(null);
  const answer = useTextStream('/v1/search');
  const ready = query.trim().length >= 2;
  const run = () => {
    if (!ready || answer.busy) return;
    setSearched(new Date());
    void answer.start({ query: query.trim(), locale });
  };
  if (can && !can.search) return <Screen back title={t('search.title')}><Empty title={t('search.unavailable_title')} body={t('search.unavailable_body')} /></Screen>;
  return (
    <Screen back title={t('search.title')} body={t('search.body')}>
      <Input placeholder={t('search.placeholder')} maxLength={400} returnKeyType="search" value={query} onChangeText={setQuery} onSubmitEditing={run} />
      {answer.busy ? <Btn title={t('common.stop')} onPress={answer.stop} /> : <Btn variant="primary" title={t('nav.search')} disabled={!ready} onPress={run} />}
      {answer.error ? <ErrorState error={answer.error} retry={run} /> : null}
      {answer.busy && !answer.text ? <ThinkingArc label={t('chat.searching')} /> : null}
      {answer.sources?.length === 0 ? <Empty title={t('search.empty')} /> : null}
      {answer.text ? (
        <View style={{ gap: 12 }}>
          <Txt v="lead" w={600}>{t('search.summary')}</Txt>
          {searched ? <Txt v="caption" c="muted">{t('search.searched_at', { time: formatTime(searched, locale) })}</Txt> : null}
          <Markdown text={answer.text} />
          {!answer.busy ? <Btn icon={Copy} title={t('common.copy')} onPress={() => copy(answer.text)} /> : null}
        </View>
      ) : null}
      {answer.sources?.length ? <Sources sources={answer.sources} /> : null}
    </Screen>
  );
}
