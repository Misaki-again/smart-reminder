import { isLoginOtp } from '@/services/preferenceMemory';
import { HISTORY_LIMIT, MAX_INTERVAL, validWeekdays } from '@/services/recurrence';
import { getMonthlyDay } from '@/services/recurrenceText';
import type { PreferenceRule, ReminderItem, TimingPreferences } from '@/types/models';

type PortablePreferences = Pick<TimingPreferences, 'parcelDefaultHour' | 'parcelDefaultMinute' |
  'meetingLeadMinutes' | 'billRemindHour' | 'quietHoursEnabled' | 'quietStartHour' | 'quietEndHour' | 'themePreference'>;

export interface ImportOptions {
  rules: boolean;
  timing: boolean;
  notifications: boolean;
}

export interface Backup {
  app: 'smart-reminder';
  version: 2 | 3;
  exportedAt: string;
  reminders: ReminderItem[];
  preferenceRules: PreferenceRule[];
  timingPreferences?: PortablePreferences;
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('备份缺少必要字段或包含无效记录，未导入任何内容');
}

function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function string(value: unknown): string {
  check(typeof value === 'string');
  return value;
}

function optional(value: unknown) {
  return value == null ? undefined : string(value);
}

function id(value: unknown) {
  check(/^[\w-]+$/.test(string(value)));
  return string(value);
}

function timestamp(value: unknown): string {
  const raw = string(value);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/);
  check(match && Number.isFinite(Date.parse(raw)));
  const [, year, month, day] = match.map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  check(calendarDate.getUTCMonth() === month - 1 && calendarDate.getUTCDate() === day);
  return new Date(raw).toISOString();
}

function integer(value: unknown, max: number, min = 0) {
  check(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max);
  return value;
}

function choice<const T extends string>(value: unknown, allowed: T[]): T {
  check(typeof value === 'string' && allowed.some(option => option === value));
  return value as T;
}

function priority(value: unknown) {
  return choice(value, ['normal', 'high', 'urgent']);
}

/** Explicit allowlist for both old imports and new exports. Device IDs and image URIs stay local. */
function portableReminder(value: unknown): ReminderItem {
  const r = record(value);
  const common = { id: id(r.id), createdAt: timestamp(r.createdAt) };
  const rawText = string(r.rawText);
  const title = string(r.title);
  if ([rawText, title, r.keyCode, r.location, r.senderTag, r.sourceApp].some(v => typeof v === 'string' && isLoginOtp(v))) {
    return {
      ...common, title: '一次性验证码', rawText: '[验证码已隐藏]', sourceApp: '本机',
      category: 'noise', status: 'ignored', priority: 'normal', timeLabel: '已过滤',
      remindAt: null, reason: '验证码已在本机隐藏', engine: 'local', confidence: 1,
    };
  }
  const status = choice(r.status, ['pending', 'done', 'ignored']);
  const remindAt = r.remindAt == null ? null : timestamp(r.remindAt);
  check(status !== 'pending' || remindAt);
  check(typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1);
  const recurrence = r.recurrence == null || r.recurrence === 'none' ? undefined
    : choice(r.recurrence, ['daily', 'weekdays', 'weekly', 'monthly', 'yearly']);
  if (r.weeklyDays != null) check(recurrence === 'weekly' && validWeekdays(r.weeklyDays));
  if (r.repeatEvery != null) check(recurrence === 'daily' || recurrence === 'weekly');
  if (r.recurrenceClock != null) check(recurrence && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(string(r.recurrenceClock)));
  if (r.occurrenceHistory != null) check(Array.isArray(r.occurrenceHistory) && r.occurrenceHistory.length <= HISTORY_LIMIT);
  return {
    ...common, title, rawText, status, remindAt, recurrence,
    sourceApp: string(r.sourceApp), senderTag: optional(r.senderTag),
    category: choice(r.category, ['parcel', 'schedule', 'finance', 'travel', 'task', 'noise']),
    priority: priority(r.priority), timeLabel: string(r.timeLabel),
    recurrenceLabel: recurrence ? optional(r.recurrenceLabel) : undefined,
    recurrenceAnchor: recurrence && r.recurrenceAnchor ? timestamp(r.recurrenceAnchor) : undefined,
    monthlyDay: (recurrence === 'monthly' || recurrence === 'yearly') && r.monthlyDay != null
      ? integer(r.monthlyDay, 31, 1) : recurrence === 'monthly' ? getMonthlyDay(rawText) : undefined,
    weeklyDays: r.weeklyDays ? [...r.weeklyDays] : undefined,
    repeatEvery: r.repeatEvery != null ? integer(r.repeatEvery, MAX_INTERVAL, 1) : undefined,
    recurrenceClock: optional(r.recurrenceClock),
    recurrenceLead: recurrence && r.recurrenceLead != null ? integer(r.recurrenceLead, 1440, 1) : undefined,
    occurrenceHistory: r.occurrenceHistory?.map(entry => {
      const row = record(entry);
      return { due: timestamp(row.due), at: timestamp(row.at), action: choice(row.action, ['done', 'skipped']) };
    }),
    keyCode: optional(r.keyCode), location: optional(r.location), reason: string(r.reason),
    engine: choice(r.engine, ['llm', 'local', 'manual']), confidence: r.confidence,
    matchedRuleId: r.matchedRuleId ? id(r.matchedRuleId) : undefined,
    matchedRuleSummary: optional(r.matchedRuleSummary),
    completedAt: r.completedAt ? timestamp(r.completedAt) : undefined,
    fromImage: r.fromImage === true || !!r.imageUri || undefined,
  };
}

function portableRule(value: unknown): PreferenceRule {
  const r = record(value);
  check(typeof r.enabled === 'boolean' && string(r.pattern).trim());
  return {
    id: id(r.id), action: choice(r.action, ['always_keep', 'always_ignore']),
    matchField: choice(r.matchField, ['sender', 'keyword', 'category']),
    pattern: string(r.pattern), label: string(r.label), enabled: r.enabled,
    priorityOverride: r.priorityOverride == null ? undefined : priority(r.priorityOverride),
    hitCount: integer(r.hitCount, Number.MAX_SAFE_INTEGER),
    origin: choice(r.origin, ['user_feedback', 'manual', 'preset']), createdAt: timestamp(r.createdAt),
  };
}

function portablePreferences(value: unknown): PortablePreferences {
  const t = record(value);
  check(typeof t.quietHoursEnabled === 'boolean');
  return {
    parcelDefaultHour: integer(t.parcelDefaultHour, 23),
    parcelDefaultMinute: integer(t.parcelDefaultMinute, 59),
    meetingLeadMinutes: integer(t.meetingLeadMinutes, 1440),
    billRemindHour: integer(t.billRemindHour, 23),
    quietHoursEnabled: t.quietHoursEnabled,
    quietStartHour: integer(t.quietStartHour, 23),
    quietEndHour: integer(t.quietEndHour, 23),
    themePreference: choice(t.themePreference, ['system', 'light', 'dark']),
  };
}

export function makeBackup(items: ReminderItem[], rules: PreferenceRule[], timing: TimingPreferences): Backup {
  const reminders = items.map(portableReminder);
  // Older builds silently drop unfamiliar fields. Do not let them turn "every 3 days" into daily.
  const needsV3 = reminders.some(item => item.recurrence === 'yearly' || item.weeklyDays || item.repeatEvery ||
    item.recurrenceLead || item.recurrenceClock || item.occurrenceHistory);
  return {
    app: 'smart-reminder', version: needsV3 ? 3 : 2, exportedAt: new Date().toISOString(),
    reminders, preferenceRules: rules.map(portableRule),
    timingPreferences: portablePreferences(timing),
  };
}

export function parseBackup(text: string): Backup {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法读取 JSON，请选择完整的备份文件');
  }
  const raw = record(value);
  if (raw.app !== 'smart-reminder') throw new Error('请选择 Smart Reminder 的备份文件');
  if (raw.version != null && raw.version !== 1 && raw.version !== 2 && raw.version !== 3) throw new Error('暂不支持此备份版本');
  check(Array.isArray(raw.reminders) && Array.isArray(raw.preferenceRules));
  return {
    app: 'smart-reminder', version: raw.version === 3 ? 3 : 2, exportedAt: timestamp(raw.exportedAt),
    reminders: raw.reminders.map(portableReminder), preferenceRules: raw.preferenceRules.map(portableRule),
    timingPreferences: raw.timingPreferences == null ? undefined : portablePreferences(raw.timingPreferences),
  };
}

/** Merge only missing records. Local edits and locally disabled rules win on conflicts. */
export function planImport(backup: Backup, current: readonly ReminderItem[], rules: PreferenceRule[], now = new Date()) {
  const ids = new Set(current.map(r => r.id));
  const ruleIds = new Set(rules.map(r => r.id));
  const ruleKey = (r: PreferenceRule) => r.matchField + '/' + r.pattern.trim().toLowerCase();
  const patterns = new Set(rules.map(ruleKey));
  const reminders = backup.reminders.filter(item => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
  const preferenceRules = backup.preferenceRules.filter(rule => {
    if (ruleIds.has(rule.id) || patterns.has(ruleKey(rule))) return false;
    ruleIds.add(rule.id);
    patterns.add(ruleKey(rule));
    return true;
  });
  const pending = reminders.filter(item => item.status === 'pending');
  return {
    reminders, preferenceRules,
    skippedReminders: backup.reminders.length - reminders.length,
    skippedRules: backup.preferenceRules.length - preferenceRules.length,
    overdue: pending.filter(r => Date.parse(r.remindAt!) <= now.getTime()).length,
    future: pending.filter(r => !r.id.startsWith('seed-') && Date.parse(r.remindAt!) > now.getTime() + 2000).length,
  };
}
