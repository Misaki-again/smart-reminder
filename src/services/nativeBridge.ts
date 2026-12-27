import * as Calendar from 'expo-calendar';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  CHANNEL_ID, COMPLETE_ACTION, notificationContent, notificationRepairs,
  REMINDER_CATEGORY, SNOOZE_ACTION,
} from '@/services/notificationPlan';
import type { ReminderItem } from '@/types/models';

let notificationHandlerConfigured = false;
let notificationSetup: Promise<void> | undefined;

async function registerActions() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: '待办提醒', importance: Notifications.AndroidImportance.HIGH, sound: 'default',
    });
  }
  const options = { opensAppToForeground: true, isAuthenticationRequired: true };
  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
    { identifier: COMPLETE_ACTION, buttonTitle: '完成', options },
    { identifier: SNOOZE_ACTION, buttonTitle: '延后 15 分钟', options },
  ]);
}

export function configureNotificationsOnce(): void {
  if (notificationHandlerConfigured || Platform.OS === 'web') return;
  notificationHandlerConfigured = true;
  // SDK clients without category support can still schedule a normal notification.
  notificationSetup = registerActions().catch(() => {});
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch {}
}

export async function readNotificationPermission() {
  if (Platform.OS === 'web') return 'web';
  try {
    return (await Notifications.getPermissionsAsync()).status;
  } catch {
    return 'unavailable';
  }
}

export async function getNotificationRepairs(items: ReminderItem[], hideDetails: boolean) {
  if (Platform.OS === 'web') throw new Error('网页预览不支持手机本地通知');
  const granted = await ensureNotificationPermission();
  if (!granted) throw new Error('请先在系统设置中允许通知');
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return notificationRepairs(items, scheduled, hideDetails, new Date());
}

/** Subscribe before reading the cold-start response. A tap may reach both paths. */
export function listenForReminderResponses(onResponse: (response: Notifications.NotificationResponse, defaultAction: string) => void) {
  if (Platform.OS === 'web') return;
  let previous = '';
  function consume(response: Notifications.NotificationResponse | null) {
    if (!response) return;
    const request = response.notification.request;
    if (typeof request.content.data?.reminderId !== 'string') return;
    const key = request.identifier + '/' + response.actionIdentifier;
    if (key === previous) return;
    previous = key;
    onResponse(response, Notifications.DEFAULT_ACTION_IDENTIFIER);
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last?.notification.request.identifier === request.identifier && last.actionIdentifier === response.actionIdentifier) {
        Notifications.clearLastNotificationResponse();
      }
    } catch {}
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(consume);
  try {
    consume(Notifications.getLastNotificationResponse());
  } catch {}
  return () => subscription.remove();
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'granted') return true;
      const res = await window.Notification.requestPermission();
      return res === 'granted';
    }
    return false;
  }

  try {
    configureNotificationsOnce();
    await notificationSetup;
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function scheduleReminderNotification(
  item: ReminderItem, hideDetails = false
): Promise<string | undefined> {
  if (!item.remindAt || item.status !== 'pending') return undefined;
  const targetDate = new Date(item.remindAt);
  if (Number.isNaN(targetDate.getTime()) || targetDate.getTime() <= Date.now() + 2000) {
    return undefined;
  }

  if (Platform.OS === 'web') {
    return undefined;
  }

  const granted = await ensureNotificationPermission();
  if (!granted) return undefined;

  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: notificationContent(item, hideDetails),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: targetDate,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
    });
    return id;
  } catch {
    return undefined;
  }
}

export async function cancelReminderNotification(
  notificationId?: string
): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {}
  try {
    await Notifications.dismissNotificationAsync(notificationId);
  } catch {}
}

export async function sendTestNotification(
  title = '🔔 Smart Reminder · 锁屏提醒测试',
  body = '智能通知推送正常！当有快递、会议或还款到期时，iPhone 会这样准点提醒你。'
): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const granted = await ensureNotificationPermission();
      if (granted) {
        new window.Notification(title, { body });
        return { ok: true, message: '已在浏览器发送桌面系统通知！在 iPhone 真机上将显示为原生锁屏横幅。' };
      }
    }
    return {
      ok: false,
      message: '此浏览器未开放通知权限，未发送测试通知。',
    };
  }

  const granted = await ensureNotificationPermission();
  if (!granted) {
    return {
      ok: false,
      message: '未开启通知权限，请在 iPhone「设置 -> 通知」中允许通知。',
    };
  }

  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: 'default' },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        repeats: false,
      },
    });
    return { ok: true, message: '测试通知已发出，2 秒后将在手机顶部弹出！' };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : '发送测试通知失败',
    };
  }
}

function downloadIcsOnWeb(item: ReminderItem): boolean {
  if (typeof document === 'undefined') return false;
  const start = item.remindAt ? new Date(item.remindAt) : new Date(Date.now() + 3600000);
  const end = new Date(start.getTime() + 30 * 60000);
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SmartRemind//JiXia iOS//CN',
    'BEGIN:VEVENT',
    `UID:${item.id}@smartremind.app`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${item.title.replace(/\n/g, ' ')}`,
    `DESCRIPTION:${item.rawText.replace(/\n/g, '\\n')}`,
    item.location ? `LOCATION:${item.location}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-PT5M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${item.title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${item.title.slice(0, 12) || 'reminder'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Write directly into iOS native "提醒事项 (Reminders)" on iPhone,
 * falling back to system Calendar event on Android, or .ics export on Web.
 */
export async function syncToSystemReminderOrCalendar(
  item: ReminderItem
): Promise<{ ok: boolean; message: string }> {
  const dueDate = item.remindAt ? new Date(item.remindAt) : new Date(Date.now() + 3600000);

  if (Platform.OS === 'web') {
    const ok = downloadIcsOnWeb(item);
    return ok
      ? { ok: true, message: '已导出日历文件 (.ics)，在 iPhone 真机上将直接写入系统「提醒事项」' }
      : { ok: false, message: '当前环境不支持导出日历' };
  }

  // On iOS: write directly to Apple's built-in Reminders app!
  if (Platform.OS === 'ios') {
    try {
      const remPerm = await Calendar.requestRemindersPermissions();
      if (remPerm.status === 'granted') {
        const reminderCals = await Calendar.getCalendars(
          Calendar.EntityTypes.REMINDER
        );
        const targetCal =
          reminderCals.find((c) => c.allowsModifications);

        if (targetCal) {
          await targetCal.createReminder({
            title: item.title,
            notes: [
              item.keyCode ? `凭证/关键码：${item.keyCode}` : '',
              item.rawText,
            ]
              .filter(Boolean)
              .join('\n'),
            location: item.location,
            dueDate,
            alarms: [{ relativeOffset: 0 }],
          });
          return { ok: true, message: '已成功写入 iPhone 原生「提醒事项」！' };
        }
      }
    } catch {
      // Fall through to Calendar event if Reminders API fails (e.g. inside Expo Go restrictions)
    }
  }

  // Fallback: write to System Calendar
  try {
    const calPerm = await Calendar.requestCalendarPermissions();
    if (calPerm.status !== 'granted') {
      return {
        ok: false,
        message: '未授予日历/提醒事项权限，请在手机系统设置中开启。',
      };
    }
    const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    const writable = cals.find((c) => c.allowsModifications);
    if (!writable) {
      return { ok: false, message: '未找到可写入的系统日历账户' };
    }
    await writable.createEvent({
      title: item.title,
      notes: item.rawText,
      location: item.location,
      startDate: dueDate,
      endDate: new Date(dueDate.getTime() + 30 * 60000),
      alarms: [{ relativeOffset: -5 }],
    });
    return { ok: true, message: '已成功写入手机系统「日历」日程！' };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? `写入失败：${e.message}` : '写入系统提醒失败',
    };
  }
}

export async function triggerHaptic(
  kind: 'light' | 'medium' | 'success' | 'warning' = 'light'
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === 'warning') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else if (kind === 'medium') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {}
}

export async function copyToClipboard(value: string): Promise<void> {
  await Clipboard.setStringAsync(value);
  await triggerHaptic('light');
}

export async function readClipboardText(): Promise<string> {
  try {
    const hasStr = await Clipboard.hasStringAsync();
    if (!hasStr) return '';
    return (await Clipboard.getStringAsync()).trim();
  } catch {
    return '';
  }
}

export async function exportJsonBackup(
  payload: unknown
): Promise<{ ok: boolean; message: string }> {
  const jsonText = JSON.stringify(payload, null, 2);
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart-reminder-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true, message: '已导出完整 JSON 备份文件（含所有提醒与偏好记忆）' };
    } catch {}
  }

  await Clipboard.setStringAsync(jsonText);
  await triggerHaptic('success');
  return {
    ok: true,
    message: '已将完整 JSON 备份复制到剪贴板，可粘贴到苹果备忘录保存',
  };
}
