import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { AI_PROVIDER_PRESETS, DEFAULT_AI_CONFIG } from '@/constants/providers';
import { HISTORY_LIMIT, validInterval, validMonthDay, validWeekdays } from '@/services/recurrence';
import { getMonthlyDay } from '@/services/recurrenceText';
import {
  DEFAULT_TIMING_PREFERENCES,
  INITIAL_PREFERENCE_RULES,
  isLoginOtp,
} from '@/services/preferenceMemory';
import type {
  AIConfig,
  AIProviderId,
  PreferenceRule,
  ReminderItem,
  TimingPreferences,
} from '@/types/models';

const KEYS = {
  REMINDERS: 'sr_reminders_v1',
  RULES: 'sr_pref_rules_v1',
  TIMING: 'sr_timing_v1',
  AI_CONFIG: 'sr_ai_config_v1',
  LAST_CLIPBOARD: 'sr_last_clip_v1',
};

function apiKeyStorageName(providerId: AIProviderId): string {
  return `sr_apikey_${providerId}`;
}

// Only a missing key means first use. Never overwrite an unreadable collection.
async function loadCollection<T>(
  key: string,
  initial: () => T[],
  validate: (entry: T) => boolean
): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) {
    const items = initial();
    await AsyncStorage.setItem(key, JSON.stringify(items));
    return items;
  }
  const items: unknown = JSON.parse(raw);
  if (!Array.isArray(items) || !items.every((entry) => entry && validate(entry))) {
    throw new Error('本地记录格式错误');
  }
  return items;
}

function readableSchedule(item: ReminderItem) {
  const history = item.occurrenceHistory;
  return (item.weeklyDays === undefined || validWeekdays(item.weeklyDays)) &&
    (item.monthlyDay == null || validMonthDay(item.monthlyDay)) &&
    (item.repeatEvery === undefined || validInterval(item.repeatEvery)) &&
    (item.recurrenceClock === undefined || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(item.recurrenceClock)) &&
    (item.recurrenceLead === undefined || (Number.isInteger(item.recurrenceLead) &&
      item.recurrenceLead > 0 && item.recurrenceLead <= 1440)) &&
    (history === undefined || (Array.isArray(history) && history.length <= HISTORY_LIMIT &&
      history.every(row => row && ['done', 'skipped'].includes(row.action) &&
        Number.isFinite(Date.parse(row.at)) && Number.isFinite(Date.parse(row.due)))));
}

export async function loadStoredReminders(): Promise<ReminderItem[]> {
  const items = await loadCollection<ReminderItem>(KEYS.REMINDERS, () => [],
    (item) => typeof item.id === 'string' && typeof item.rawText === 'string' &&
      typeof item.title === 'string' && typeof item.reason === 'string' &&
      typeof item.timeLabel === 'string' && ['pending', 'ignored', 'done'].includes(item.status) && readableSchedule(item));
  // Hide previously filtered codes from the UI and JSON export on upgrade.
  return items.map(item => {
    if (item.status === 'ignored' && isLoginOtp(item.rawText)) {
      return { ...item, rawText: '[验证码已隐藏]', title: '一次性验证码', keyCode: undefined,
        imageUri: undefined, senderTag: undefined, reason: '已在本机隐藏验证码' };
    }
    if (item.recurrence === 'none') {
      item.recurrence = undefined;
      item.recurrenceLabel = undefined;
    }
    if (item.recurrence === 'monthly' && !item.monthlyDay) item.monthlyDay = getMonthlyDay(item.rawText);
    return item.imageUri?.startsWith('data:') ? { ...item, imageUri: undefined, fromImage: true } : item;
  });
}

export async function saveStoredReminders(items: ReminderItem[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.REMINDERS, JSON.stringify(items));
}

export async function loadStoredRules(): Promise<PreferenceRule[]> {
  return loadCollection<PreferenceRule>(KEYS.RULES, () => INITIAL_PREFERENCE_RULES,
    (rule) => typeof rule.id === 'string' && typeof rule.pattern === 'string' &&
      typeof rule.label === 'string');
}

export async function saveStoredRules(rules: PreferenceRule[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.RULES, JSON.stringify(rules));
}

async function loadSettings<T extends object>(key: string, defaults: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return defaults;
  const settings = JSON.parse(raw);
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('本地配置格式错误');
  }
  return { ...defaults, ...settings };
}

export async function loadStoredTiming(): Promise<TimingPreferences> {
  // Older versions kept dismissed clipboard text in plain storage even after opting out.
  await AsyncStorage.removeItem(KEYS.LAST_CLIPBOARD).catch(() => {});
  return loadSettings(KEYS.TIMING, DEFAULT_TIMING_PREFERENCES);
}

export async function saveStoredTiming(timing: TimingPreferences): Promise<void> {
  await AsyncStorage.setItem(KEYS.TIMING, JSON.stringify(timing));
}

export async function loadStoredAIConfig(): Promise<AIConfig> {
  const config = await loadSettings(KEYS.AI_CONFIG, DEFAULT_AI_CONFIG);
  if (!Object.prototype.hasOwnProperty.call(AI_PROVIDER_PRESETS, config.providerId) ||
      ![config.baseUrl, config.visionModel, config.textModel].every(value => typeof value === 'string')) {
    throw new Error('无法读取 AI 配置');
  }
  return AI_PROVIDER_PRESETS[config.providerId].supportsVision ? config : { ...config, visionModel: '' };
}

export async function saveStoredAIConfig(config: AIConfig): Promise<void> {
  await AsyncStorage.setItem(KEYS.AI_CONFIG, JSON.stringify(config));
}

const KEY_RECORD = 'endpoint-v1:';

export async function loadProviderApiKey(providerId: AIProviderId, baseUrl: string): Promise<string> {
  const keyName = apiKeyStorageName(providerId);
  if (Platform.OS === 'web') {
    // Remove plaintext left by earlier builds. New keys live only in React state.
    await AsyncStorage.removeItem(keyName);
    return '';
  }
  const raw = (await SecureStore.getItemAsync(keyName)) || '';
  if (!raw.startsWith(KEY_RECORD)) return raw; // Previous versions used one raw key per provider.
  try {
    const record = JSON.parse(raw.slice(KEY_RECORD.length));
    return record.baseUrl === baseUrl && typeof record.key === 'string' ? record.key : '';
  } catch {
    return '';
  }
}

export async function saveProviderApiKeyStorage(
  providerId: AIProviderId, value: string, baseUrl: string
): Promise<void> {
  if (Platform.OS === 'web') return;
  const keyName = apiKeyStorageName(providerId);
  if (value.trim()) {
    await SecureStore.setItemAsync(keyName, KEY_RECORD + JSON.stringify({ baseUrl, key: value.trim() }));
  } else {
    await SecureStore.deleteItemAsync(keyName);
  }
}

/** Bind credentials to the endpoint before activating it. Configuration storage never receives the key. */
export async function saveRecognitionSettings(next: AIConfig, key: string, previous: AIConfig, previousKey: string) {
  const { providerId, baseUrl } = next;
  if (providerId === 'local_only') return saveStoredAIConfig(next);
  await saveProviderApiKeyStorage(providerId, key, baseUrl);
  try {
    await saveStoredAIConfig(next);
  } catch (error) {
    await saveProviderApiKeyStorage(providerId, previousKey, previous.baseUrl);
    throw error;
  }
}
