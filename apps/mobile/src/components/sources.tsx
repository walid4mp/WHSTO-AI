import { Linking, View } from 'react-native';
import { formatDate, radius, type Source } from '@whsto/core';
import { useUi } from '@/lib/preferences';
import { Txt } from './ui';
import { Tap } from './tap';

const host = (url: string) => /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(url)?.[1] ?? '';
export function Sources({ sources }: { sources: Source[] }) {
  const { p, t, locale, join } = useUi();
  return (
    <View style={{ gap: 8 }}>
      <Txt w={600} c="muted">{t('chat.sources')}</Txt>
      {sources.map((s, i) => {
        const about = join(...[s.kind ? t(`source.${s.kind}`) : '', s.kind === 'file' ? '' : s.published_at ? formatDate(s.published_at, locale) : t('search.no_date')].filter(Boolean));
        const inside = (
          <>
            <Txt w={500} numberOfLines={2} style={{ fontSize: 15 }}>{`[${i + 1}] ${s.title}`}</Txt>
            {host(s.url) ? <Txt v="caption" c="muted">{host(s.url)}</Txt> : null}
            <Txt v="caption" c="muted">{about}</Txt>
            {s.cited === undefined ? null : <Txt v="caption" w={s.cited ? 500 : 400} c={s.cited ? 'text' : 'muted'}>{t(s.cited ? 'search.cited' : 'search.not_cited')}</Txt>}
          </>
        );
        const style = { padding: 12, borderRadius: radius.md, backgroundColor: p.surface, gap: 2 };
        // A file has no address of its own; it opens from the Files screen.
        return host(s.url) ? <Tap key={s.url} accessibilityRole="link" onPress={() => void Linking.openURL(s.url)} style={style}>{inside}</Tap> : <View key={s.url} style={style}>{inside}</View>;
      })}
    </View>
  );
}
