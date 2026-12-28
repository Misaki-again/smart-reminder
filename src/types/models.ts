export type ReminderCategory =
  | 'parcel'
  | 'schedule'
  | 'finance'
  | 'travel'
  | 'task'
  | 'noise';

export type ReminderPriority = 'urgent' | 'high' | 'normal';

export type ReminderStatus = 'pending' | 'ignored' | 'done';

export type AnalysisEngineType = 'llm' | 'local' | 'manual';

export type RecurrenceFrequency =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'yearly';

export interface RecurrenceOptions {
  /** Step in calendar days or Monday-based weeks. Missing means one. */
  repeatEvery?: number;
  /** ISO weekdays, Monday = 1 through Sunday = 7. */
  weeklyDays?: number[];
  /** Requested day of month for monthly and annual plans, even after clamping. */
  monthlyDay?: number;
}

export interface RecurrenceSchedule extends RecurrenceOptions {
  /** Original trigger before a one-off snooze or a shortened first lead. */
  recurrenceAnchor?: string;
  /** Compute on the event's weekday, even when its alert is the night before. */
  recurrenceLead?: number;
  /** Preserve the intended clock across a missing hour at the DST transition. */
  recurrenceClock?: string;
}

export interface OccurrenceRecord {
  due: string;
  at: string;
  action: 'done' | 'skipped';
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ReminderItem extends RecurrenceSchedule {
  id: string;
  title: string;
  rawText: string;
  sourceApp: string;
  senderTag?: string;
  category: ReminderCategory;
  priority: ReminderPriority;
  status: ReminderStatus;
  /** ISO 8601 timestamp when reminder should fire */
  remindAt: string | null;
  /** Human-readable schedule summary */
  timeLabel: string;
  /** Recurring reminder cycle if detected */
  recurrence?: RecurrenceFrequency;
  recurrenceLabel?: string;
  /** Most recent explicit actions only. Never copy the source message or credential. */
  occurrenceHistory?: OccurrenceRecord[];
  /** Pickup code, train/flight code, amount, room number, etc. */
  keyCode?: string;
  location?: string;
  reason: string;
  engine: AnalysisEngineType;
  matchedRuleId?: string;
  matchedRuleSummary?: string;
  notificationId?: string;
  syncedToSystem?: boolean;
  /** Older builds stored attachment URIs. New records only retain the source flag. */
  imageUri?: string;
  fromImage?: boolean;
  confidence: number;
  createdAt: string;
  completedAt?: string;
}

export type MemoryRuleAction = 'always_keep' | 'always_ignore';
export type MemoryRuleMatchField = 'sender' | 'keyword' | 'category';

export interface PreferenceRule {
  id: string;
  action: MemoryRuleAction;
  matchField: MemoryRuleMatchField;
  pattern: string;
  label: string;
  priorityOverride?: ReminderPriority;
  enabled: boolean;
  hitCount: number;
  origin: 'user_feedback' | 'manual' | 'preset';
  createdAt: string;
}

export interface TimingPreferences {
  /** Default evening reminder hour for parcels without explicit deadline (e.g. 18:30) */
  parcelDefaultHour: number;
  parcelDefaultMinute: number;
  /** Minutes before a scheduled meeting/event to alert */
  meetingLeadMinutes: number;
  /** Morning hour for bill/deadline reminders */
  billRemindHour: number;
  /** Defer non-urgent late-night notifications to next morning */
  quietHoursEnabled: boolean;
  quietStartHour: number;
  quietEndHour: number;
  /** Check clipboard on foreground / home visit */
  autoDetectClipboard: boolean;
  /** Automatically schedule iOS local notification */
  autoSchedulePush: boolean;
  /** Only show a generic label in new local notifications. */
  hideNotificationDetails: boolean;
  /** Light / Dark / System appearance */
  themePreference: ThemePreference;
}

export type AIProviderId =
  | 'deepseek'
  | 'qwen'
  | 'gemini'
  | 'openai'
  | 'custom'
  | 'local_only';

export interface AIConfig {
  providerId: AIProviderId;
  baseUrl: string;
  textModel: string;
  visionModel: string;
  providerSettings?: Partial<Record<AIProviderId, {
    baseUrl: string;
    textModel: string;
    visionModel: string;
  }>>;
  enableFallbackToLocal: boolean;
  temperature: number;
}

export interface AnalysisResult extends RecurrenceSchedule {
  redactInput?: boolean;
  keep: boolean;
  title: string;
  senderTag?: string;
  category: ReminderCategory;
  priority: ReminderPriority;
  remindAt: string | null;
  timeLabel: string;
  recurrence: RecurrenceFrequency;
  recurrenceLabel?: string;
  keyCode?: string;
  location?: string;
  reason: string;
  confidence: number;
  engine: AnalysisEngineType;
  matchedRuleId?: string;
  matchedRuleSummary?: string;
}

export interface AnalysisInput {
  text: string;
  sourceApp?: string;
  imageBase64?: string;
  imageMimeType?: string;
  imageUri?: string;
  now?: Date;
}
