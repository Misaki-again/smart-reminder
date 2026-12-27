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
import { AppState, Platform, useColorScheme } from 'react-native';

import { AppPalette, getAppPalette } from '@/constants/palette';
import { switchProvider, DEFAULT_AI_CONFIG } from '@/constants/providers';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import {
  buildSmartTitle,
  computeNextRecurrenceDate,
  getMonthlyDay,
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
  isLoginOtp,
  parseNaturalLanguageRule,
} from '@/services/preferenceMemory';
import { buildReminder, createReminderStore, notificationNote } from '@/services/reminderStore';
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
  now: Date;
  loadFailed: boolean;
  retryLoad: () => void;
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
  ) => Promise<boolean | undefined>;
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

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 60_000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const [ready, setReady] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [store] = useState(() => createReminderStore({
    save: saveStoredReminders,
    publish: setReminders,
    schedule: scheduleReminderNotification,
    cancel: cancelReminderNotification,
  }));
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryLoad = useCallback(() => {
    setLoadFailed(false);
    setAttempt(n => n + 1);
  }, []);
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
  const [pendingAnalyses, setPendingAnalyses] = useState(0);
  const isAnalyzing = pendingAnalyses > 0;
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
              dismissToast();
              undo.action();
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
    [dismissToast]
  );

  const rulesRef = useRef<PreferenceRule[]>([]);
  const ruleWrites = useRef(Promise.resolve());
  const changeRules = useCallback((change: (current: PreferenceRule[]) => PreferenceRule[]) => {
    const next = change(rulesRef.current);
    rulesRef.current = next;
    setRules(next);
    ruleWrites.current = ruleWrites.current
      .then(() => saveStoredRules(next))
      .catch(() => showToast('偏好修改仅在本次使用期间有效，写入失败'));
  }, [showToast]);

  // Hydrate persistent state
  useEffect(() => {
    let active = true;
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

      if (!active) return;
      store.hydrate(loadedReminders);
      rulesRef.current = loadedRules;
      setRules(loadedRules);
      setTiming(loadedTiming);
      setAIConfig(loadedAI);
      setApiKeys(keyMap);
      setReady(true);
    })().catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [attempt, store]);

  const activeApiKey = apiKeys[aiConfig.providerId] || '';

  const checkClipboardForMessage = useCallback(async () => {
    if (!timing.autoDetectClipboard) return;
    const text = await readClipboardText();
    if (!text || isLoginOtp(text) || text.length < 6 || text.length > 500) return;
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

  const captureInputs = useCallback(async (inputs: AnalysisInput[]) => {
    setPendingAnalyses(count => count + 1);
    try {
      const items: ReminderItem[] = [];
      const hits = new Map<string, number>();
      // Finish all analyses first. A failed request must not leave orphan notifications.
      for (const input of inputs) {
        const result = await analyzeSmartMessage(input, aiConfig, activeApiKey, rules, timing);
        items.push(buildReminder(input, result));
        const ruleId = result.matchedRuleId;
        if (ruleId) hits.set(ruleId, (hits.get(ruleId) ?? 0) + 1);
      }
      if (!items.length) return [];
      const { saved } = await store.commit(items.map(after => ({ after })), timing.autoSchedulePush);
      if (hits.size) {
        changeRules(current => current.map(rule => hits.has(rule.id)
          ? { ...rule, hitCount: rule.hitCount + hits.get(rule.id)! } : rule));
      }
      await triggerHaptic(saved.some(item => item.status === 'pending') ? 'success' : 'light');
      return saved;
    } finally {
      setPendingAnalyses(count => count - 1);
    }
  }, [activeApiKey, aiConfig, changeRules, rules, store, timing]);

  const captureAndAnalyze = useCallback(async (input: AnalysisInput) => {
    const [created] = await captureInputs([input]);
    if (clipboardCandidate && input.text.trim() === clipboardCandidate) {
      await saveLastHandledClipboard(clipboardCandidate);
      setClipboardCandidate(null);
    }
    return created;
  }, [captureInputs, clipboardCandidate]);

  const captureBatchAndAnalyze = useCallback(
    async (messages: { text: string; sourceApp?: string }[]): Promise<TriageBatchSummary> => {
      const items = await captureInputs(messages.filter(msg => msg.text.trim()).map(msg => ({
        text: msg.text.trim(), sourceApp: msg.sourceApp || '批量导入',
      })));
      const kept = items.filter(item => item.status === 'pending').length;
      return { total: items.length, kept, filtered: items.length - kept, items };
    },
    [captureInputs]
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
            ? `快捷指令已捕获：${created.title}（${created.timeLabel}）${notificationNote([created])}`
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

  const changeReminders = useCallback(async (
    changes: Parameters<typeof store.commit>[0],
    message: string,
    options: { undoable?: boolean; onCommit?: () => void; onUndo?: () => void } = {}
  ) => {
    const commit = async (edits: typeof changes) => {
      try {
        return await store.commit(edits, timing.autoSchedulePush);
      } catch {
        showToast('无法保存，请检查本地存储或刷新后重试');
        return null;
      }
    };
    const result = await commit(changes);
    if (!result) return false;
    options.onCommit?.();
    const undo = async () => {
      const restored = await commit(result.undo);
      if (!restored) return;
      options.onUndo?.();
      const note = notificationNote(restored.saved);
      if (note) showToast('已撤销' + note);
    };
    showToast(message + notificationNote(result.saved), options.undoable ? { action: undo } : undefined);
    await triggerHaptic('light');
    return true;
  }, [showToast, store, timing.autoSchedulePush]);

  const teachPreferenceFromItem = useCallback(
    async (itemId: string, action: MemoryRuleAction) => {
      const target = reminders.find(r => r.id === itemId);
      if (!target) return;
      const derived = deriveRuleFromItem(target, action);
      const previous = rules.find(r =>
        r.matchField === derived.matchField && r.pattern.toLowerCase() === derived.pattern.toLowerCase()
      );
      const learned: PreferenceRule = {
        ...derived,
        id: previous?.id ?? `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: previous?.createdAt ?? new Date().toISOString(),
        hitCount: (previous?.hitCount ?? 0) + 1,
      };
      const updated: ReminderItem = {
        ...target,
        matchedRuleId: learned.id,
        matchedRuleSummary: learned.label,
        reason: '已按你的反馈记住：' + learned.label,
        status: action === 'always_ignore' ? 'ignored' : 'pending',
      };
      if (action === 'always_keep') {
        const category = target.category === 'noise' ? 'task' : target.category;
        const schedule = resolveChineseSchedule(target.rawText, category, 'high', timing);
        updated.category = category;
        updated.priority = 'high';
        if (target.status === 'ignored') {
          updated.title = buildSmartTitle(target.rawText, category, target.keyCode, target.location);
        }
        updated.remindAt = schedule.remindAt.toISOString();
        updated.timeLabel = schedule.timeLabel;
      }

      await changeReminders([{ before: target, after: updated }], '已记住：' + learned.label, {
        undoable: true,
        onCommit: () => changeRules(current => previous
          ? current.map(r => r.id === learned.id ? learned : r) : [learned, ...current]),
        onUndo: () => changeRules(current => current.flatMap(r => {
          if (r.id !== learned.id) return r;
          return previous ? { ...previous, hitCount: Math.max(0, r.hitCount - 1) } : [];
        })),
      });
    },
    [changeReminders, changeRules, reminders, rules, timing]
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

      changeRules(current => [created, ...current]);
      await triggerHaptic('success');
      showToast('🧠 新偏好已加入记忆库：' + created.label);
      return created;
    },
    [changeRules, showToast]
  );

  const toggleRule = useCallback(async (ruleId: string) => {
    changeRules(current => current.map(r =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    ));
    await triggerHaptic('light');
  }, [changeRules]);

  const deleteRule = useCallback(async (ruleId: string) => {
    const removed = rules.find(r => r.id === ruleId);
    if (!removed) return;
    changeRules(current => current.filter(r => r.id !== ruleId));
    await triggerHaptic('light');
    showToast('已删除该条偏好规则', {
      action: () => changeRules(current => [removed, ...current]),
    });
  }, [changeRules, rules, showToast]);

  const completeReminder = useCallback(async (id: string) => {
    const target = reminders.find(r => r.id === id);
    if (!target) return;
    const monthlyDay = target.recurrence === 'monthly'
      ? target.monthlyDay ?? getMonthlyDay(target.rawText) ??
        (target.remindAt ? new Date(target.remindAt).getDate() : undefined)
      : undefined;
    const nextDate = computeNextRecurrenceDate(
      target.remindAt, target.recurrence ?? 'none', new Date(), monthlyDay
    );
    const after: ReminderItem = nextDate ? {
      ...target, monthlyDay,
      remindAt: nextDate.toISOString(),
      timeLabel: formatFriendlyDateTime(nextDate),
    } : { ...target, status: 'done', completedAt: new Date().toISOString() };
    await changeReminders([{ before: target, after }],
      nextDate ? '🔁 已打卡，下次为' + after.timeLabel : '已完成该事项',
      { undoable: true });
  }, [changeReminders, reminders]);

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
      await changeReminders([{ before: target, after: updated }], '已恢复到待提醒（' + updated.timeLabel + '）');
    },
    [changeReminders, reminders, timing]
  );

  const snoozeToDate = useCallback(
    async (id: string, targetDate: Date, label?: string) => {
      const target = reminders.find(r => r.id === id);
      if (!target) return;
      if (targetDate.getTime() <= Math.max(Date.now(), Date.parse(target.remindAt || '') || 0)) {
        showToast('请选择晚于原提醒和当前时间的日期');
        return;
      }
      const after: ReminderItem = {
        ...target, status: 'pending',
        remindAt: targetDate.toISOString(),
        timeLabel: formatFriendlyDateTime(targetDate),
      };
      await changeReminders([{ before: target, after }],
        '⏰ 已延后至 ' + after.timeLabel + (label ? ' (' + label + ')' : ''), { undoable: true });
    },
    [changeReminders, reminders, showToast]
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
        monthlyDay: nextRecurrence !== 'monthly' ? undefined
          : target.recurrence === 'monthly' && target.remindAt === nextRemindAt
            ? target.monthlyDay ?? getMonthlyDay(target.rawText)
            : nextRemindAt ? new Date(nextRemindAt).getDate() : undefined,
        remindAt: nextRemindAt,
        timeLabel: nextTimeLabel,
      };
      return changeReminders([{ before: target, after: updated }], '已保存修改');
    },
    [changeReminders, reminders]
  );

  const deleteReminder = useCallback(async (id: string) => {
    const before = reminders.find(r => r.id === id);
    if (before) await changeReminders([{ before }], '已删除该条记录', { undoable: true });
  }, [changeReminders, reminders]);

  const clearFilteredNoise = useCallback(async () => {
    const ignored = reminders.filter(r => r.status === 'ignored');
    if (ignored.length) {
      await changeReminders(ignored.map(before => ({ before })),
        `已清空 ${ignored.length} 条被拦截噪音`, { undoable: true });
    }
  }, [changeReminders, reminders]);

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
        await changeReminders([{
          before: target, after: { ...target, syncedToSystem: true }, keepNotification: true,
        }], res.message);
      } else {
        await triggerHaptic('warning');
        showToast(res.message);
      }
    },
    [changeReminders, reminders, showToast]
  );

  const selectAIProvider = useCallback(
    async (providerId: AIProviderId) => {
      const next = switchProvider(aiConfig, providerId);
      setAIConfig(next);
      await saveStoredAIConfig(next).catch(() => showToast('服务商配置未能保存'));
      await triggerHaptic('light');
    },
    [aiConfig, showToast]
  );

  const updateAIConfig = useCallback(
    async (patch: Partial<AIConfig>) => {
      const next = { ...aiConfig, ...patch };
      setAIConfig(next);
      await saveStoredAIConfig(next).catch(() => showToast('模型配置未能保存'));
    },
    [aiConfig, showToast]
  );

  const saveApiKey = useCallback(
    async (providerId: AIProviderId, key: string) => {
      const trimmed = key.trim();
      try {
        await saveProviderApiKeyStorage(providerId, trimmed);
      } catch {
        showToast('密钥存储失败，请重试');
        return;
      }
      setApiKeys(prev => ({ ...prev, [providerId]: trimmed }));
      await triggerHaptic('success');
      showToast(!trimmed ? '已清除该服务商密钥' : Platform.OS === 'web'
        ? '密钥仅在当前页面有效，刷新后清除' : '密钥已保存至本机安全存储');
    },
    [showToast]
  );

  const updateTiming = useCallback(
    async (patch: Partial<TimingPreferences>) => {
      const next = { ...timing, ...patch };
      setTiming(next);
      await saveStoredTiming(next).catch(() => showToast('时间偏好未能保存'));
      await triggerHaptic('light');
    },
    [showToast, timing]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      now,
      loadFailed,
      retryLoad,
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
      now,
      loadFailed,
      retryLoad,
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
