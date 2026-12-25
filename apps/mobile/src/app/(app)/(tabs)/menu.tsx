import { router, type Href } from 'expo-router';
import { may, type MessageKey } from '@whsto/core';
import { useActions, useProfile } from '@whsto/core/react';
import { Activity, AlarmClock, Brain, CodeXml, Eye, Files, Gem, Globe, PenLine, Settings, ShieldCheck, ShieldUser, Shirt, WandSparkles } from '@/components/icons';
import { Count, Forward, Item, Screen, Txt, type Icon } from '@/components/ui';
import { useUi } from '@/lib/preferences';
import { View } from 'react-native';

const ITEMS: { href: Href; label: MessageKey; icon: Icon }[] = [
  { href: '/vision', label: 'nav.vision', icon: Eye }, { href: '/files', label: 'nav.files', icon: Files }, { href: '/studio', label: 'nav.studio', icon: PenLine },
  { href: '/create', label: 'nav.create', icon: WandSparkles }, { href: '/search', label: 'nav.search', icon: Globe }, { href: '/code', label: 'nav.code', icon: CodeXml }, { href: '/reminders', label: 'nav.reminders', icon: AlarmClock }, { href: '/actions', label: 'nav.actions', icon: ShieldCheck },
  { href: '/memory', label: 'nav.memory', icon: Brain }, { href: '/character', label: 'nav.character', icon: Shirt }, { href: '/plans', label: 'nav.plans', icon: Gem }, { href: '/usage', label: 'nav.usage', icon: Activity }, { href: '/settings', label: 'nav.settings', icon: Settings },
];
const ADMIN: (typeof ITEMS)[number] = { href: '/admin', label: 'nav.admin', icon: ShieldUser };
export default function Menu() {
  const { p, t } = useUi();
  const { items } = useActions('pending');
  const entries = may(useProfile().data?.role, 'overview') ? [...ITEMS, ADMIN] : ITEMS;
  return (
    <Screen title={t('nav.menu')}>
      <View>
        {entries.map((x, i) => (
          <Item key={x.label} last={i === entries.length - 1} onPress={() => router.push(x.href)} label={t(x.label)}>
            <x.icon size={21} color={p.violet} /><Txt style={{ flex: 1 }}>{t(x.label)}</Txt>{x.href === '/actions' ? <Count n={items.length} /> : null}<Forward />
          </Item>
        ))}
      </View>
    </Screen>
  );
}
