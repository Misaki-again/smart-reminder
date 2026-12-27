import { dayKey, fromLocalTime, minutesFrom, toLocalTime, type LocalTime } from '@/services/localCalendar';
import {
  buildSmartTitle, computeNextRecurrenceDate, detectCategory, detectRecurrence, extractKeyCodeAndLocation,
  formatFriendlyDateTime, getMonthlyDay, RECURRENCE_LABELS, resolveChineseSchedule,
} from '@/services/localNlpEngine';
import { isLoginOtp } from '@/services/preferenceMemory';
import { hasDateOrInterval, hasTimeCue, invalidTimeHint } from '@/services/timeExpressions';
import type { RecurrenceFrequency, ReminderItem, TimingPreferences } from '@/types/models';

export type ReminderDraft = Pick<ReminderItem, 'title' | 'rawText' | 'category' | 'priority' |
  'keyCode' | 'location'> & { remindAt: string; recurrence: RecurrenceFrequency; monthlyDay?: number };

/** Typing a personal reminder never invokes cloud triage or decides to discard it. */
export function suggestReminder(text: string, now: Date, timing: TimingPreferences, selectedDay?: string) {
  const category = detectCategory(text);
  const { recurrence } = detectRecurrence(text);
  const timed = hasTimeCue(text) || recurrence !== 'none';
  const error = invalidTimeHint(text, now);
  // Use the typed time literally. Meeting lead times belong to message triage.
  const due = timed && !error
    ? resolveChineseSchedule(text, 'task', 'normal', { ...timing, quietHoursEnabled: false }, now).remindAt
    : minutesFrom(now, 60);
  let time: LocalTime = toLocalTime(due);
  // A day chosen on the agenda is a starting point, not a manual override of the clock.
  const today = dayKey(now);
  const selected = selectedDay && selectedDay >= today && !hasDateOrInterval(text) && recurrence === 'none'
    ? fromLocalTime({ day: selectedDay, hour: '09', minute: '00' }) : null;
  if (selected) {
    if (timed) time = { ...time, day: dayKey(selected) };
    else if (selectedDay !== today) time = toLocalTime(selected);
  }
  return { category, recurrence, timed, selected: !!selected && selectedDay !== today, time, error, ...extractKeyCodeAndLocation(text) };
}

export function validateDraft(draft: ReminderDraft, now = new Date(), original?: ReminderItem): string | undefined {
  if (!draft.title.trim()) return '请填写提醒内容';
  if ([draft.title, draft.rawText, draft.location, draft.keyCode].some(value => value && isLoginOtp(value))) {
    return '请移除登录验证码，避免保存在提醒中';
  }
  const date = new Date(draft.remindAt);
  if (!Number.isFinite(date.getTime())) return '请检查日期和时间';
  if (date <= now) return '提醒时间已过，请重新选择';
  const unchangedSnooze = original?.recurrence === 'weekdays' && original.recurrenceAnchor &&
    original.remindAt === draft.remindAt;
  if (draft.recurrence === 'weekdays' && !unchangedSnooze && [0, 6].includes(date.getDay())) {
    return '工作日提醒请选择周一至周五';
  }
}

function planDay(item: ReminderItem): number | undefined {
  if (item.recurrence !== 'monthly') return undefined;
  const anchor = item.recurrenceAnchor || item.remindAt;
  return item.monthlyDay ?? getMonthlyDay(item.rawText) ?? (anchor ? new Date(anchor).getDate() : undefined);
}

/** A snooze moves this occurrence only, even after multiple snoozes or an app restart. */
export function postpone(item: ReminderItem, date: Date, now = new Date()): ReminderItem | null {
  if (item.status !== 'pending' || !Number.isFinite(date.getTime()) ||
      date.getTime() <= Math.max(now.getTime(), Date.parse(item.remindAt || '') || 0)) return null;
  return {
    ...item,
    recurrenceAnchor: item.recurrence ? item.recurrenceAnchor ?? item.remindAt ?? undefined : undefined,
    remindAt: date.toISOString(),
    timeLabel: formatFriendlyDateTime(date, now),
    syncedToSystem: undefined,
  };
}

export function finishOccurrence(item: ReminderItem, now = new Date()): ReminderItem {
  const monthlyDay = planDay(item);
  const next = computeNextRecurrenceDate(
    item.recurrenceAnchor ?? item.remindAt, item.recurrence ?? 'none', now, monthlyDay
  );
  if (!next) return { ...item, status: 'done', completedAt: now.toISOString() };
  return {
    ...item, monthlyDay,
    recurrenceAnchor: undefined,
    remindAt: next.toISOString(),
    timeLabel: formatFriendlyDateTime(next, now),
    syncedToSystem: undefined,
  };
}

export function editOccurrence(item: ReminderItem, draft: ReminderDraft, now = new Date()): ReminderItem {
  const { recurrence, remindAt } = draft;
  const due = new Date(remindAt);
  const samePlan = (item.recurrence || 'none') === recurrence && item.remindAt === remindAt;
  const sameMonthlyDate = item.recurrence === 'monthly' && item.remindAt &&
    dayKey(new Date(item.remindAt)) === dayKey(due);
  const sameCopy = item.remindAt === remindAt && item.title === draft.title && item.rawText === draft.rawText &&
    item.location === draft.location && item.keyCode === draft.keyCode;
  return {
    ...item, ...draft,
    status: 'pending',
    completedAt: undefined,
    recurrence: recurrence === 'none' ? undefined : recurrence,
    recurrenceLabel: recurrence === 'none' ? undefined : samePlan && item.recurrenceLabel
      ? item.recurrenceLabel : RECURRENCE_LABELS[recurrence],
    recurrenceAnchor: samePlan ? item.recurrenceAnchor : undefined,
    monthlyDay: recurrence === 'monthly' ? sameMonthlyDate ? planDay(item) : due.getDate() : undefined,
    timeLabel: item.remindAt === remindAt ? item.timeLabel : formatFriendlyDateTime(due, now),
    syncedToSystem: sameCopy ? item.syncedToSystem : undefined,
  };
}

export function restoredTitle(item: ReminderItem) {
  return item.status === 'ignored'
    ? buildSmartTitle(item.rawText, item.category === 'noise' ? 'task' : item.category, item.keyCode, item.location)
    : item.title;
}
