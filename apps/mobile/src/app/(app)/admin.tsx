import { router, useLocalSearchParams } from 'expo-router';
import type { ComponentType } from 'react';
import { View } from 'react-native';
import type { Role } from '@whsto/core';
import { ADMIN_SECTIONS, sectionsFor, type OwnScreen } from '@whsto/core/admin';
import { useProfile } from '@whsto/core/react';
import { Limits, Models, Overview, People, Trail } from '@/components/admin';
import { section } from '@/components/admin-view';
import { Empty, Forward, Item, QueryView, Screen, Txt } from '@/components/ui';
import { useUi } from '@/lib/preferences';

type Body = ComponentType<{ role: Role }>;
const OWN: Record<OwnScreen, () => React.ReactNode> = { overview: Overview, people: People, models: Models, limits: Limits, trail: Trail };
const BODIES = Object.fromEntries(ADMIN_SECTIONS.flatMap(({ items }) => items.map((s): [string, Body] => [s.id, s.view ? section(s.view) : OWN[s.id]])));

/** The list of sections, or one of them. Hides what a person cannot do; the server decides again on every request. */
export default function Admin() {
  const { t } = useUi();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const profile = useProfile();
  const groups = profile.data ? sectionsFor(profile.data.role) : [];
  const now = groups.flatMap((g) => g.items).find((s) => s.id === tab);
  const Body = now ? BODIES[now.id] : undefined;
  return (
    <Screen back title={now ? t(`admin.section.${now.id}`) : t('nav.admin')}>
      <QueryView query={profile}>
        {({ role }) => !groups.length ? <Empty title={t('admin.no_access')} /> : Body ? <Body role={role} /> : groups.map((g) => (
          <View key={g.group}>
            <Txt c="muted" accessibilityRole="header">{t(`admin.group.${g.group}`)}</Txt>
            {g.items.map((s, i) => (
              <Item key={s.id} last={i === g.items.length - 1} label={t(`admin.section.${s.id}`)} onPress={() => router.push({ pathname: '/admin', params: { tab: s.id } })}>
                <Txt style={{ flex: 1 }}>{t(`admin.section.${s.id}`)}</Txt><Forward />
              </Item>
            ))}
          </View>
        ))}
      </QueryView>
    </Screen>
  );
}
