import type { ReminderItem } from '@/types/models';

export const REMINDER_CATEGORY = 'SMART_REMINDER';
export const COMPLETE_ACTION = 'REMINDER_COMPLETE';
export const SNOOZE_ACTION = 'REMINDER_SNOOZE';
export const CHANNEL_ID = 'reminders';

export function notificationContent(item: ReminderItem, hideDetails: boolean) {
  const note = item.rawText !== item.title ? item.rawText.slice(0, 80) : '';
  const detail = (value?: string) => value && !item.title.includes(value) && !note.includes(value) ? value : '';
  const preview = [detail(item.keyCode), detail(item.location), note].filter(Boolean).join(' · ');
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
  const byReminder = new Map<string, RequestInfo[]>();
  for (const request of requests) {
    const id = request.content.data?.reminderId;
    if (typeof id !== 'string' || !request.identifier) continue;
    const group = byReminder.get(id) ?? [];
    group.push(request);
    byReminder.set(id, group);
  }
  const changes = [];
  for (const item of items) {
    if (item.status !== 'pending' || !item.remindAt || !(Date.parse(item.remindAt) > now.getTime() + 2000) ||
        item.id.startsWith('seed-') || (item.syncedToSystem && !item.notificationId)) continue;
    // A stale stored identifier may now belong to a different reminder. Only retire requests
    // whose payload identifies this item, and only after a replacement is durably saved.
    const group = byReminder.get(item.id) ?? [];
    const valid = group.filter(request => {
      const data = request.content.data;
      return data?.occurrence === item.remindAt && data?.hideDetails === hideDetails;
    });
    const keep = valid.find(request => request.identifier === item.notificationId) ?? valid[0];
    const retireIds = group.map(request => request.identifier).filter(id => id !== keep?.identifier);
    if (!keep) {
      changes.push({ before: item, after: item, requireNotification: true, retireIds });
    } else if (keep.identifier !== item.notificationId || retireIds.length) {
      changes.push({ before: item, after: { ...item, notificationId: keep.identifier }, keepNotification: true, retireIds });
    }
  }
  return changes;
}
