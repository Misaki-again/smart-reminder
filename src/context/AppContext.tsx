import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';

import { AppPalette, getAppPalette } from '@/constants/palette';
import { switchProvider, DEFAULT_AI_CONFIG } from '@/constants/providers';
import { planImport, type Backup, type ImportOptions } from '@/services/backup';
import {
  existingMessages, messageKey, prepareBatch, shortcutInput, validateCapture, type ReviewRow,
} from '@/services/captureReview';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import {
  buildSmartTitle,
  formatFriendlyDateTime,
  resolveChineseSchedule,
} from '@/services/localNlpEngine';
import {
  cancelReminderNotification,
  configureNotificationsOnce,
  getNotificationRepairs,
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
  sameCondition,
} from '@/services/preferenceMemory';
import { minutesFrom } from '@/services/localCalendar';
import {
  editOccurrence, finishOccurrence, postpone, restoredTitle, validateDraft, type ReminderDraft,
} from '@/services/reminderEdits';
import { buildManualReminder, buildReminder, createReminderStore, notificationNote } from '@/services/reminderStore';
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
  reviewBatch: (inputs: AnalysisInput[]) => Promise<ReviewRow[]>;
  saveBatch: (items: ReminderItem[]) => Promise<ReminderItem[]>;
  teachPreferenceFromItem: (itemId: string, action: MemoryRuleAction) => Promise<void>;
  addNaturalRule: (input: string) => Promise<PreferenceRule | null>;
  toggleRule: (ruleId: string) => Promise<void>;
  deleteRule: (ruleId: string) => Promise<void>;

  completeReminder: (id: string) => Promise<void>;
  restoreReminder: (id: string) => Promise<void>;
  snoozeReminder: (id: string, minutes: number) => Promise<void>;
  snoozeToDate: (id: string, targetDate: Date, label?: string) => Promise<void>;
  saveReminder: (draft: ReminderDraft, before?: ReminderItem) => Promise<boolean>;
  deleteReminder: (id: string) => Promise<void>;
  syncReminderToSystem: (id: string) => Promise<void>;
  clearFilteredNoise: () => Promise<void>;
  importBackup: (backup: Backup, options: ImportOptions) => Promise<string>;
  repairNotifications: () => Promise<void>;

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
  const processing = useRef(new Set<string>());
  const exporting = useRef(new Set<string>());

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
  const timingRef = useRef(DEFAULT_TIMING_PREFERENCES);
  const timingWrites = useRef(Promise.resolve());
  const changeRules = useCallback((change: (current: PreferenceRule[]) => PreferenceRule[]) => {
    const next = change(rulesRef.current);
    rulesRef.current = next;
    setRules(next);
    const write = ruleWrites.current.then(() => saveStoredRules(next));
    ruleWrites.current = write.catch(() => showToast('偏好修改仅在本次使用期间有效，写入失败'));
    return write.then(() => true, () => false);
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
      timingRef.current = loadedTiming;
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

  const saveCaptured = useCallback(async (items: ReminderItem[], offerUndo: boolean) => {
    if (!items.length) return [];
    const { saved, undo } = await store.commit(
      items.map(after => ({ after })), timing.autoSchedulePush, timing.hideNotificationDetails,
      current => validateCapture(items, current)
    );
    const hits = new Map<string, number>();
    for (const { matchedRuleId: id } of saved) {
      if (id) hits.set(id, (hits.get(id) ?? 0) + 1);
    }
    const countHits = (factor: number) => {
      if (hits.size) changeRules(current => current.map(rule => hits.has(rule.id)
        ? { ...rule, hitCount: Math.max(0, rule.hitCount + factor * hits.get(rule.id)!) } : rule));
    };
    countHits(1);
    if (offerUndo) {
      const kept = saved.filter(item => item.status === 'pending').length;
      showToast('已添加 ' + kept + ' 条，过滤 ' + (saved.length - kept) + ' 条' + notificationNote(saved), {
        action: async () => {
          try {
            await store.commit(undo, false);
            countHits(-1);
            showToast('已撤销本次导入');
          } catch {
            showToast('记录已更改或存储不可用，未撤销本次导入');
          }
        },
      });
    }
    await triggerHaptic(saved.some(item => item.status === 'pending') ? 'success' : 'light');
    return saved;
  }, [changeRules, showToast, store, timing.autoSchedulePush, timing.hideNotificationDetails]);

  const captureAndAnalyze = useCallback(async (input: AnalysisInput) => {
    const key = input.imageBase64 ? input.imageUri : messageKey(input.text);
    if (key && processing.current.has(key)) throw new Error('正在处理这条消息');
    if (!input.imageBase64 && key && existingMessages(store.snapshot()).has(key)) {
      throw new Error('这条消息已经在待办中，请查看已有提醒');
    }
    if (key) processing.current.add(key);
    setPendingAnalyses(count => count + 1);
    try {
      const result = await analyzeSmartMessage(input, aiConfig, activeApiKey, rules, timing);
      const [created] = await saveCaptured([buildReminder(input, result)], false);
      if (clipboardCandidate && input.text.trim() === clipboardCandidate) {
        await saveLastHandledClipboard(clipboardCandidate);
        setClipboardCandidate(null);
      }
      return created;
    } finally {
      if (key) processing.current.delete(key);
      setPendingAnalyses(count => count - 1);
    }
  }, [activeApiKey, aiConfig, clipboardCandidate, rules, saveCaptured, store, timing]);

  const reviewBatch = useCallback(async (inputs: AnalysisInput[]) => {
    setPendingAnalyses(count => count + 1);
    try {
      return await prepareBatch(inputs, store.snapshot(),
        input => analyzeSmartMessage(input, aiConfig, activeApiKey, rules, timing));
    } finally {
      setPendingAnalyses(count => count - 1);
    }
  }, [activeApiKey, aiConfig, rules, store, timing]);

  const saveBatch = useCallback((items: ReminderItem[]) => saveCaptured(items, true), [saveCaptured]);

  // Always use current rules, without replaying the initial deep link after each settings change.
  const captureShortcut = useEffectEvent(async (input: AnalysisInput) => {
    try {
      const item = await captureAndAnalyze(input);
      showToast(item.status === 'pending'
        ? '快捷指令已添加提醒 ' + item.timeLabel + notificationNote([item])
        : '快捷指令已过滤这条消息');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '快捷指令解析失败');
    }
  });

  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    let active = true;
    let last: { url: string; at: number } | undefined;
    const handle = (url: string | null) => {
      const input = shortcutInput(url);
      if (!active || !url || !input || (last?.url === url && Date.now() - last.at < 3000)) return;
      last = { url, at: Date.now() };
      void captureShortcut(input);
    };
    const sub = Linking.addEventListener('url', event => handle(event.url));
    Linking.getInitialURL().then(handle).catch(() => {});
    return () => {
      active = false;
      sub.remove();
    };
  }, [ready]);

  const changeReminders = useCallback(async (
    changes: Parameters<typeof store.commit>[0],
    message: string,
    options: { undoable?: boolean; onCommit?: () => void; onUndo?: () => void } = {}
  ) => {
    const commit = async (edits: typeof changes) => {
      try {
        return await store.commit(edits, timing.autoSchedulePush, timing.hideNotificationDetails);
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
  }, [showToast, store, timing.autoSchedulePush, timing.hideNotificationDetails]);

  const repairNotifications = useCallback(async () => {
    if (!timing.autoSchedulePush) {
      showToast('请先打开自动安排通知');
      return;
    }
    try {
      const changes = await getNotificationRepairs(reminders, timing.hideNotificationDetails);
      if (!changes.length) {
        showToast('已检查，没有需要补排的通知');
        return;
      }
      const { saved } = await store.commit(changes, true, timing.hideNotificationDetails);
      showToast('已更新 ' + saved.length + ' 条通知');
    } catch (e) {
      showToast(e instanceof Error && /系统|通知/.test(e.message) ? e.message : '检查失败，请重试');
    }
  }, [reminders, showToast, store, timing.autoSchedulePush, timing.hideNotificationDetails]);

  const teachPreferenceFromItem = useCallback(
    async (itemId: string, action: MemoryRuleAction) => {
      const target = reminders.find(r => r.id === itemId);
      if (!target || target.rawText === '[验证码已隐藏]' || isLoginOtp(target.rawText)) return;
      const derived = deriveRuleFromItem(target, action);
      const previous = rules.find(rule => sameCondition(rule, derived));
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
        if (target.status !== 'pending') {
          const due = schedule.remindAt > new Date() ? schedule.remindAt : minutesFrom(new Date(), 60);
          updated.remindAt = due.toISOString();
          updated.timeLabel = formatFriendlyDateTime(due);
          updated.completedAt = undefined;
        }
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

      const prior = rulesRef.current.filter(rule => sameCondition(rule, parsed));
      const previous = prior[0];
      const created: PreferenceRule = {
        ...parsed,
        id: previous?.id ?? `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        hitCount: prior.reduce((count, rule) => count + rule.hitCount, 0),
        createdAt: previous?.createdAt ?? new Date().toISOString(),
      };

      const saved = await changeRules(current => [created, ...current.filter(rule => !sameCondition(rule, created))]);
      if (saved) {
        showToast(previous ? '已更新这条规则' : '已添加规则', {
          action: () => changeRules(current => current.includes(created)
            ? [...prior, ...current.filter(rule => rule.id !== created.id)] : current),
        });
      }
      await triggerHaptic('success');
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
    if (!target || target.status !== 'pending') return;
    const after = finishOccurrence(target);
    await changeReminders([{ before: target, after }],
      after.status === 'pending' ? '已完成，下次提醒在' + after.timeLabel : '已完成该事项',
      { undoable: true });
  }, [changeReminders, reminders]);

  const restoreReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target || target.status === 'pending' || target.rawText === '[验证码已隐藏]') return;
      const category = target.category === 'noise' ? 'task' : target.category;
      const now = new Date();
      const previous = new Date(target.remindAt || '');
      const suggested = previous > now ? previous
        : resolveChineseSchedule(target.rawText, category, target.priority, timing, now).remindAt;
      const due = suggested > now ? suggested : minutesFrom(now, 60);
      const updated: ReminderItem = {
        ...target,
        title: restoredTitle(target),
        status: 'pending',
        completedAt: undefined,
        category,
        syncedToSystem: undefined,
        recurrenceAnchor: undefined,
        remindAt: due.toISOString(),
        timeLabel: formatFriendlyDateTime(due),
      };
      await changeReminders([{ before: target, after: updated }], '已恢复到待提醒（' + updated.timeLabel + '）', { undoable: true });
    },
    [changeReminders, reminders, timing]
  );

  const snoozeToDate = useCallback(
    async (id: string, targetDate: Date, label?: string) => {
      const target = reminders.find(r => r.id === id);
      if (!target) return;
      const after = postpone(target, targetDate);
      if (!after) {
        showToast('请选择晚于原提醒和当前时间的日期');
        return;
      }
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

  const saveReminder = useCallback(
    async (draft: ReminderDraft, before?: ReminderItem) => {
      const error = validateDraft(draft, new Date(), before);
      if (error) {
        showToast(error);
        return false;
      }
      try {
        const after = before ? editOccurrence(before, draft) : buildManualReminder(draft);
        const message = !before ? '已添加提醒' : before.status === 'pending' ? '已保存修改' : '已恢复提醒';
        return await changeReminders([{ before, after }], message, { undoable: true });
      } catch (e) {
        showToast(e instanceof Error ? e.message : '保存提醒失败');
        return false;
      }
    },
    [changeReminders, showToast]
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

  const syncReminderToSystem = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (!target || exporting.current.has(id) || (target.syncedToSystem && Platform.OS !== 'web')) return;
      exporting.current.add(id);
      try {
        const res = await syncToSystemReminderOrCalendar(target);
        if (res.ok) {
          const saved = await changeReminders([{
            before: target, after: { ...target, syncedToSystem: true }, keepNotification: true,
          }], res.message);
          if (!saved) showToast('已导出副本，但未能更新导出状态，请勿重复写入');
        } else {
          await triggerHaptic('warning');
          showToast(res.message);
        }
      } finally {
        exporting.current.delete(id);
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

  const persistTiming = useCallback((patch: Partial<TimingPreferences>) => {
    const next = { ...timingRef.current, ...patch };
    timingRef.current = next;
    setTiming(next);
    if (patch.autoDetectClipboard === false) setClipboardCandidate(null);
    const write = timingWrites.current.then(() => saveStoredTiming(next));
    timingWrites.current = write.catch(() => showToast('时间偏好未能保存'));
    return write.then(() => true, () => false);
  }, [showToast]);

  const updateTiming = useCallback(async (patch: Partial<TimingPreferences>) => {
    if (await persistTiming(patch)) await triggerHaptic('light');
  }, [persistTiming]);

  const importBackup = useCallback(async (backup: Backup, options: ImportOptions) => {
    const plan = planImport(backup, store.snapshot(), rulesRef.current);
    let missing = 0;
    if (plan.reminders.length) {
      const canSchedule = options.notifications && timingRef.current.autoSchedulePush;
      const { saved } = await store.commit(plan.reminders.map(after => ({
        after,
        keepNotification: after.id.startsWith('seed-'),
      })), canSchedule, timingRef.current.hideNotificationDetails);
      if (canSchedule) missing = saved.filter(item => item.status === 'pending' && !item.id.startsWith('seed-') &&
        !!item.remindAt && Date.parse(item.remindAt) > Date.now() + 2000 && !item.notificationId).length;
    }
    // Recheck conflicts after awaiting native permissions or reminder writes.
    const additions = options.rules ? planImport(backup, [], rulesRef.current).preferenceRules : [];
    const rulesOK = !additions.length || await changeRules(current => [...current, ...additions]);
    const timingOK = !options.timing || !backup.timingPreferences || await persistTiming(backup.timingPreferences);
    const summary = '已导入 ' + plan.reminders.length + ' 条提醒和 ' + additions.length + ' 条规则。';
    const warning = rulesOK && timingOK ? '' : '部分偏好仅本次有效，请检查存储空间。';
    return summary + warning + (missing ? missing + ' 条通知未排入系统，请在通知设置中检查。' : '');
  }, [changeRules, persistTiming, store]);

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
      reviewBatch,
      saveBatch,
      teachPreferenceFromItem,
      addNaturalRule,
      toggleRule,
      deleteRule,
      completeReminder,
      restoreReminder,
      snoozeReminder,
      snoozeToDate,
      saveReminder,
      deleteReminder,
      syncReminderToSystem,
      clearFilteredNoise,
      importBackup,
      repairNotifications,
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
      reviewBatch,
      saveBatch,
      teachPreferenceFromItem,
      addNaturalRule,
      toggleRule,
      deleteRule,
      completeReminder,
      restoreReminder,
      snoozeReminder,
      snoozeToDate,
      saveReminder,
      deleteReminder,
      syncReminderToSystem,
      clearFilteredNoise,
      importBackup,
      repairNotifications,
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
