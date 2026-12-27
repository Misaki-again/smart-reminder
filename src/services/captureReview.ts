import { dayKey } from '@/services/localCalendar';
import { isLoginOtp } from '@/services/preferenceMemory';
import { buildReminder } from '@/services/reminderStore';
import type { AnalysisInput, AnalysisResult, ReminderItem } from '@/types/models';

export interface ReviewRow {
  index: number;
  text: string;
  item?: ReminderItem;
  problem?: string;
  duplicate?: boolean;
}

export function messageKey(text: string) {
  return text.trim().replace(/\s+/g, ' ');
}

/** "明天" can denote a different day on a later import. Manual tasks are independent. */
export function existingMessages(items: readonly ReminderItem[], now = new Date()) {
  const today = dayKey(now);
  const keys = new Map<string, ReminderItem>();
  for (const item of items) {
    if (item.status !== 'pending' || item.engine === 'manual' || item.imageUri || item.fromImage || item.id.startsWith('seed-')) continue;
    if (item.recurrence || dayKey(new Date(item.createdAt)) === today) keys.set(messageKey(item.rawText), item);
  }
  return keys;
}

export function clipboardSuggestion(text: string, handled: string | null, current: readonly ReminderItem[]) {
  if (text === handled || text.length < 6 || text.length > 500 || isLoginOtp(text)) return null;
  if (/^https?:\/\/\S+$/i.test(text) || /^smartremind(er)?:\/\//i.test(text)) return null;
  if (current.some(item => item.rawText.trim() === text)) return null;
  return text;
}

export function shortcutInput(url: string | null): AnalysisInput | null {
  if (!url || !/^smartreminder:\/\/\/?capture\/?\?/i.test(url)) return null;
  try {
    const { searchParams } = new URL(url);
    const text = (searchParams.get('text') || searchParams.get('capture') || '').trim();
    if (!text) return null;
    const source = searchParams.get('source')?.trim();
    return { text, sourceApp: source && !isLoginOtp(source) ? source : 'iPhone 快捷指令' };
  } catch {
    return null;
  }
}

/** Review only. No writes, preference hits or notification requests before confirmation. */
export async function prepareBatch(
  inputs: AnalysisInput[], existing: readonly ReminderItem[],
  analyze: (input: AnalysisInput) => Promise<AnalysisResult>, now = new Date()
): Promise<ReviewRow[]> {
  const active = existingMessages(existing, now);
  const seen = new Set<string>();
  const rows: ReviewRow[] = [];
  for (const [index, original] of inputs.entries()) {
    const text = original.text.trim();
    if (!text) continue;
    const key = messageKey(text);
    const safeText = isLoginOtp(text) ? '[验证码已隐藏]' : text;
    if (seen.has(key) || active.has(key)) {
      rows.push({ index, text: safeText, duplicate: true, problem: active.has(key) ? '已在待办中' : '本批重复' });
      continue;
    }
    seen.add(key);
    const input = { ...original, text, now, sourceApp: original.sourceApp || '批量导入' };
    const result = await analyze(input);
    try {
      const item = buildReminder(input, result);
      rows.push({ index, text: item.rawText, item });
    } catch (e) {
      rows.push({ index, text: safeText, problem: e instanceof Error ? e.message : '请检查提醒时间' });
    }
  }
  return rows;
}

export function validateCapture(items: ReminderItem[], current: readonly ReminderItem[], now = new Date()) {
  const active = existingMessages(current, now);
  for (const item of items) {
    if (item.status !== 'pending') continue;
    if (!item.remindAt || !(Date.parse(item.remindAt) > now.getTime())) {
      throw new Error('有提醒已过期，请重新分析或调整时间');
    }
    if (!item.fromImage && !item.imageUri && active.has(messageKey(item.rawText))) {
      throw new Error('这条消息已经在待办中，请查看已有提醒');
    }
  }
}
