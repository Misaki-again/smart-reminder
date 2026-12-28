import { dayKey, fromLocalTime, minutesFrom, toLocalTime, type LocalTime } from '@/services/localCalendar';
import {
  buildSmartTitle, detectCategory, detectRecurrence, extractKeyCodeAndLocation,
  formatFriendlyDateTime, getMonthlyDay, resolveChineseSchedule,
} from '@/services/localNlpEngine';
import { isLoginOtp } from '@/services/preferenceMemory';
import {
  alignWeekday, BUSINESS_DAYS, followingOccurrence, HISTORY_LIMIT, INTERVAL_HINT, isoDay, recurrenceLabel, scheduledEvent,
  validInterval, validMonthDay, validWeekdays,
} from '@/services/recurrence';
import { invalidInterval } from '@/services/recurrenceText';
import { hasDateOrInterval, hasTimeCue, invalidCalendarHint, relativeTime } from '@/services/timeExpressions';
import type { RecurrenceFrequency, RecurrenceOptions, ReminderItem, TimingPreferences } from '@/types/models';

export type ReminderDraft = Pick<ReminderItem, 'title' | 'rawText' | 'category' | 'priority' |
  'keyCode' | 'location' | 'recurrenceClock'> & RecurrenceOptions & { remindAt: string; recurrence: RecurrenceFrequency };

/** Typing a personal reminder never invokes cloud triage or decides to discard it. */
export function suggestReminder(text: string, now: Date, timing: TimingPreferences, selectedDay?: string) {
  const category = detectCategory(text);
  const rule = detectRecurrence(text);
  const { recurrence } = rule;
  const timed = hasTimeCue(text) || recurrence !== 'none';
  const calendarError = invalidCalendarHint(text, now);
  const invalidStep = invalidInterval(text);
  const error = calendarError ?? (invalidStep !== undefined ? INTERVAL_HINT : undefined);
  // Use the typed time literally. Meeting lead times belong to message triage.
  const plan = timed && !calendarError
    ? resolveChineseSchedule(text, 'task', 'normal', { ...timing, quietHoursEnabled: false }, now)
    : undefined;
  let time: LocalTime = toLocalTime(plan?.remindAt ?? minutesFrom(now, 60));
  let recurrenceClock = plan?.recurrenceClock;
  // A day chosen on the agenda is a starting point, not a manual override of the clock.
  const today = dayKey(now);
  const useDay = recurrence === 'none' ? !hasDateOrInterval(text) :
    ['weekly', 'daily', 'weekdays'].includes(recurrence) && !relativeTime(text, now) &&
      !/今天|今日|今早|今晚|明天|明日|明早|明晚|后天|[下这本]个?(周|星期|礼拜)|月.+[日号]/.test(text);
  const selected = selectedDay && selectedDay >= today && useDay
    ? fromLocalTime({ day: selectedDay, hour: '09', minute: '00' }) : null;
  if (selected) {
    const days = recurrence === 'weekdays' ? BUSINESS_DAYS : rule.weeklyDays;
    if (timed && (recurrence === 'none' || selectedDay !== today)) {
      const date = days ? alignWeekday(selected, days) : selected;
      const clock = recurrenceClock ?? time.hour + ':' + time.minute;
      const [hour, minute] = clock.split(':').map(Number);
      date.setHours(hour, minute, 0, 0);
      time = toLocalTime(date);
      recurrenceClock = recurrence !== 'none' && (date.getHours() !== hour || date.getMinutes() !== minute)
        ? clock : undefined;
    } else if (selectedDay !== today) time = toLocalTime(selected);
  }
  return {
    category, ...rule, repeatEvery: invalidStep ?? rule.repeatEvery, recurrenceClock, timed,
    selected: !!selected && selectedDay !== today, time, error, calendarError, ...extractKeyCodeAndLocation(text),
  };
}

export function samePlanAs(item: ReminderItem, draft: ReminderDraft) {
  return (item.recurrence || 'none') === draft.recurrence && item.remindAt === draft.remindAt &&
    (item.repeatEvery ?? 1) === (draft.repeatEvery ?? 1) && item.weeklyDays?.join() === draft.weeklyDays?.join();
}

export function validateDraft(draft: ReminderDraft, now = new Date(), original?: ReminderItem): string | undefined {
  if (!draft.title.trim()) return '请填写提醒内容';
  if ([draft.title, draft.rawText, draft.location, draft.keyCode].some(value => value && isLoginOtp(value))) {
    return '请移除登录验证码，避免保存在提醒中';
  }
  const date = new Date(draft.remindAt);
  if (!Number.isFinite(date.getTime())) return '请检查日期和时间';
  if (date <= now) return '提醒时间已过，请重新选择';
  if (draft.monthlyDay !== undefined && !validMonthDay(draft.monthlyDay)) return '日期应在 1 至 31 日之间';
  if (draft.repeatEvery !== undefined && !validInterval(draft.repeatEvery)) return INTERVAL_HINT;
  const unchanged = original && samePlanAs(original, draft);
  if (draft.recurrence === 'weekdays' && !unchanged && [0, 6].includes(date.getDay())) {
    return '工作日提醒请选择周一至周五';
  }
  if (draft.recurrence === 'weekly' && draft.weeklyDays !== undefined) {
    if (!validWeekdays(draft.weeklyDays)) return '请至少选择一个重复的星期';
    if (!unchanged && !draft.weeklyDays.includes(isoDay(date))) return '首次提醒日期应在选中的星期内';
  }
}

function planDay(item: ReminderItem): number | undefined {
  if (item.recurrence !== 'monthly' && item.recurrence !== 'yearly') return undefined;
  return item.monthlyDay ?? (item.recurrence === 'monthly' ? getMonthlyDay(item.rawText) : undefined)
    ?? scheduledEvent(item)?.getDate();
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

export function advanceOccurrence(item: ReminderItem, action: 'done' | 'skipped', now: Date): ReminderItem | null {
  if (item.status !== 'pending' || !item.recurrence || !item.remindAt) return null;
  const next = followingOccurrence({ ...item, monthlyDay: planDay(item) }, now);
  if (!next) return null;
  const record = { action, due: item.remindAt, at: now.toISOString() };
  return {
    ...item, ...next,
    occurrenceHistory: [record, ...(item.occurrenceHistory ?? [])].slice(0, HISTORY_LIMIT),
    timeLabel: formatFriendlyDateTime(new Date(next.remindAt), now) +
      (item.recurrenceLead ? ' (提前' + item.recurrenceLead + '分钟)' : ''),
    syncedToSystem: undefined,
  };
}

export function finishOccurrence(item: ReminderItem, now = new Date()): ReminderItem {
  return advanceOccurrence(item, 'done', now) ?? { ...item, status: 'done', completedAt: now.toISOString() };
}

export function editOccurrence(item: ReminderItem, draft: ReminderDraft, now = new Date()): ReminderItem {
  const { recurrence, remindAt } = draft;
  const due = new Date(remindAt);
  const samePlan = samePlanAs(item, draft);
  const sameMonthlyDate = item.recurrence === recurrence && item.remindAt &&
    dayKey(new Date(item.remindAt)) === dayKey(due);
  const monthlyDay = recurrence === 'monthly' || recurrence === 'yearly'
    ? sameMonthlyDate ? planDay(item) : draft.monthlyDay ?? due.getDate() : undefined;
  const sameCopy = item.remindAt === remindAt && item.title === draft.title && item.rawText === draft.rawText &&
    item.location === draft.location && item.keyCode === draft.keyCode;
  return {
    ...item, ...draft,
    status: 'pending',
    completedAt: undefined,
    recurrence: recurrence === 'none' ? undefined : recurrence,
    recurrenceLabel: samePlan && item.recurrenceLabel ? item.recurrenceLabel : recurrenceLabel({ ...draft, monthlyDay }, due),
    recurrenceAnchor: samePlan ? item.recurrenceAnchor : undefined,
    recurrenceLead: samePlan ? item.recurrenceLead : undefined,
    recurrenceClock: samePlan ? item.recurrenceClock : undefined,
    repeatEvery: recurrence === 'daily' || recurrence === 'weekly' ? draft.repeatEvery : undefined,
    weeklyDays: recurrence === 'weekly' ? draft.weeklyDays : undefined,
    monthlyDay,
    timeLabel: samePlan ? item.timeLabel : formatFriendlyDateTime(due, now),
    syncedToSystem: sameCopy ? item.syncedToSystem : undefined,
  };
}

export function restoredTitle(item: ReminderItem) {
  return item.status === 'ignored' && !item.remindAt
    ? buildSmartTitle(item.rawText, item.category === 'noise' ? 'task' : item.category, item.keyCode, item.location)
    : item.title;
}

/** Unfiltering a series must not reparse an old message or log a phantom completion. */
export function restoreOccurrence(item: ReminderItem, timing: TimingPreferences, now = new Date()): ReminderItem {
  const category = item.category === 'noise' ? 'task' : item.category;
  const previous = new Date(item.remindAt || '');
  const next = item.recurrence && previous <= now
    ? followingOccurrence({ ...item, monthlyDay: planDay(item) }, now) : null;
  const suggested = previous > now ? previous : next ? new Date(next.remindAt)
    : resolveChineseSchedule(item.rawText, category, item.priority, timing, now).remindAt;
  const due = suggested > now ? suggested : minutesFrom(now, 60);
  return {
    ...item, ...next, category, title: restoredTitle(item), status: 'pending',
    completedAt: undefined, syncedToSystem: undefined,
    recurrenceAnchor: previous > now ? item.recurrenceAnchor : undefined,
    remindAt: due.toISOString(), timeLabel: formatFriendlyDateTime(due, now),
  };
}
