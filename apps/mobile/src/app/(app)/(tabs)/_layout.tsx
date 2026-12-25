import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActions, useFeature } from '@whsto/core/react';
import { House, LayoutGrid, ListTodo, MessageSquare, Mic } from '@/components/icons';
import { fontFor } from '@/components/ui';
import { useUi } from '@/lib/preferences';

const TABS = [
  { name: 'home', label: 'nav.home', icon: House },
  { name: 'chats', label: 'nav.chats', icon: MessageSquare },
  { name: 'voice', label: 'nav.voice', icon: Mic },
  { name: 'tasks', label: 'nav.tasks', icon: ListTodo },
  { name: 'menu', label: 'nav.menu', icon: LayoutGrid },
] as const;

export default function TabsLayout() {
  const { p, t } = useUi();
  const insets = useSafeAreaInsets();
  const { items } = useActions('pending');
  const voice = useFeature()('voice');
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: p.violet, tabBarInactiveTintColor: p.muted, sceneStyle: { backgroundColor: p.bg },
      tabBarStyle: { backgroundColor: p.surface, borderTopWidth: 0, elevation: 0, height: 64 + insets.bottom, paddingTop: 4 }, tabBarBadgeStyle: { backgroundColor: p.gold, color: p.onAccent },
      tabBarLabelStyle: { fontFamily: fontFor(t('nav.home'), 500), fontSize: 12, lineHeight: 20 },
    }}>
      {TABS.map(({ name, label, icon: Icon }) => (
        <Tabs.Screen key={name} name={name} options={{
          title: t(label), tabBarIcon: ({ color }) => <Icon size={22} color={String(color)} />,
          ...(name === 'voice' && !voice ? { href: null } : {}),
          ...(name === 'menu' && items.length ? { tabBarBadge: items.length } : {}),
        }} />
      ))}
    </Tabs>
  );
}
