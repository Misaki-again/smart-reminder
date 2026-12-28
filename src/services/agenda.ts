import { addDays, dayKey, dayLabel } from '@/services/localCalendar';
import { upcomingDates, weekdayName } from '@/services/recurrence';
import type { ReminderCategory, ReminderItem, ReminderStatus } from '@/types/models';

export type AgendaScope = 'all' | 'week' | 'overdue' | 'important';
export interface AgendaQuery {
  status: ReminderStatus;
  scope: AgendaScope;
  day?: string;
  category: ReminderCategory | 'all';
  search: string;
}

/** Read-only views link to the series. They are never stored or scheduled as reminders. */
export type OccurrenceView = {
  id: string;
  series: ReminderItem;
  due: string;
} & ({ kind: 'forecast'; completedAt?: never } | { kind: 'completed'; completedAt: string });

export type AgendaEntry = ReminderItem | OccurrenceView;

export interface AgendaSection {
  key: string;
  title: string;
  data: AgendaEntry[];
}

export function dueDate(item: ReminderItem) {
  const date = new Date(item.remindAt || '');
  return Number.isFinite(date.getTime()) ? date : null;
}

function matches(item: ReminderItem, words: string[]) {
  if (!words.length) return true;
  const weekdays = item.weeklyDays?.map(day => '周' + weekdayName(day)).join(' ');
  const haystack = [item.title, item.rawText, item.keyCode, item.location, item.senderTag, item.sourceApp,
    item.recurrence && '重复', item.recurrenceLabel, weekdays]
    .filter(Boolean).join(' ').toLowerCase();
  return words.every(word => haystack.includes(word));
}

/** Counts and dots are calculated before the active day filter so other days stay discoverable. */
export function buildAgenda(items: ReminderItem[], query: AgendaQuery, now: Date) {
  const counts = { pending: 0, ignored: 0, done: 0 };
  const scopes = { all: 0, week: 0, overdue: 0, important: 0 };
  const today = dayKey(now);
  const lastDay = dayKey(addDays(now, 6));
  const horizon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(now, index);
    return { date, key: dayKey(date), count: 0, forecast: 0 };
  });
  const byDay = new Map(days.map(d => [d.key, d]));
  const words = query.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results: { item: AgendaEntry; due: Date | null; key: string }[] = [];
  for (const item of items) {
    if (!matches(item, words)) continue;
    counts[item.status]++;
    if (item.status !== 'ignored' && item.occurrenceHistory) {
      for (const [index, record] of item.occurrenceHistory.entries()) {
        if (record.action !== 'done') continue;
        counts.done++;
        if (query.status === 'done') {
          results.push({ key: 'done', due: null, item: {
            kind: 'completed', id: 'history:' + item.id + ':' + index, series: item,
            due: record.due, completedAt: record.at,
          } });
        }
      }
    }
    if (item.status !== query.status) continue;
    if (query.status !== 'pending') {
      results.push({ item, due: null, key: query.status });
      continue;
    }
    if (query.category !== 'all' && item.category !== query.category) continue;
    const due = dueDate(item);
    const key = due ? dayKey(due) : '';
    const day = byDay.get(key);
    if (day) day.count++;
    if (item.recurrence && due && due < horizon) {
      for (const date of upcomingDates(item, now, 7, horizon)) {
        const dateKey = dayKey(date);
        const forecastDay = byDay.get(dateKey);
        if (!forecastDay) continue;
        forecastDay.forecast++;
        if (query.day ? query.day === dateKey : query.scope === 'week') {
          const iso = date.toISOString();
          results.push({ key: dateKey, due: date, item: {
            kind: 'forecast', id: 'forecast:' + item.id + ':' + iso, series: item, due: iso,
          } });
        }
      }
    }
    const important = item.priority === 'high' || item.priority === 'urgent';
    const overdue = !!due && due < now;
    const week = key >= today && key <= lastDay;
    scopes.all++;
    if (important) scopes.important++;
    if (overdue) scopes.overdue++;
    if (week) scopes.week++;
    if (query.day ? query.day !== key : !{ all: true, important, overdue, week }[query.scope]) continue;
    results.push({ item, due, key: overdue ? 'overdue' : key || 'unscheduled' });
  }

  if (query.status === 'pending') {
    results.sort((a, b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
  } else {
    const stamp = (r: AgendaEntry) => Date.parse(r.completedAt || ('kind' in r ? r.due : r.createdAt)) || 0;
    results.sort((a, b) => stamp(b.item) - stamp(a.item));
  }
  const groups = new Map<string, AgendaSection>();
  for (const { item, due, key } of results) {
    let group = groups.get(key);
    if (!group) {
      const title = key === 'done' ? '已完成' : key === 'ignored' ? '已过滤'
        : key === 'overdue' ? '已逾期' : due ? dayLabel(due, now) : '未设时间';
      group = { key, title, data: [] };
      groups.set(key, group);
    }
    group.data.push(item);
  }
  return { counts, scopes, days, sections: [...groups.values()] };
}
