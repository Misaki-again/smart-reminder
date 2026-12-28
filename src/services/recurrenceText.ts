import { BUSINESS_DAYS, recurrenceLabel, validInterval, type RepeatRule } from '@/services/recurrence';
import type { RecurrenceFrequency } from '@/types/models';

const NUMBER = '零一二三四五六七八九';
const MONTH_DATE = /(?:(\d{4})年)?(\d{1,2}|[一二三四五六七八九十]{1,2})月(\d{1,2}|[一二三四五六七八九十]{1,3})[日号]/;
const MONTHLY = /每个?月的?\s*(\d+|[一二两三四五六七八九十]{1,3})\s*[日号]/;
const MONTH_END = /每个?月(?:底|末|的?最后一天)/;
const INTERVAL = /每(?:隔)?\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(?:个)?(天|日|周|星期|礼拜)/;
const WEEKLY = /(?:每(?:隔)?\s*(?:\d+|[一二两三四五六七八九十]{1,3})?\s*个?|隔)(?:周|星期|礼拜)/;
const DAY = '一二三四五六日天';
const FIRST_DAY = /^\s*的?\s*(?:周|星期|礼拜)?([一二三四五六日天])(?!\s*[点时])/;
const NEXT_DAY = /^\s*([、,，和及与或/到至~～—-]?)\s*(?:每?个?(?:周|星期|礼拜))?([一二三四五六日天])(?!\s*[点时])/;

export function numberValue(raw: string) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  if (raw === '半') return 0.5;
  if (raw === '两') return 2;
  if (/^零[一二三四五六七八九]$/.test(raw)) return NUMBER.indexOf(raw[1]);
  if (raw.length === 1 && raw !== '十') return NUMBER.indexOf(raw);
  const tens = raw.match(/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/);
  if (tens) return (tens[1] ? NUMBER.indexOf(tens[1]) : 1) * 10 + (tens[2] ? NUMBER.indexOf(tens[2]) : 0);
  return -1;
}

export function monthDate(text: string) {
  const match = text.match(MONTH_DATE);
  if (match) return {
    year: match[1] ? Number(match[1]) : undefined, month: numberValue(match[2]) - 1, day: numberValue(match[3]),
  };
}

export function getMonthlyDay(text: string): number | undefined {
  if (/每个?月的?第[一1]天/.test(text)) return 1;
  if (MONTH_END.test(text)) return 31;
  const raw = text.match(MONTHLY)?.[1];
  const day = raw ? numberValue(raw) : 0;
  return day >= 1 && day <= 31 ? day : undefined;
}

function interval(text: string) {
  const match = text.match(INTERVAL);
  if (!match) return;
  const step = numberValue(match[1]);
  return text.includes('每隔') && step === 1 ? 2 : step;
}

export function invalidInterval(text: string) {
  const step = interval(text);
  if (step !== undefined && !validInterval(step)) return step;
}

export function invalidMonthlyDay(text: string) {
  return MONTHLY.test(text) && !getMonthlyDay(text);
}

/** Read only a contiguous weekday expression. Keep the following Chinese clock intact. */
function weeklyExpression(text: string) {
  const prefix = text.match(WEEKLY);
  if (!prefix || prefix.index === undefined) return;
  const start = prefix.index;
  let end = start + prefix[0].length;
  const rest = text.slice(end);
  const weekend = rest.match(/^(?:末|\s*的?\s*周末)/);
  if (weekend) return { start, end: end + weekend[0].length, days: [6, 7] };
  const first = rest.match(FIRST_DAY);
  if (!first) return { start, end };
  const toDay = (char: string) => Math.min(7, DAY.indexOf(char) + 1);
  let day = toDay(first[1]);
  const selected = new Set([day]);
  end += first[0].length;
  while (end < text.length) {
    const match = text.slice(end).match(NEXT_DAY);
    if (!match) break;
    const target = toDay(match[2]);
    if (/[到至~～—-]/.test(match[1])) {
      while (day !== target) {
        day = day % 7 + 1;
        selected.add(day);
      }
    }
    selected.add(target);
    day = target;
    end += match[0].length;
  }
  return { start, end, days: [...selected].sort((a, b) => a - b) };
}

export function withoutWeekdays(text: string) {
  const match = weeklyExpression(text);
  const rest = match ? text.slice(0, match.start) + ' ' + text.slice(match.end) : text;
  return rest.replace(/(?:周|星期|礼拜)[一二三四五六日天]/g, ' ');
}

export function detectRecurrence(text: string): RepeatRule & {
  recurrence: RecurrenceFrequency; recurrenceLabel?: string;
} {
  const weekly = weeklyExpression(text);
  const weekdays = /周一[到至]周五/.test(text) && (!weekly || weekly.days?.join() === BUSINESS_DAYS.join());
  if ((/(每个?(?:周的?)?工作日|工作日每天)/.test(text) || weekdays) && !INTERVAL.test(text)) {
    return { recurrence: 'weekdays', recurrenceLabel: '每个工作日' };
  }
  if (/每年/.test(text)) {
    const md = monthDate(text);
    return {
      recurrence: 'yearly', monthlyDay: md?.day,
      recurrenceLabel: md ? '每年' + (md.month + 1) + '月' + md.day + '日' : '每年重复',
    };
  }
  if (/每个?月/.test(text)) {
    const rule = { recurrence: 'monthly', monthlyDay: getMonthlyDay(text) } as const;
    return { ...rule, recurrenceLabel: MONTH_END.test(text) ? '每月底' : recurrenceLabel(rule) };
  }
  const step = interval(text) ?? (/隔(?:天|日|周|星期|礼拜)/.test(text) ? 2 : 1);
  const repeatEvery = validInterval(step) && step > 1 ? step : undefined;
  if (weekly) {
    const rule = { recurrence: 'weekly', weeklyDays: weekly.days, repeatEvery } as const;
    return { ...rule, recurrenceLabel: recurrenceLabel(rule) };
  }
  if (/(每天|每日|每晚|每早|天天|隔天|隔日)/.test(text) || INTERVAL.test(text)) {
    const rule = { recurrence: 'daily', repeatEvery } as const;
    return { ...rule, recurrenceLabel: recurrenceLabel(rule) };
  }
  return { recurrence: 'none' };
}
