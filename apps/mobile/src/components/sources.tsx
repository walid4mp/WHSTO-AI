import { Linking, View } from 'react-native';
import { formatDate, radius, type Source } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { Txt } from './ui';
import { Tap } from './tap';

const host = (url: string) => /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(url)?.[1] ?? '';
export function Sources({ sources }: { sources: Source[] }) {
  const { p, t, locale } = useUi();
  return (
    <View style={{ gap: 8 }}>
      <Txt w={600} c="muted">{t('chat.sources')}</Txt>
      {sources.filter((s) => host(s.url)).map((s, i) => (
        <Tap key={s.url} accessibilityRole="link" onPress={() => void Linking.openURL(s.url)} style={{ padding: 12, borderRadius: radius.md, backgroundColor: p.surface, gap: 2 }}>
          <Txt w={500} numberOfLines={2} style={{ fontSize: 15 }}>{`[${i + 1}] ${s.title}`}</Txt>
          <Txt v="caption" c="muted">{host(s.url)}</Txt>
          <Txt v="caption" c="muted">{s.published_at ? formatDate(s.published_at, locale) : t('search.no_date')}</Txt>
        </Tap>
      ))}
    </View>
  );
}
