import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { useRemindersStore, type ScheduledReminder } from '../store/reminders';
import { useSettingsStore } from '../store/settings';

const ANDROID_CHANNEL_ID = 'transit-alerts';
let initialized = false;

/**
 * Configure foreground notification presentation and Android channel once.
 * Uses local scheduled notifications only (no remote push-token dependency).
 */
export function initNotifications(): void {
  if (initialized || Platform.OS === 'web') return;
  initialized = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Bus Arrival Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#3FC98F',
      sound: 'default',
    }).catch(() => undefined);
  }
}

export async function getNotificationPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (Platform.OS === 'web') return 'denied';
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted || res.status === 'granted') return 'granted';
    if (res.status === 'denied' && !res.canAskAgain) return 'denied';
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  initNotifications();
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.status === 'granted') {
      useSettingsStore.getState().setNotificationsEnabled(true);
      return true;
    }
    const asked = await Notifications.requestPermissionsAsync();
    const ok = Boolean(asked.granted || asked.status === 'granted');
    useSettingsStore.getState().setNotificationsEnabled(ok);
    return ok;
  } catch {
    return false;
  }
}

export interface ScheduleReminderInput {
  key: string;
  routeLabel: string;
  stopName: string;
  etaEpoch: number;
  targetUrl: string;
  leadMinutes?: number;
}

/**
 * Schedule a real local notification `leadMinutes` before a bus's ETA
 * (or 2 seconds from now if the bus is already within the lead window).
 */
export async function scheduleArrivalReminder(
  input: ScheduleReminderInput,
): Promise<ScheduledReminder | null> {
  const granted = await ensureNotificationPermission();
  if (!granted) return null;

  const store = useRemindersStore.getState();
  const existing = store.reminders.find((r) => r.key === input.key);
  if (existing) {
    await Notifications.cancelScheduledNotificationAsync(existing.notificationId).catch(() => undefined);
  }

  const leadMin = input.leadMinutes ?? useSettingsStore.getState().reminderLeadMin;
  const nowSec = Math.floor(Date.now() / 1000);
  const desiredFire = input.etaEpoch - leadMin * 60;
  const fireAt = desiredFire > nowSec + 5 ? desiredFire : nowSec + 2;

  const etaClock = new Date(input.etaEpoch * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const minsAway = Math.max(0, Math.round((input.etaEpoch - fireAt) / 60));

  const title = `${input.routeLabel} arriving soon`;
  const body =
    minsAway > 0
      ? `ETA ${etaClock} at ${input.stopName} (about ${minsAway} min away)`
      : `ETA ${etaClock} at ${input.stopName} — head to your stop now`;

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      data: { url: input.targetUrl },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: fireAt * 1000,
      channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
    },
  });

  const item: ScheduledReminder = {
    key: input.key,
    notificationId,
    title,
    body,
    fireAt,
    etaEpoch: input.etaEpoch,
    targetUrl: input.targetUrl,
  };
  store.upsertReminder(item);
  return item;
}

export async function cancelArrivalReminder(key: string): Promise<void> {
  const store = useRemindersStore.getState();
  const existing = store.reminders.find((r) => r.key === key);
  if (existing && Platform.OS !== 'web') {
    await Notifications.cancelScheduledNotificationAsync(existing.notificationId).catch(() => undefined);
  }
  store.removeReminder(key);
}

export async function cancelAllReminders(): Promise<void> {
  if (Platform.OS !== 'web') {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  }
  useRemindersStore.getState().clearAll();
}

export const TWO_HOURLY_DIGEST_SECONDS = 7200;

function pickDigestCopy(): { title: string; body: string; url: string } {
  const { homeStop, workStop } = useSettingsStore.getState();
  const candidates: { title: string; body: string; url: string }[] = [
    {
      title: 'Check live bus positions on Yatriq',
      body: 'Heading out soon? Open the live map to see active buses and next-stop ETAs around you.',
      url: '/(tabs)',
    },
    {
      title: 'Plan your next trip in seconds',
      body: 'Compare upcoming departures and live corridor arrivals in Journey Planner before stepping out.',
      url: '/journey',
    },
    {
      title: 'Set an arrival bell before you board',
      body: 'Tap the bell icon on any live bus or stop board to get alerted minutes before arrival.',
      url: '/(tabs)/alerts',
    },
  ];

  if (homeStop) {
    candidates.push({
      title: `Departures from ${homeStop.name}`,
      body: `Tap to view live buses and upcoming scheduled departures at ${homeStop.name}.`,
      url: `/stop/${homeStop.id}`,
    });
  }
  if (workStop) {
    candidates.push({
      title: `Commute check · ${workStop.name}`,
      body: `Ready to head toward ${workStop.name}? Check live corridor timings and ETAs now.`,
      url: `/stop/${workStop.id}`,
    });
  }

  return candidates[Math.floor(Math.random() * candidates.length)] ?? candidates[0]!;
}

/**
 * Schedules or cancels the recurring 2-hourly local commute check-in alert.
 * Uses only honest prompts (no fabricated bus ETAs) referencing the rider's
 * saved places when configured.
 */
export async function syncAutoDigestNotification(forceReschedule = false): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  initNotifications();

  const { notificationsEnabled, autoDigestEnabled, autoDigestNotificationId, setAutoDigestNotificationId } =
    useSettingsStore.getState();

  if (!notificationsEnabled || !autoDigestEnabled) {
    if (autoDigestNotificationId) {
      await Notifications.cancelScheduledNotificationAsync(autoDigestNotificationId).catch(() => undefined);
      setAutoDigestNotificationId(null);
    }
    return false;
  }

  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm || (!perm.granted && perm.status !== 'granted')) {
    return false;
  }

  if (autoDigestNotificationId && !forceReschedule) {
    return true;
  }

  if (autoDigestNotificationId) {
    await Notifications.cancelScheduledNotificationAsync(autoDigestNotificationId).catch(() => undefined);
  }

  const copy = pickDigestCopy();
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: copy.title,
      body: copy.body,
      sound: true,
      data: { url: copy.url },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: TWO_HOURLY_DIGEST_SECONDS,
      repeats: true,
      channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
    },
  });
  setAutoDigestNotificationId(id);
  return true;
}

export async function sendTestNotification(): Promise<boolean> {
  const granted = await ensureNotificationPermission();
  if (!granted) return false;
  await syncAutoDigestNotification(true);

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Yatriq bus reminders active',
      body: 'You will receive bus arrival alerts and 2-hourly commute check-ins on this device.',
      sound: true,
      data: { url: '/(tabs)/alerts' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 1,
      repeats: false,
      channelId: Platform.OS === 'android' ? ANDROID_CHANNEL_ID : undefined,
    },
  });
  return true;
}

