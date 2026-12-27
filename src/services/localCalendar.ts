/** All planner dates are local calendar days. ISO timestamps only cross the storage boundary. */
export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
export const twoDigits = (value: number) => String(value).padStart(2, '0');

export function dayKey(date: Date): string {
  return [date.getFullYear(), twoDigits(date.getMonth() + 1), twoDigits(date.getDate())].join('-');
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function dayDistance(from: Date, to: Date): number {
  const ordinal = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (ordinal(to) - ordinal(from)) / 86400000;
}

export function clockTime(date: Date) {
  return twoDigits(date.getHours()) + ':' + twoDigits(date.getMinutes());
}

export function dayLabel(date: Date, now: Date) {
  const days = dayDistance(now, date);
  if (days === -1) return '昨天';
  if (days === 0) return '今天';
  if (days === 1) return '明天';
  if (days === 2) return '后天';
  const year = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear() + '年';
  return year + (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

export interface LocalTime {
  day: string;
  hour: string;
  minute: string;
}

export function toLocalTime(date: Date): LocalTime {
  return { day: dayKey(date), hour: twoDigits(date.getHours()), minute: twoDigits(date.getMinutes()) };
}

/** Reject normalized dates like Feb 30 and nonexistent local times during a DST jump. */
export function fromLocalTime({ day, hour, minute }: LocalTime): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute)) return null;
  const [year, month, date] = day.split('-').map(Number);
  const result = new Date(year, month - 1, date, Number(hour), Number(minute));
  if (dayKey(result) !== day || result.getHours() !== Number(hour) || result.getMinutes() !== Number(minute)) {
    return null;
  }
  return result;
}

/** Monday-first. The grid includes full weeks so dates never jump columns. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const length = Math.ceil((days + offset) / 7) * 7;
  return Array.from({ length }, (_, index) => addDays(first, index - offset));
}

export function minutesFrom(now: Date, minutes: number): Date {
  return new Date((Math.ceil(now.getTime() / 60000) + minutes) * 60000);
}
