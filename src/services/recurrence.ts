import { addDays, clockTime, dayDistance, WEEKDAYS } from '@/services/localCalendar';
import type { RecurrenceFrequency, RecurrenceOptions, RecurrenceSchedule } from '@/types/models';

export const HISTORY_LIMIT = 30;
export const MAX_INTERVAL = 365;
export const INTERVAL_HINT = '重复间隔应在 1 至 ' + MAX_INTERVAL + ' 之间';
export const BUSINESS_DAYS = [1, 2, 3, 4, 5];
export const ISO_DAYS = [...BUSINESS_DAYS, 6, 7];
export const isoDay = (date: Date) => date.getDay() || 7;
export const weekdayName = (day: number) => WEEKDAYS[day % 7];

export interface RepeatRule extends RecurrenceOptions {
  recurrence?: RecurrenceFrequency;
}

export interface ScheduledRule extends RepeatRule, RecurrenceSchedule {
  remindAt: string | null;
}

export const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  none: '单次',
  daily: '每天重复',
  weekdays: '每个工作日',
  weekly: '每周重复',
  monthly: '每月重复',
  yearly: '每年重复',
};

export function validInterval(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_INTERVAL;
}

export function validMonthDay(day: number | undefined): day is number {
  return day !== undefined && Number.isInteger(day) && day >= 1 && day <= 31;
}

export function validWeekdays(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 7 &&
    value.every((day, index) => ISO_DAYS.includes(day) && (!index || day > value[index - 1]));
}

export function recurrenceLabel(rule: RepeatRule, event?: Date): string | undefined {
  const { recurrence, weeklyDays, monthlyDay, repeatEvery = 1 } = rule;
  if (!recurrence || recurrence === 'none') return;
  if (recurrence === 'daily' && repeatEvery > 1) return '每' + repeatEvery + '天';
  if (recurrence === 'weekly') {
    const days = weeklyDays ?? (event ? [isoDay(event)] : []);
    const prefix = repeatEvery === 1 ? '每周' : '每' + repeatEvery + '周';
    if (!days.length) return repeatEvery === 1 ? RECURRENCE_LABELS.weekly : prefix;
    if (repeatEvery === 1 && days.join() === '6,7') return '每周末';
    return prefix + (repeatEvery === 1 ? '' : '的周') + days.map(weekdayName).join('、');
  }
  if (recurrence === 'monthly' && (monthlyDay || event)) return '每月' + (monthlyDay || event?.getDate()) + '日';
  if (recurrence === 'yearly' && event) return '每年' + (event.getMonth() + 1) + '月' + (monthlyDay || event.getDate()) + '日';
  return RECURRENCE_LABELS[recurrence];
}

export function clampedDate(year: number, month: number, day: number) {
  return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
}

/** First selected calendar day on or after the start, using Monday as day one. */
export function alignWeekday(start: Date, days: number[]): Date {
  if (!validWeekdays(days)) return start;
  const day = isoDay(start);
  const target = days.find(d => d >= day) ?? days[0] + 7;
  return addDays(start, target - day);
}

function atClock(day: Date, origin: Date, clock?: string) {
  const [hour, minute] = clock ? clock.split(':').map(Number) : [origin.getHours(), origin.getMinutes()];
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, origin.getSeconds(), origin.getMilliseconds());
}

/**
 * Jump to the calendar period containing the cutoff, then inspect at most the next
 * period. Calendar offsets avoid both DST drift and replaying years of missed days.
 */
export function nextEvent(origin: Date, rule: RepeatRule, after: Date, clock?: string): Date | null {
  const { recurrence, repeatEvery = 1 } = rule;
  if (!recurrence || recurrence === 'none' || !validInterval(repeatEvery) ||
      !Number.isFinite(origin.getTime()) || !Number.isFinite(after.getTime())) return null;
  const cutoff = after > origin ? after : origin;
  if (recurrence === 'monthly' || recurrence === 'yearly') {
    const day = validMonthDay(rule.monthlyDay) ? rule.monthlyDay : origin.getDate();
    const stride = recurrence === 'yearly' ? 12 : 1;
    const elapsed = (cutoff.getFullYear() - origin.getFullYear()) * 12 + cutoff.getMonth() - origin.getMonth();
    const month = origin.getMonth() + Math.max(1, Math.floor(elapsed / stride)) * stride;
    const candidate = (index: number) => atClock(clampedDate(origin.getFullYear(), index, day), origin, clock);
    const next = candidate(month);
    return next > cutoff ? next : candidate(month + stride);
  }
  const elapsed = dayDistance(origin, cutoff);
  if (recurrence === 'daily') {
    const offset = Math.max(1, Math.floor(elapsed / repeatEvery)) * repeatEvery;
    const candidate = (days: number) => atClock(addDays(origin, days), origin, clock);
    const next = candidate(offset);
    return next > cutoff ? next : candidate(offset + repeatEvery);
  }
  if (recurrence !== 'weekly' && recurrence !== 'weekdays') return null;
  const days = recurrence === 'weekdays' ? BUSINESS_DAYS : rule.weeklyDays ?? [isoDay(origin)];
  if (!validWeekdays(days)) return null;
  const stride = recurrence === 'weekdays' ? 7 : 7 * repeatEvery;
  const firstMonday = 1 - isoDay(origin);
  const offset = firstMonday + Math.floor((elapsed - firstMonday) / stride) * stride;
  for (const monday of [offset, offset + stride]) {
    for (const weekday of days) {
      const next = atClock(addDays(origin, monday + weekday - 1), origin, clock);
      if (next > cutoff && dayDistance(origin, next) > 0) return next;
    }
  }
  return null;
}

/** Old callers pass the day of month as the fourth argument. */
export function computeNextRecurrenceDate(
  currentIso: string | null, recurrence: RecurrenceFrequency, now = new Date(), monthlyDay?: number
): Date | null {
  const origin = currentIso ? new Date(currentIso) : now;
  return nextEvent(origin, { recurrence, monthlyDay }, now);
}

export function scheduledEvent(item: ScheduledRule): Date | undefined {
  const value = Date.parse(item.recurrenceAnchor || item.remindAt || '');
  if (Number.isFinite(value)) return new Date(value + (item.recurrenceLead ?? 0) * 60000);
}

/** Only the current occurrence is scheduled. Preview and actual advancement share this calculation. */
export function followingOccurrence(item: ScheduledRule, now: Date) {
  const origin = scheduledEvent(item);
  const due = Date.parse(item.remindAt || '');
  if (!origin || !Number.isFinite(due)) return null;
  const lead = (item.recurrenceLead ?? 0) * 60000;
  const cutoff = new Date(Math.max(now.getTime(), due) + lead);
  const clock = item.recurrenceClock ?? clockTime(origin);
  const event = nextEvent(origin, item, cutoff, clock);
  if (!event || !Number.isFinite(event.getTime())) return null;
  const next = new Date(event.getTime() - lead);
  const day = validMonthDay(item.monthlyDay) ? item.monthlyDay : origin.getDate();
  return {
    remindAt: next.toISOString(),
    recurrenceAnchor: undefined,
    recurrenceClock: clock === clockTime(event) ? undefined : clock,
    monthlyDay: item.recurrence === 'monthly' || item.recurrence === 'yearly' ? day : undefined,
  };
}

export function upcomingDates(item: ScheduledRule, now: Date, count: number, through?: Date): Date[] {
  const dates: Date[] = [];
  let current = item;
  while (dates.length < count) {
    const next = followingOccurrence(current, now);
    if (!next) break;
    const date = new Date(next.remindAt);
    if (through && date >= through) break;
    dates.push(date);
    current = { ...current, ...next };
  }
  return dates;
}
