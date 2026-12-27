import type { ReminderItem } from '@/types/models';

export const REMINDER_CATEGORY = 'SMART_REMINDER';
export const COMPLETE_ACTION = 'REMINDER_COMPLETE';
export const SNOOZE_ACTION = 'REMINDER_SNOOZE';
export const CHANNEL_ID = 'reminders';

export function notificationContent(item: ReminderItem, hideDetails: boolean) {
  const preview = [
    item.keyCode && !item.title.includes(item.keyCode) ? item.keyCode : '',
    item.location && !item.title.includes(item.location) ? item.location : '',
    item.rawText !== item.title ? item.rawText.slice(0, 80) : '',
  ].filter(Boolean).join(' · ');
  return {
    title: hideDetails ? '提醒时间到了' : item.title,
    body: hideDetails ? '打开 Smart Reminder 查看详情' : preview || '轻点查看提醒',
    sound: 'default',
    categoryIdentifier: REMINDER_CATEGORY,
    // Keep credentials, message bodies and locations out of the action payload.
    data: { reminderId: item.id, occurrence: item.remindAt, hideDetails },
  };
}

interface RequestInfo {
  identifier: string;
  content: { data?: Record<string, unknown> | null };
}

export type NotificationIntent =
  | { action: 'open' | 'complete' | 'snooze'; id: string }
  | { action: 'stale' | 'ignore' };

export function notificationIntent(
  request: RequestInfo, action: string, defaultAction: string, items: ReminderItem[]
): NotificationIntent {
  const data = request.content.data;
  if (typeof data?.reminderId !== 'string' || ![COMPLETE_ACTION, SNOOZE_ACTION, defaultAction].includes(action)) {
    return { action: 'ignore' };
  }
  const item = items.find(r => r.id === data.reminderId);
  // A delivered banner may outlive edits, deletion, undo, or the next recurrence.
  if (!item || item.status !== 'pending' || !request.identifier || request.identifier !== item.notificationId ||
      (data.occurrence !== undefined && data.occurrence !== item.remindAt)) {
    return { action: 'stale' };
  }
  if (action === defaultAction) return { action: 'open', id: item.id };
  if (!data.occurrence) return { action: 'stale' };
  return { action: action === COMPLETE_ACTION ? 'complete' : 'snooze', id: item.id };
}

/** Only reconcile our own future notifications. Never touch test notifications or calendar exports. */
export function notificationRepairs(
  items: ReminderItem[], requests: RequestInfo[], hideDetails: boolean, now: Date
) {
  const byId = new Map(requests.map(request => [request.identifier, request]));
  const byReminder = new Map(requests.map(request => [request.content.data?.reminderId, request]));
  const changes: { before: ReminderItem; after: ReminderItem; keepNotification?: boolean; requireNotification?: boolean }[] = [];
  for (const item of items) {
    if (item.status !== 'pending' || !item.remindAt || !(Date.parse(item.remindAt) > now.getTime() + 2000) ||
        item.id.startsWith('seed-') || (item.syncedToSystem && !item.notificationId)) continue;
    const existing = (item.notificationId && byId.get(item.notificationId)) || byReminder.get(item.id);
    const data = existing?.content.data;
    if (existing && data?.reminderId === item.id && data.occurrence === item.remindAt && data.hideDetails === hideDetails) {
      if (existing.identifier !== item.notificationId) {
        changes.push({ before: item, after: { ...item, notificationId: existing.identifier }, keepNotification: true });
      }
      continue;
    }
    changes.push({ before: item, after: item, requireNotification: true });
  }
  return changes;
}
