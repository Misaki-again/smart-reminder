import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { DEFAULT_AI_CONFIG } from '@/constants/providers';
import { createSeedReminders } from '@/constants/samples';
import {
  DEFAULT_TIMING_PREFERENCES,
  INITIAL_PREFERENCE_RULES,
} from '@/services/preferenceMemory';
import {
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

export async function loadStoredReminders(): Promise<ReminderItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.REMINDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  const seeded = createSeedReminders();
  await saveStoredReminders(seeded);
  return seeded;
}

export async function saveStoredReminders(items: ReminderItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.REMINDERS, JSON.stringify(items));
  } catch {}
}

export async function loadStoredRules(): Promise<PreferenceRule[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.RULES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  await saveStoredRules(INITIAL_PREFERENCE_RULES);
  return INITIAL_PREFERENCE_RULES;
}

export async function saveStoredRules(rules: PreferenceRule[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.RULES, JSON.stringify(rules));
  } catch {}
}

export async function loadStoredTiming(): Promise<TimingPreferences> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.TIMING);
    if (raw) {
      return { ...DEFAULT_TIMING_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {}
  return DEFAULT_TIMING_PREFERENCES;
}

export async function saveStoredTiming(timing: TimingPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.TIMING, JSON.stringify(timing));
  } catch {}
}

export async function loadStoredAIConfig(): Promise<AIConfig> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.AI_CONFIG);
    if (raw) {
      return { ...DEFAULT_AI_CONFIG, ...JSON.parse(raw) };
    }
  } catch {}
  return DEFAULT_AI_CONFIG;
}

export async function saveStoredAIConfig(config: AIConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.AI_CONFIG, JSON.stringify(config));
  } catch {}
}

export async function loadProviderApiKey(providerId: AIProviderId): Promise<string> {
  const keyName = apiKeyStorageName(providerId);
  try {
    if (Platform.OS !== 'web') {
      return (await SecureStore.getItemAsync(keyName)) || '';
    }
    return (await AsyncStorage.getItem(keyName)) || '';
  } catch {
    return '';
  }
}

export async function saveProviderApiKeyStorage(
  providerId: AIProviderId,
  value: string
): Promise<void> {
  const keyName = apiKeyStorageName(providerId);
  const trimmed = value.trim();
  try {
    if (Platform.OS !== 'web') {
      if (trimmed) {
        await SecureStore.setItemAsync(keyName, trimmed);
      } else {
        await SecureStore.deleteItemAsync(keyName);
      }
    } else if (trimmed) {
      await AsyncStorage.setItem(keyName, trimmed);
    } else {
      await AsyncStorage.removeItem(keyName);
    }
  } catch {}
}

export async function loadLastHandledClipboard(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(KEYS.LAST_CLIPBOARD)) || '';
  } catch {
    return '';
  }
}

export async function saveLastHandledClipboard(text: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.LAST_CLIPBOARD, text);
  } catch {}
}
