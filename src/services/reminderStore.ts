import { formatFriendlyDateTime, getMonthlyDay } from '@/services/localNlpEngine';
import { recurrenceLabel, scheduledEvent } from '@/services/recurrence';
import { validateDraft, type ReminderDraft } from '@/services/reminderEdits';
import { invalidTimeHint } from '@/services/timeExpressions';
import type { AnalysisInput, AnalysisResult, ReminderItem } from '@/types/models';

export function buildReminder(input: AnalysisInput, result: AnalysisResult): ReminderItem {
  const { keep, recurrence, redactInput, ...fields } = result;
  const rawText = redactInput ? '[验证码已隐藏]' : input.text.trim() || result.title;
  const date = result.remindAt ? new Date(result.remindAt) : null;
  if (keep && result.engine === 'local') {
    const hint = invalidTimeHint(rawText, input.now ?? new Date());
    if (hint) throw new Error(hint);
  }
  if (keep && (!date || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
    throw new Error('提醒时间已过，请确认日期和时间后重新添加');
  }
  return {
    ...fields,
    id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    rawText,
    sourceApp: input.sourceApp || (input.imageBase64 ? '截图识别' : '随手记'),
    fromImage: !redactInput && !!input.imageBase64 || undefined,
    status: keep ? 'pending' : 'ignored',
    recurrence: recurrence === 'none' ? undefined : recurrence,
    monthlyDay: recurrence === 'monthly' || recurrence === 'yearly' ? result.monthlyDay ??
      (recurrence === 'monthly' ? getMonthlyDay(rawText) : undefined) ?? scheduledEvent(result)?.getDate() : undefined,
    createdAt: new Date().toISOString(),
  };
}

export function buildManualReminder(draft: ReminderDraft): ReminderItem {
  const error = validateDraft(draft);
  if (error) throw new Error(error);
  const { title, rawText, remindAt, recurrence, monthlyDay, ...details } = draft;
  const due = new Date(remindAt);
  const item = buildReminder({ text: rawText, sourceApp: '手动新建' }, {
    ...details, keep: true, title: title.trim(), remindAt,
    timeLabel: formatFriendlyDateTime(due),
    recurrence, monthlyDay, recurrenceLabel: recurrenceLabel(draft, due),
    engine: 'manual', reason: '手动设置的提醒', confidence: 1,
  });
  if (recurrence === 'monthly' || recurrence === 'yearly') item.monthlyDay = monthlyDay ?? due.getDate();
  return item;
}

export function notificationNote(items: ReminderItem[]): string {
  const count = items.filter((item) => item.status === 'pending' && !item.notificationId && !item.syncedToSystem).length;
  if (!count) return '';
  return items.length === 1 ? '（未安排系统通知）' : `（${count} 条未安排系统通知）`;
}

interface ReminderIO {
  save: (items: ReminderItem[]) => Promise<void>;
  publish: (items: ReminderItem[]) => void;
  schedule: (item: ReminderItem, hideDetails: boolean) => Promise<string | undefined>;
  cancel: (id: string) => Promise<void>;
}

interface Change {
  before?: ReminderItem;
  after?: ReminderItem;
  keepNotification?: boolean;
  requireNotification?: boolean;
  /** Explicitly owned requests observed during reconciliation, including duplicates. */
  retireIds?: string[];
}

/** Serialize writes so slow analyses and undo never overwrite unrelated reminders. */
export function createReminderStore(io: ReminderIO) {
  let current: ReminderItem[] = [];
  let tail = Promise.resolve();

  async function apply(changes: Change[], autoSchedule: boolean, hideDetails: boolean) {
    const byId = new Map(current.map(item => [item.id, item]));
    const added: ReminderItem[] = [];
    const scheduled: string[] = [];
    const obsolete: string[] = [];
    const undo: Change[] = [];
    const saved: ReminderItem[] = [];

    try {
      for (const { before, after, keepNotification, requireNotification, retireIds } of changes) {
        const id = before?.id ?? after?.id;
        if (!id || byId.get(id) !== before) {
          throw new Error('该条提醒已发生变化，请重新操作');
        }
        if (retireIds) obsolete.push(...retireIds);
        else if (before?.notificationId && !keepNotification) obsolete.push(before.notificationId);
        let replacement: ReminderItem | undefined;
        if (after) {
          replacement = { ...after };
          if (!keepNotification) {
            replacement.notificationId = undefined;
            if (after.status === 'pending' && autoSchedule) {
              replacement.notificationId = await io.schedule(replacement, hideDetails);
              if (requireNotification && !replacement.notificationId) throw new Error('系统暂时无法安排通知，请稍后再试');
              if (replacement.notificationId) scheduled.push(replacement.notificationId);
            }
          }
          if (!before) added.push(replacement);
          saved.push(replacement);
          byId.set(id, replacement);
        } else {
          byId.delete(id);
        }
        undo.push({ before: replacement, after: before, keepNotification });
      }
      const next = [...added, ...current.flatMap(item => byId.get(item.id) ?? [])];
      await io.save(next);
      current = next;
    } catch (error) {
      // The old notifications are still valid until the replacement is durable.
      await Promise.all(scheduled.map(id => io.cancel(id)));
      throw error;
    }
    io.publish(current);
    await Promise.all(obsolete.map(id => io.cancel(id)));
    return { saved, undo };
  }

  return {
    hydrate(items: ReminderItem[]) {
      current = items;
      io.publish(current);
    },
    snapshot(): readonly ReminderItem[] {
      return current;
    },
    commit(changes: Change[], autoSchedule: boolean, hideDetails = false,
      validate?: (items: readonly ReminderItem[]) => void) {
      const work = tail.then(() => {
        validate?.(current);
        return apply(changes, autoSchedule, hideDetails);
      });
      tail = work.then(() => {}, () => {});
      return work;
    },
  };
}

export function reminderTimeLabel(item: ReminderItem, now: Date): string {
  if (!item.remindAt) return item.timeLabel;
  const suffix = item.timeLabel.match(/ \([^)]*\)$/)?.[0] || '';
  return formatFriendlyDateTime(new Date(item.remindAt), now) + suffix;
}
