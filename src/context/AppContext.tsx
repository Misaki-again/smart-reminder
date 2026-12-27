import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, useColorScheme } from 'react-native';

import { AppPalette, getAppPalette } from '@/constants/palette';
import { AI_PROVIDER_PRESETS, DEFAULT_AI_CONFIG } from '@/constants/providers';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import {
  buildSmartTitle,
  computeNextRecurrenceDate,
  formatFriendlyDateTime,
  RECURRENCE_LABELS,
  resolveChineseSchedule,
} from '@/services/localNlpEngine';
import {
  cancelReminderNotification,
  configureNotificationsOnce,
  exportJsonBackup,
  readClipboardText,
  scheduleReminderNotification,
  syncToSystemReminderOrCalendar,
  triggerHaptic,
} from '@/services/nativeBridge';
import {
  DEFAULT_TIMING_PREFERENCES,
  deriveRuleFromItem,
  parseNaturalLanguageRule,
} from '@/services/preferenceMemory';
import {
  loadLastHandledClipboard,
  loadProviderApiKey,
  loadStoredAIConfig,
  loadStoredReminders,
  loadStoredRules,
  loadStoredTiming,
  saveLastHandledClipboard,
  saveProviderApiKeyStorage,
  saveStoredAIConfig,
  saveStoredReminders,
  saveStoredRules,
  saveStoredTiming,
} from '@/services/storage';
import type {
  AIConfig,
  AIProviderId,
  AnalysisInput,
  MemoryRuleAction,
  PreferenceRule,
  ReminderItem,
  TimingPreferences,
  TriageBatchSummary,
} from '@/types/models';

const ALL_PROVIDERS: AIProviderId[] = [
  'deepseek',
  'qwen',
  'gemini',
  'openai',
  'custom',
  'local_only',
];

export interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

interface AppContextValue {
  ready: boolean;
  reminders: ReminderItem[];
  rules: PreferenceRule[];
  timing: TimingPreferences;
  aiConfig: AIConfig;
  apiKeys: Record<AIProviderId, string>;
  activeApiKey: string;
  isAnalyzing: boolean;
  clipboardCandidate: string | null;
  toast: ToastState | null;
  themeMode: 'light' | 'dark';
  palette: AppPalette;

  showToast: (msg: string, undo?: { label?: string; action: () => void }) => void;
  dismissToast: () => void;
  captureAndAnalyze: (input: AnalysisInput) => Promise<ReminderItem>;
  captureBatchAndAnalyze: (
    messages: { text: string; sourceApp?: string }[]
  ) => Promise<TriageBatchSummary>;
  teachPreferenceFromItem: (itemId: string, action: MemoryRuleAction) => Promise<void>;
  addNaturalRule: (input: string) => Promise<PreferenceRule | null>;
  toggleRule: (ruleId: string) => Promise<void>;
  deleteRule: (ruleId: string) => Promise<void>;

  completeReminder: (id: string) => Promise<void>;
  restoreReminder: (id: string) => Promise<void>;
  snoozeReminder: (id: string, minutes: number) => Promise<void>;
  snoozeToDate: (id: string, targetDate: Date, label?: string) => Promise<void>;
  updateReminder: (
    id: string,
    patch: Partial<
      Pick<
        ReminderItem,
        | 'title'
        | 'rawText'
        | 'category'
        | 'priority'
        | 'recurrence'
        | 'keyCode'
        | 'location'
        | 'remindAt'
      >
    >
  ) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
  syncReminderToSystem: (id: string) => Promise<void>;
  clearFilteredNoise: () => Promise<void>;
  backupDataNow: () => Promise<void>;

  selectAIProvider: (providerId: AIProviderId) => Promise<void>;
  updateAIConfig: (patch: Partial<AIConfig>) => Promise<void>;
  saveApiKey: (providerId: AIProviderId, key: string) => Promise<void>;
  updateTiming: (patch: Partial<TimingPreferences>) => Promise<void>;
  checkClipboardForMessage: () => Promise<void>;
  dismissClipboardCandidate: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();

  const [ready, setReady] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [rules, setRules] = useState<PreferenceRule[]>([]);
  const [timing, setTiming] = useState<TimingPreferences>(DEFAULT_TIMING_PREFERENCES);
  const [aiConfig, setAIConfig] = useState<AIConfig>(DEFAULT_AI_CONFIG);
  const [apiKeys, setApiKeys] = useState<Record<AIProviderId, string>>({
    deepseek: '',
    qwen: '',
    gemini: '',
    openai: '',
    custom: '',
    local_only: '',
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [clipboardCandidate, setClipboardCandidate] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledUrlRef = useRef<string>('');

  const themeMode: 'light' | 'dark' =
    timing.themePreference === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : timing.themePreference;

  const palette = useMemo(() => getAppPalette(themeMode), [themeMode]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback(
    (msg: string, undo?: { label?: string; action: () => void }) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({
        message: msg,
        undoLabel: undo ? undo.label || '撤销' : undefined,
        onUndo: undo
          ? () => {
              undo.action();
              setToast(null);
            }
          : undefined,
      });
      toastTimerRef.current = setTimeout(
        () => {
          setToast(null);
        },
        undo ? 4500 : 2800
      );
    },
    []
  );

  // Hydrate persistent state
  useEffect(() => {
    configureNotificationsOnce();
    (async () => {
      const [loadedReminders, loadedRules, loadedTiming, loadedAI] = await Promise.all([
        loadStoredReminders(),
        loadStoredRules(),
        loadStoredTiming(),
        loadStoredAIConfig(),
      ]);

      const keyEntries = await Promise.all(
        ALL_PROVIDERS.map(async (p) => [p, await loadProviderApiKey(p)] as const)
      );
      const keyMap = Object.fromEntries(keyEntries) as Record<AIProviderId, string>;

      setReminders(loadedReminders);
      setRules(loadedRules);
      setTiming(loadedTiming);
      setAIConfig(loadedAI);
      setApiKeys(keyMap);
      setReady(true);
    })();
  }, []);

  const activeApiKey = apiKeys[aiConfig.providerId] || '';

  const checkClipboardForMessage = useCallback(async () => {
    if (!timing.autoDetectClipboard) return;
    const text = await readClipboardText();
    if (!text || text.length < 6 || text.length > 500) return;
    if (/^https?:\/\/\S+$/.test(text) || /^smartremind(er)?:\/\//.test(text)) return;

    const lastHandled = await loadLastHandledClipboard();
    if (text === lastHandled) return;

    const alreadyExists = reminders.some((r) => r.rawText.trim() === text);
    if (alreadyExists) return;

    setClipboardCandidate(text);
  }, [reminders, timing.autoDetectClipboard]);

  const dismissClipboardCandidate = useCallback(async () => {
    if (clipboardCandidate) {
      await saveLastHandledClipboard(clipboardCandidate);
    }
    setClipboardCandidate(null);
  }, [clipboardCandidate]);

  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkClipboardForMessage();
      }
    });
    return () => sub.remove();
  }, [ready, checkClipboardForMessage]);

  const captureAndAnalyze = useCallback(
    async (input: AnalysisInput): Promise<ReminderItem> => {
      setIsAnalyzing(true);
      try {
        const result = await analyzeSmartMessage(
          input,
          aiConfig,
          activeApiKey,
          rules,
          timing
        );

        if (result.matchedRuleId) {
          setRules((prev) => {
            const updated = prev.map((r) =>
              r.id === result.matchedRuleId ? { ...r, hitCount: r.hitCount + 1 } : r
            );
            saveStoredRules(updated);
            return updated;
          });
        }

        const newItem: ReminderItem = {
          id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: result.title,
          rawText: input.text.trim() || result.title,
          sourceApp: input.sourceApp || (input.imageBase64 ? '截图识别' : '随手记'),
          senderTag: result.senderTag,
          category: result.category,
          priority: result.priority,
          status: result.keep ? 'pending' : 'ignored',
          remindAt: result.remindAt,
          timeLabel: result.timeLabel,
          recurrence: result.recurrence !== 'none' ? result.recurrence : undefined,
          recurrenceLabel: result.recurrenceLabel,
          keyCode: result.keyCode,
          location: result.location,
          reason: result.reason,
          engine: result.engine,
          matchedRuleId: result.matchedRuleId,
          matchedRuleSummary: result.matchedRuleSummary,
          imageUri: input.imageUri,
          confidence: result.confidence,
          createdAt: new Date().toISOString(),
        };

        if (newItem.status === 'pending' && timing.autoSchedulePush) {
          const notifId = await scheduleReminderNotification(newItem);
          if (notifId) {
            newItem.notificationId = notifId;
          }
        }

        setReminders((prev) => {
          const next = [newItem, ...prev];
          saveStoredReminders(next);
          return next;
        });

        if (clipboardCandidate && input.text.trim() === clipboardCandidate) {
          await saveLastHandledClipboard(clipboardCandidate);
          setClipboardCandidate(null);
        }

        await triggerHaptic(result.keep ? 'success' : 'light');
        return newItem;
      } finally {
        setIsAnalyzing(false);
      }
    },
    [activeApiKey, aiConfig, clipboardCandidate, rules, timing]
  );

  const captureBatchAndAnalyze = useCallback(
    async (
      messages: { text: string; sourceApp?: string }[]
    ): Promise<TriageBatchSummary> => {
      setIsAnalyzing(true);
      try {
        const createdItems: ReminderItem[] = [];
        const hitRuleIds: Record<string, number> = {};

        for (const msg of messages) {
          const clean = msg.text.trim();
          if (!clean) continue;
          const res = await analyzeSmartMessage(
            { text: clean, sourceApp: msg.sourceApp || '批量导入' },
            aiConfig,
            activeApiKey,
            rules,
            timing
          );
          if (res.matchedRuleId) {
            hitRuleIds[res.matchedRuleId] = (hitRuleIds[res.matchedRuleId] || 0) + 1;
          }
          const item: ReminderItem = {
            id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: res.title,
            rawText: clean,
            sourceApp: msg.sourceApp || '批量导入',
            senderTag: res.senderTag,
            category: res.category,
            priority: res.priority,
            status: res.keep ? 'pending' : 'ignored',
            remindAt: res.remindAt,
            timeLabel: res.timeLabel,
            recurrence: res.recurrence !== 'none' ? res.recurrence : undefined,
            recurrenceLabel: res.recurrenceLabel,
            keyCode: res.keyCode,
            location: res.location,
            reason: res.reason,
            engine: res.engine,
            matchedRuleId: res.matchedRuleId,
            matchedRuleSummary: res.matchedRuleSummary,
            confidence: res.confidence,
            createdAt: new Date().toISOString(),
          };
          if (item.status === 'pending' && timing.autoSchedulePush) {
            item.notificationId = await scheduleReminderNotification(item);
          }
          createdItems.push(item);
        }

        if (Object.keys(hitRuleIds).length > 0) {
          setRules((prev) => {
            const next = prev.map((r) =>
              hitRuleIds[r.id] ? { ...r, hitCount: r.hitCount + hitRuleIds[r.id] } : r
            );
            saveStoredRules(next);
            return next;
          });
        }

        if (createdItems.length > 0) {
          setReminders((prev) => {
            const next = [...createdItems, ...prev];
            saveStoredReminders(next);
            return next;
          });
        }

        const kept = createdItems.filter((i) => i.status === 'pending').length;
        const filtered = createdItems.length - kept;
        await triggerHaptic('success');

        return {
          total: createdItems.length,
          kept,
          filtered,
          items: createdItems,
        };
      } finally {
        setIsAnalyzing(false);
      }
    },
    [activeApiKey, aiConfig, rules, timing]
  );

  // Handle incoming iOS Shortcut Deep Links: smartreminder://capture?text=...&source=...
  useEffect(() => {
    if (!ready) return;

    const handleIncomingUrl = async (url: string | null) => {
      if (!url || handledUrlRef.current === url) return;
      const parsed = Linking.parse(url);
      const queryText =
        typeof parsed.queryParams?.text === 'string'
          ? parsed.queryParams.text
          : typeof parsed.queryParams?.capture === 'string'
          ? parsed.queryParams.capture
          : '';
      if (!queryText.trim()) return;

      handledUrlRef.current = url;
      const source =
        typeof parsed.queryParams?.source === 'string' && parsed.queryParams.source.trim()
          ? parsed.queryParams.source.trim()
          : 'iPhone 快捷指令';

      try {
        const created = await captureAndAnalyze({
          text: queryText,
          sourceApp: source,
        });
        showToast(
          created.status === 'pending'
            ? `快捷指令已捕获：${created.title}（${created.timeLabel}）`
            : `快捷指令已静默过滤：${created.title}`
        );
      } catch (e) {
        showToast(e instanceof Error ? e.message : '快捷指令解析失败');
      }
    };

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const sub = Linking.addEventListener('url', (event) => {
      handleIncomingUrl(event.url);
    });
    return () => sub.remove();
  }, [ready, captureAndAnalyze, showToast]);

  const teachPreferenceFromItem = useCallback(
    async (itemId: string, action: MemoryRuleAction) => {
      const target = reminders.find((r) => r.id === itemId);
      if (!target) return;

      const prevSnapshotReminders = reminders;
      const prevSnapshotRules = rules;

      const derived = deriveRuleFromItem(target, action);
      let finalRuleId = '';
      let finalRuleLabel = derived.label;

      setRules((prev) => {
        const existingIdx = prev.findIndex(
          (r) =>
            r.matchField === derived.matchField &&
            r.pattern.toLowerCase() === derived.pattern.toLowerCase()
        );
        let next: PreferenceRule[];
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          finalRuleId = existing.id;
          const updatedRule: PreferenceRule = {
            ...existing,
            action: derived.action,
            label: derived.label,
            priorityOverride: derived.priorityOverride,
            enabled: true,
            origin: 'user_feedback',
            hitCount: existing.hitCount + 1,
          };
          finalRuleLabel = updatedRule.label;
          next = [...prev];
          next[existingIdx] = updatedRule;
        } else {
          finalRuleId = `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const createdRule: PreferenceRule = {
            ...derived,
            id: finalRuleId,
            hitCount: 1,
            createdAt: new Date().toISOString(),
          };
          next = [createdRule, ...prev];
        }
        saveStoredRules(next);
        return next;
      });

      const undoCallback = () => {
        setReminders(prevSnapshotReminders);
        saveStoredReminders(prevSnapshotReminders);
        setRules(prevSnapshotRules);
        saveStoredRules(prevSnapshotRules);
      };

      if (action === 'always_ignore') {
        await cancelReminderNotification(target.notificationId);
        setReminders((prev) => {
          const next = prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  status: 'ignored' as const,
                  notificationId: undefined,
                  matchedRuleId: finalRuleId,
                  matchedRuleSummary: finalRuleLabel,
                  reason: `已按你的反馈记住：${finalRuleLabel}`,
                }
              : item
          );
          saveStoredReminders(next);
          return next;
        });
        await triggerHaptic('warning');
        showToast(`🧠 已记住：${finalRuleLabel}`, { action: undoCallback });
      } else {
        const promotedCategory =
          target.category === 'noise' ? 'task' : target.category;
        const schedule = resolveChineseSchedule(
          target.rawText,
          promotedCategory,
          'high',
          timing
        );
        const refreshedTitle =
          target.status === 'ignored' || /(已按偏好静默|营销推送|商业促销广告|已按你的偏好过滤|日常闲聊)/.test(target.title)
            ? buildSmartTitle(target.rawText, promotedCategory, target.keyCode, target.location)
            : target.title;
        const promoted: ReminderItem = {
          ...target,
          title: refreshedTitle,
          status: 'pending',
          category: promotedCategory,
          priority: 'high',
          remindAt: schedule.remindAt.toISOString(),
          timeLabel: schedule.timeLabel,
          matchedRuleId: finalRuleId,
          matchedRuleSummary: finalRuleLabel,
          reason: `已按你的反馈记住：${finalRuleLabel}`,
        };
        if (timing.autoSchedulePush) {
          promoted.notificationId = await scheduleReminderNotification(promoted);
        }
        setReminders((prev) => {
          const next = prev.map((item) => (item.id === itemId ? promoted : item));
          saveStoredReminders(next);
          return next;
        });
        await triggerHaptic('success');
        showToast(`⭐ 已记住并设提醒：${finalRuleLabel}`, { action: undoCallback });
      }
    },
    [reminders, rules, showToast, timing]
  );

  const addNaturalRule = useCallback(
    async (input: string): Promise<PreferenceRule | null> => {
      const parsed = parseNaturalLanguageRule(input);
      if (!parsed) return null;

      const created: PreferenceRule = {
        ...parsed,
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        hitCount: 0,
        createdAt: new Date().toISOString(),
      };

      setRules((prev) => {
        const next = [created, ...prev];
        saveStoredRules(next);
        return next;
      });
      await triggerHaptic('success');
      showToast(`🧠 新偏好已加入记忆库：${created.label}`);
      return created;
    },
    [showToast]
  );

  const toggleRule = useCallback(async (ruleId: string) => {
    setRules((prev) => {
      const next = prev.map((r) =>
        r.id === ruleId ? { ...r, enabled: !r.enabled } : r
      );
      saveStoredRules(next);
      return next;
    });
    await triggerHaptic('light');
  }, []);

  const deleteRule = useCallback(
    async (ruleId: string) => {
      const prevSnapshot = rules;
      setRules((prev) => {
        const next = prev.filter((r) => r.id !== ruleId);
        saveStoredRules(next);
        return next;
      });
      await triggerHaptic('light');
      showToast('已删除该条偏好规则', {
        action: () => {
          setRules(prevSnapshot);
          saveStoredRules(prevSnapshot);
        },
      });
    },
    [rules, showToast]
  );

  const completeReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const prevSnapshot = reminders;

      if (target.notificationId) {
        await cancelReminderNotification(target.notificationId);
      }

      // If recurring reminder, automatically roll over to next cycle!
      if (target.recurrence && target.recurrence !== 'none') {
        const nextDate = computeNextRecurrenceDate(target.remindAt, target.recurrence);
        if (nextDate) {
          const nextTimeLabel = formatFriendlyDateTime(nextDate);
          const nextItem: ReminderItem = {
            ...target,
            remindAt: nextDate.toISOString(),
            timeLabel: nextTimeLabel,
            notificationId: undefined,
          };
          if (timing.autoSchedulePush) {
            nextItem.notificationId = await scheduleReminderNotification(nextItem);
          }
          setReminders((prev) => {
            const next = prev.map((r) => (r.id === id ? nextItem : r));
            saveStoredReminders(next);
            return next;
          });
          await triggerHaptic('success');
          showToast(`🔁 已完成本次 · 下次已安排在 ${nextTimeLabel}`, {
            action: () => {
              setReminders(prevSnapshot);
              saveStoredReminders(prevSnapshot);
            },
          });
          return;
        }
      }

      setReminders((prev) => {
        const next = prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: 'done' as const,
                notificationId: undefined,
                completedAt: new Date().toISOString(),
              }
            : r
        );
        saveStoredReminders(next);
        return next;
      });
      await triggerHaptic('success');
      showToast('已完成该事项', {
        action: () => {
          setReminders(prevSnapshot);
          saveStoredReminders(prevSnapshot);
        },
      });
    },
    [reminders, showToast, timing.autoSchedulePush]
  );

  const restoreReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const baseDate =
        target.remindAt && new Date(target.remindAt).getTime() > Date.now()
          ? new Date(target.remindAt)
          : resolveChineseSchedule(
              target.rawText,
              target.category === 'noise' ? 'task' : target.category,
              target.priority,
              timing
            ).remindAt;

      const restoredCategory =
        target.category === 'noise' ? 'task' : target.category;
      const refreshedTitle =
        target.status === 'ignored' || /(已按偏好静默|营销推送|商业促销广告|已按你的偏好过滤|日常闲聊)/.test(target.title)
          ? buildSmartTitle(target.rawText, restoredCategory, target.keyCode, target.location)
          : target.title;
      const updated: ReminderItem = {
        ...target,
        title: refreshedTitle,
        status: 'pending',
        category: restoredCategory,
        remindAt: baseDate.toISOString(),
        timeLabel: formatFriendlyDateTime(baseDate),
      };
      if (timing.autoSchedulePush) {
        updated.notificationId = await scheduleReminderNotification(updated);
      }

      setReminders((prev) => {
        const next = prev.map((r) => (r.id === id ? updated : r));
        saveStoredReminders(next);
        return next;
      });
      await triggerHaptic('medium');
      showToast(`已恢复到待提醒（${updated.timeLabel}）`);
    },
    [reminders, showToast, timing]
  );

  const snoozeToDate = useCallback(
    async (id: string, targetDate: Date, label?: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const prevSnapshot = reminders;
      if (target.notificationId) {
        await cancelReminderNotification(target.notificationId);
      }
      const updated: ReminderItem = {
        ...target,
        status: 'pending',
        remindAt: targetDate.toISOString(),
        timeLabel: formatFriendlyDateTime(targetDate),
      };
      if (timing.autoSchedulePush) {
        updated.notificationId = await scheduleReminderNotification(updated);
      }
      setReminders((prev) => {
        const next = prev.map((r) => (r.id === id ? updated : r));
        saveStoredReminders(next);
        return next;
      });
      await triggerHaptic('light');
      showToast(
        label
          ? `⏰ 已延后至 ${updated.timeLabel} (${label})`
          : `⏰ 已延后至 ${updated.timeLabel}`,
        {
          action: () => {
            setReminders(prevSnapshot);
            saveStoredReminders(prevSnapshot);
          },
        }
      );
    },
    [reminders, showToast, timing.autoSchedulePush]
  );

  const snoozeReminder = useCallback(
    async (id: string, minutes: number) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const baseMs = Math.max(
        Date.now(),
        target.remindAt ? new Date(target.remindAt).getTime() : Date.now()
      );
      await snoozeToDate(id, new Date(baseMs + minutes * 60000));
    },
    [reminders, snoozeToDate]
  );

  const updateReminder = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          ReminderItem,
          | 'title'
          | 'rawText'
          | 'category'
          | 'priority'
          | 'recurrence'
          | 'keyCode'
          | 'location'
          | 'remindAt'
        >
      >
    ) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      if (target.notificationId) {
        await cancelReminderNotification(target.notificationId);
      }

      const nextRemindAt =
        patch.remindAt !== undefined ? patch.remindAt : target.remindAt;
      const nextTimeLabel = nextRemindAt
        ? formatFriendlyDateTime(new Date(nextRemindAt))
        : target.timeLabel;

      const nextRecurrence =
        patch.recurrence !== undefined ? patch.recurrence : target.recurrence;
      const nextRecurrenceLabel =
        nextRecurrence && nextRecurrence !== 'none'
          ? RECURRENCE_LABELS[nextRecurrence]
          : undefined;

      const updated: ReminderItem = {
        ...target,
        ...patch,
        recurrence: nextRecurrence === 'none' ? undefined : nextRecurrence,
        recurrenceLabel: nextRecurrenceLabel,
        remindAt: nextRemindAt,
        timeLabel: nextTimeLabel,
      };
      if (updated.status === 'pending' && timing.autoSchedulePush) {
        updated.notificationId = await scheduleReminderNotification(updated);
      }

      setReminders((prev) => {
        const next = prev.map((r) => (r.id === id ? updated : r));
        saveStoredReminders(next);
        return next;
      });
      await triggerHaptic('success');
      showToast('已保存修改');
    },
    [reminders, showToast, timing.autoSchedulePush]
  );

  const deleteReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      const prevSnapshot = reminders;
      if (target?.notificationId) {
        await cancelReminderNotification(target.notificationId);
      }
      setReminders((prev) => {
        const next = prev.filter((r) => r.id !== id);
        saveStoredReminders(next);
        return next;
      });
      await triggerHaptic('light');
      showToast('已删除该条记录', {
        action: () => {
          setReminders(prevSnapshot);
          saveStoredReminders(prevSnapshot);
        },
      });
    },
    [reminders, showToast]
  );

  const clearFilteredNoise = useCallback(async () => {
    const ignoredCount = reminders.filter((r) => r.status === 'ignored').length;
    if (ignoredCount === 0) return;
    const prevSnapshot = reminders;
    setReminders((prev) => {
      const next = prev.filter((r) => r.status !== 'ignored');
      saveStoredReminders(next);
      return next;
    });
    await triggerHaptic('medium');
    showToast(`已清空 ${ignoredCount} 条被拦截噪音`, {
      action: () => {
        setReminders(prevSnapshot);
        saveStoredReminders(prevSnapshot);
      },
    });
  }, [reminders, showToast]);

  const backupDataNow = useCallback(async () => {
    const payload = {
      app: 'smart-reminder',
      exportedAt: new Date().toISOString(),
      reminders,
      preferenceRules: rules,
      timingPreferences: timing,
    };
    const res = await exportJsonBackup(payload);
    showToast(res.message);
  }, [reminders, rules, showToast, timing]);

  const syncReminderToSystem = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      const res = await syncToSystemReminderOrCalendar(target);
      if (res.ok) {
        setReminders((prev) => {
          const next = prev.map((r) =>
            r.id === id ? { ...r, syncedToSystem: true } : r
          );
          saveStoredReminders(next);
          return next;
        });
        await triggerHaptic('success');
      } else {
        await triggerHaptic('warning');
      }
      showToast(res.message);
    },
    [reminders, showToast]
  );

  const selectAIProvider = useCallback(
    async (providerId: AIProviderId) => {
      const preset = AI_PROVIDER_PRESETS[providerId];
      const next: AIConfig = {
        ...aiConfig,
        providerId,
        baseUrl: preset.baseUrl || aiConfig.baseUrl,
        textModel: preset.textModel || aiConfig.textModel,
        visionModel: preset.visionModel || aiConfig.visionModel,
      };
      setAIConfig(next);
      await saveStoredAIConfig(next);
      await triggerHaptic('light');
    },
    [aiConfig]
  );

  const updateAIConfig = useCallback(
    async (patch: Partial<AIConfig>) => {
      const next = { ...aiConfig, ...patch };
      setAIConfig(next);
      await saveStoredAIConfig(next);
    },
    [aiConfig]
  );

  const saveApiKey = useCallback(
    async (providerId: AIProviderId, key: string) => {
      const trimmed = key.trim();
      setApiKeys((prev) => ({ ...prev, [providerId]: trimmed }));
      await saveProviderApiKeyStorage(providerId, trimmed);
      await triggerHaptic('success');
      showToast(trimmed ? '密钥已安全保存至本机加密存储' : '已清除该服务商密钥');
    },
    [showToast]
  );

  const updateTiming = useCallback(
    async (patch: Partial<TimingPreferences>) => {
      const next = { ...timing, ...patch };
      setTiming(next);
      await saveStoredTiming(next);
      await triggerHaptic('light');
    },
    [timing]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      reminders,
      rules,
      timing,
      aiConfig,
      apiKeys,
      activeApiKey,
      isAnalyzing,
      clipboardCandidate,
      toast,
      themeMode,
      palette,
      showToast,
      dismissToast,
      captureAndAnalyze,
      captureBatchAndAnalyze,
      teachPreferenceFromItem,
      addNaturalRule,
      toggleRule,
      deleteRule,
      completeReminder,
      restoreReminder,
      snoozeReminder,
      snoozeToDate,
      updateReminder,
      deleteReminder,
      syncReminderToSystem,
      clearFilteredNoise,
      backupDataNow,
      selectAIProvider,
      updateAIConfig,
      saveApiKey,
      updateTiming,
      checkClipboardForMessage,
      dismissClipboardCandidate,
    }),
    [
      ready,
      reminders,
      rules,
      timing,
      aiConfig,
      apiKeys,
      activeApiKey,
      isAnalyzing,
      clipboardCandidate,
      toast,
      themeMode,
      palette,
      showToast,
      dismissToast,
      captureAndAnalyze,
      captureBatchAndAnalyze,
      teachPreferenceFromItem,
      addNaturalRule,
      toggleRule,
      deleteRule,
      completeReminder,
      restoreReminder,
      snoozeReminder,
      snoozeToDate,
      updateReminder,
      deleteReminder,
      syncReminderToSystem,
      clearFilteredNoise,
      backupDataNow,
      selectAIProvider,
      updateAIConfig,
      saveApiKey,
      updateTiming,
      checkClipboardForMessage,
      dismissClipboardCandidate,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useSmartRemind(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useSmartRemind must be used within AppProvider');
  }
  return ctx;
}
