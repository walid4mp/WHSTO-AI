import { router } from 'expo-router';
import { View } from 'react-native';
import { formatMoment } from '@whsto/core';
import { useActions, useCapabilities, useConversations, useNotifications, useProfile, useReminders, useTasks, useUploadFile, useUsage, type SendInput } from '@whsto/core/react';
import { DayArc } from '@/components/arc';
import { Wordmark } from '@/components/brand';
import { Composer } from '@/components/composer';
import { Bell, CalendarDays, FileText, Globe, GraduationCap, Image, Mail, Plus, Target } from '@/components/icons';
import { News } from '@/components/platform';
import { TaskList } from '@/components/tasks';
import { Btn, Chip, Count, Forward, IconBtn, Item, LinkText, Meter, QueryView, Row, Screen, Skeleton, Surface, Txt, useToast } from '@/components/ui';
import { setPendingChat } from '@/lib/pending-chat';
import { pickFiles, pickImages, type Picked } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

export default function Home() {
  const { p, t, locale, join } = useUi();
  const toast = useToast();
  const { data: profile } = useProfile();
  const { data: can } = useCapabilities();
  const { data: notifications } = useNotifications();
  const tasks = useTasks();
  const reminders = useReminders();
  const chats = useConversations();
  const pending = useActions('pending');
  const usage = useUsage();
  const upload = useUploadFile();

  const start = (input: SendInput) => {
    setPendingChat({ ...input, send: true });
    router.push('/chat');
  };
  const startWith = async (pick: Promise<Picked[]>, content: string) => {
    try {
      const [file] = await pick;
      if (!file) return;
      const attachment = await upload.mutateAsync(file.upload);
      start({ content, attachments: [{ ...attachment, url: file.preview }] });
    } catch (e) {
      toast.error(e);
    }
  };
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? 'home.morning' : hour < 18 ? 'home.afternoon' : 'home.evening');
  const name = profile?.display_name.split(' ')[0];
  const upcoming = (tasks.data ?? []).filter((x) => x.status !== 'done' && x.due_at).sort((a, b) => a.due_at!.localeCompare(b.due_at!)).slice(0, 4);
  const messages = usage.data?.rows.find((r) => r.kind === 'message')?.day;
  const unread = notifications?.some((n) => !n.read_at);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Wordmark /></View>
        <View>
          <IconBtn label={t('notifications.title')} icon={Bell} onPress={() => router.push('/notifications')} />
          {unread ? <View pointerEvents="none" style={{ position: 'absolute', top: 9, end: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: p.gold }} /> : null}
        </View>
        <IconBtn label={t('nav.new_chat')} icon={Plus} onPress={() => router.push('/chat')} />
      </View>
      <News />
      <DayArc tasks={tasks.data ?? []} reminders={reminders.data ?? []} />
      <Txt v="display" accessibilityRole="header">{name ? join(greeting, name) : greeting}</Txt>
      <Composer large placeholder={t('home.placeholder')} onSend={start} />
      {upload.isPending ? <Skeleton rows={1} /> : (
        <Row>
          {can?.vision ? <Chip icon={Image} title={t('suggest.image')} onPress={() => void startWith(pickImages(1), t('vision.describe_prompt'))} /> : null}
          <Chip icon={FileText} title={t('suggest.pdf')} onPress={() => void startWith(pickFiles('application/pdf', false), t('files.summary_prompt'))} />
          <Chip icon={Mail} title={t('suggest.message')} onPress={() => start({ content: t('suggest.message_prompt') })} />
          <Chip icon={CalendarDays} title={t('suggest.day')} onPress={() => start({ content: t('suggest.day_prompt') })} />
          {can?.search ? <Chip icon={Globe} title={t('suggest.research')} onPress={() => router.push('/search')} /> : null}
          <Chip icon={GraduationCap} title={t('suggest.study')} onPress={() => start({ content: t('suggest.study_prompt') })} />
          <Chip icon={Target} title={t('suggest.plan')} onPress={() => router.push('/studio?tool=plan')} />
        </Row>
      )}
      {pending.items.length ? <Surface style={{ paddingVertical: 4 }}><Item last onPress={() => router.push('/actions')}><Count n={pending.items.length} /><Txt style={{ flex: 1 }}>{t('home.pending')}</Txt><Forward /></Item></Surface> : null}
      <View>
        <Heading title={t('home.upcoming')} action={t('common.see_all')} onPress={() => router.push('/tasks')} />
        <QueryView query={tasks} rows={3}>{() => (upcoming.length ? <TaskList tasks={upcoming} /> : <Txt c="muted">{t('home.upcoming_empty')}</Txt>)}</QueryView>
      </View>
      <View>
        <Heading title={t('home.recent')} action={t('common.see_all')} onPress={() => router.push('/chats')} />
        {chats.isPending ? <Skeleton rows={3} /> : chats.items.length ? chats.items.slice(0, 4).map((c, i, list) => (
          <Item key={c.id} last={i === list.length - 1} onPress={() => router.push(`/chat?c=${c.id}`)}>
            <View style={{ flex: 1 }}><Txt numberOfLines={1}>{c.title || t('chat.untitled')}</Txt><Txt v="caption" c="muted">{formatMoment(c.updated_at, locale)}</Txt></View><Forward />
          </Item>
        )) : <Txt c="muted">{t('home.recent_empty')}</Txt>}
      </View>
      {messages ? (
        <View style={{ gap: 8 }}>
          <Txt v="caption" c="muted">{join(t('home.usage_today'), `${t('usage.message')}: ${t('usage.of', { used: messages.used, limit: messages.limit })}`)}</Txt>
          <Meter label={t('usage.message')} {...messages} />
          <Btn variant="plain" title={t('nav.usage')} onPress={() => router.push('/usage')} />
        </View>
      ) : null}
    </Screen>
  );
}
function Heading({ title, action, onPress }: { title: string; action: string; onPress: () => void }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center' }}><Txt v="lead" w={600} accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt><LinkText title={action} onPress={onPress} /></View>;
}
