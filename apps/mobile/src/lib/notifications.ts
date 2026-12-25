import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import type { Api, Reminder } from '@whsto/core';
import { useApi, useReminders } from '@whsto/core/react';

const CHANNEL = 'reminders';
const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
/** With an EAS project the server sends reminders; without one, the phone schedules them itself. */
const usesPush = Boolean(projectId) && Device.isDevice;
let registered: string | null = null;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

async function registerPush(api: Api) {
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId! });
  await api.post('/v1/push-tokens', { token, platform: Platform.OS });
  registered = token;
}
/** Call before signing out, so this phone stops receiving the account's reminders. */
export async function forgetDevice(api: Api) {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (registered) await api.del('/v1/push-tokens', { token: registered }).catch(() => {});
  registered = null;
}

type Trigger = Notifications.SchedulableNotificationTriggerInput;
/** The device-side triggers for one reminder. Exported for tests. */
export function triggersFor(reminder: Pick<Reminder, 'remind_at' | 'recurrence'>, now = new Date()): Trigger[] {
  const T = Notifications.SchedulableTriggerInputTypes;
  const at = new Date(reminder.remind_at);
  const time = { hour: at.getHours(), minute: at.getMinutes(), channelId: CHANNEL };
  // Repeating triggers cannot start later, so a series that begins further away gets its first alert only.
  // Opening the app after that schedules the repeats.
  const day = 86_400_000;
  const period = { none: 0, daily: day, weekdays: 3 * day, weekly: 7 * day, monthly: 31 * day, yearly: 366 * day }[reminder.recurrence];
  if (at.getTime() - now.getTime() > period) return [{ type: T.DATE, date: at, channelId: CHANNEL }];
  switch (reminder.recurrence) {
    case 'none': return [];
    case 'daily': return [{ type: T.DAILY, ...time }];
    case 'weekdays': return [2, 3, 4, 5, 6].map((weekday) => ({ type: T.WEEKLY, weekday, ...time }));
    case 'weekly': return [{ type: T.WEEKLY, weekday: at.getDay() + 1, ...time }];
    case 'monthly': return [{ type: T.MONTHLY, day: at.getDate(), ...time }];
    case 'yearly': return [{ type: T.YEARLY, month: at.getMonth(), day: at.getDate(), ...time }];
  }
}

let queue = Promise.resolve();
/** iOS keeps at most 64 pending notifications, so the nearest reminders go first. */
function schedule(reminders: Reminder[], enabled: boolean) {
  queue = queue.then(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) return;
    const list = reminders.filter((r) => r.status === 'active').sort((a, b) => a.remind_at.localeCompare(b.remind_at))
      .flatMap((r) => triggersFor(r).map((trigger) => ({ r, trigger }))).slice(0, 60);
    for (const { r, trigger } of list) {
      await Notifications.scheduleNotificationAsync({ content: { title: r.title, data: { url: '/reminders' }, sound: true }, trigger });
    }
  }).catch(() => {});
}

export function useNotificationPermission() {
  const [status, setStatus] = useState<'granted' | 'denied' | 'undetermined' | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') void Notifications.getPermissionsAsync().then((p) => setStatus(p.status));
  }, []);
  const request = async () => setStatus((await Notifications.requestPermissionsAsync()).status);
  return { status, request };
}

export function useReminderDelivery(enabled: boolean | undefined, channelName: string, permission: string | null) {
  const api = useApi();
  const { data: reminders } = useReminders();
  const granted = permission === 'granted';
  useEffect(() => {
    if (Platform.OS === 'android') void Notifications.setNotificationChannelAsync(CHANNEL, { name: channelName, importance: Notifications.AndroidImportance.HIGH });
  }, [channelName]);
  useEffect(() => {
    if (usesPush && granted) registerPush(api).catch(() => {});
  }, [api, granted]);
  useEffect(() => {
    if (Platform.OS !== 'web' && !usesPush && granted && reminders && enabled !== undefined) schedule(reminders, enabled);
  }, [reminders, enabled, granted]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const tapped = Notifications.addNotificationResponseReceivedListener(({ notification }) => {
      const url = notification.request.content.data?.url;
      if (typeof url !== 'string') router.push('/notifications');
      else if (url.startsWith('/')) router.push(url as Href);
      else if (url.startsWith('https://')) void Linking.openURL(url);
    });
    return () => tapped.remove();
  }, []);
}
