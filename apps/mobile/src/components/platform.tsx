import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ComponentType } from 'react';
import { Linking, View } from 'react-native';
import { radius, textIn, type Feature } from '@whsto/core';
import { useAppInfo, useFeature } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { X } from './icons';
import { Empty, IconBtn, LinkText, Screen, Txt } from './ui';

export function Off({ feature }: { feature: Feature }) {
  const { t } = useUi();
  return <Empty title={t('feature.off_title', { name: t(`feature.${feature}`) })} body={t('feature.off_body')} />;
}
/** A screen that is nothing without a feature shows a notice while an administrator has it switched off. */
export const gated = (feature: Feature, Page: ComponentType) => function Gated() {
  return useFeature()(feature) ? <Page /> : <Screen back><Off feature={feature} /></Screen>;
};

const HIDDEN = 'whsto.news-hidden';
/** What the administrators want everybody to read. Each stays hidden on this phone once it is closed. */
export function News() {
  const { p, t, locale } = useUi();
  const list = useAppInfo().data?.announcements ?? [];
  const [hidden, setHidden] = useState<string[] | null>(null);
  useEffect(() => { void AsyncStorage.getItem(HIDDEN).catch(() => null).then((x) => setHidden((x ?? '').split(','))); }, []);
  if (!hidden) return null;
  const hide = (id: string) => {
    const next = [...hidden, id].slice(-30);
    void AsyncStorage.setItem(HIDDEN, next.join());
    setHidden(next);
  };
  return list.filter((a) => !hidden.includes(a.id)).map((a) => {
    const body = textIn(a.body, locale);
    return (
      <View key={a.id} style={{ flexDirection: 'row', gap: 8, paddingVertical: 10, paddingStart: 14, borderRadius: radius.md, backgroundColor: a.tone === 'warning' ? `${p.gold}38` : `${p.violet}38` }}>
        <View style={{ flex: 1, gap: 2 }}><Txt w={600}>{textIn(a.title, locale)}</Txt>{body ? <Txt>{body}</Txt> : null}
          {a.link ? <LinkText title={t('common.open')} onPress={() => (a.link!.startsWith('/') ? router.push(a.link as Href) : void Linking.openURL(a.link!))} /> : null}</View>
        <IconBtn icon={X} label={t('news.hide')} onPress={() => hide(a.id)} />
      </View>
    );
  });
}
