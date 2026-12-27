import type {
  MemoryRuleAction,
  MemoryRuleMatchField,
  PreferenceRule,
  ReminderCategory,
  ReminderItem,
  ReminderPriority,
  TimingPreferences,
} from '@/types/models';
import { CATEGORY_META } from '@/constants/providers';

export const DEFAULT_TIMING_PREFERENCES: TimingPreferences = {
  parcelDefaultHour: 18,
  parcelDefaultMinute: 30,
  meetingLeadMinutes: 15,
  billRemindHour: 10,
  quietHoursEnabled: true,
  quietStartHour: 23,
  quietEndHour: 8,
  autoDetectClipboard: true,
  autoSchedulePush: true,
  themePreference: 'system',
};

export const INITIAL_PREFERENCE_RULES: PreferenceRule[] = [
  {
    id: 'rule-preset-otp',
    action: 'always_ignore',
    matchField: 'keyword',
    pattern: '登录验证码',
    label: '忽略一次性「登录验证码」短信',
    enabled: true,
    hitCount: 3,
    origin: 'preset',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: 'rule-preset-promo',
    action: 'always_ignore',
    matchField: 'keyword',
    pattern: '退订回TD',
    label: '屏蔽含「退订回TD」的营销短信',
    enabled: true,
    hitCount: 5,
    origin: 'preset',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: 'rule-preset-pickup',
    action: 'always_keep',
    matchField: 'keyword',
    pattern: '取件码',
    label: '包含「取件码」一律自动设提醒',
    priorityOverride: 'high',
    enabled: true,
    hitCount: 4,
    origin: 'preset',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
];

/**
 * Extract bracketed sender signature or chat speaker prefix, e.g.:
 * "【菜鸟驿站】您的包裹..." -> "菜鸟驿站"
 * "老张：明天下午..." -> "老张"
 */
export function extractSenderTag(text: string): string | undefined {
  const trimmed = text.trim();
  const bracketMatch = trimmed.match(/^[【\[]([^】\]]{2,14})[】\]]/);
  if (bracketMatch) {
    return bracketMatch[1].trim();
  }
  const speakerMatch = trimmed.match(/^([\u4e00-\u9fa5A-Za-z0-9_\-]{2,8})[：:]\s*\S/);
  if (speakerMatch) {
    const candidate = speakerMatch[1].trim();
    if (!/^(注意|提示|通知|时间|地点|取件码|验证码|账单)$/.test(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/** Keep authentication messages out of cloud requests, history and backups. */
export function isLoginOtp(text: string): boolean {
  if (/登录验证码|注册验证码|动态密码|短信口令|\bOTP\b|verification code|one.time (?:passcode|code)/i.test(text)) return true;
  const withoutPickupCodes = text.replace(/(?:取件|取餐|核销|取货)(?:验证码|校验码)/g, '');
  return /验证码|校验码|动态码|安全码/.test(withoutPickupCodes);
}

/**
 * Evaluate enabled preference rules against a message.
 * User-taught/manual rules take precedence over preset rules;
 * sender/keyword rules take precedence over broad category rules.
 */
export function evaluatePreferenceRules(
  text: string,
  senderTag: string | undefined,
  detectedCategory: ReminderCategory,
  rules: PreferenceRule[]
): PreferenceRule | undefined {
  const enabledRules = rules.filter((r) => r.enabled && r.pattern.trim().length > 0);
  if (enabledRules.length === 0) return undefined;

  const normalizedText = text.toLowerCase();
  const normalizedSender = (senderTag || '').toLowerCase();

  const scored: { rule: PreferenceRule; score: number }[] = [];

  for (const rule of enabledRules) {
    const pat = rule.pattern.trim().toLowerCase();
    let matched = false;

    if (rule.matchField === 'sender') {
      matched =
        (normalizedSender.length > 0 && normalizedSender.includes(pat)) ||
        normalizedText.includes(`【${pat}】`) ||
        normalizedText.startsWith(`${pat}：`) ||
        normalizedText.startsWith(`${pat}:`);
    } else if (rule.matchField === 'keyword') {
      if (rule.pattern === '登录验证码') {
        matched = isLoginOtp(text);
      } else {
        matched = normalizedText.includes(pat);
      }
    } else if (rule.matchField === 'category') {
      matched = detectedCategory === pat;
    }

    if (matched) {
      let score = 10;
      if (rule.origin === 'user_feedback' || rule.origin === 'manual') score += 50;
      if (rule.matchField === 'sender') score += 25;
      else if (rule.matchField === 'keyword') score += 15;
      if (rule.action === 'always_keep') score += 3; // slight safety bias toward not missing user-pinned topics
      scored.push({ rule, score });
    }
  }

  if (scored.length === 0) return undefined;
  scored.sort((a, b) => b.score - a.score);
  return scored[0].rule;
}

const HIGH_SIGNAL_KEYWORDS = [
  '取件码',
  '取餐码',
  '核销码',
  '报销',
  '周报',
  '合同',
  '报价单',
  '抢票',
  '演唱会',
  '物业',
  '停水',
  '停电',
  '体检',
  '挂号',
  '面试',
  '房租',
  '还款',
  '信用卡',
  '航班',
  '高铁',
  '直播间',
  '领券',
  '满减',
  '全场',
  '游戏',
  '签到',
];

/**
 * Derive a reusable PreferenceRule when the user taps
 * "这类必提醒" (always_keep) or "这类别烦我" (always_ignore) on a card.
 */
export function deriveRuleFromItem(
  item: ReminderItem,
  action: MemoryRuleAction
): Omit<PreferenceRule, 'id' | 'createdAt' | 'hitCount'> {
  const sender = item.senderTag || extractSenderTag(item.rawText);
  if (sender) {
    return {
      action,
      matchField: 'sender',
      pattern: sender,
      label:
        action === 'always_keep'
          ? `来自「${sender}」的消息必提醒`
          : `屏蔽来自「${sender}」的通知`,
      priorityOverride: action === 'always_keep' ? 'high' : undefined,
      enabled: true,
      origin: 'user_feedback',
    };
  }

  for (const kw of HIGH_SIGNAL_KEYWORDS) {
    if (item.rawText.includes(kw)) {
      return {
        action,
        matchField: 'keyword',
        pattern: kw,
        label:
          action === 'always_keep'
            ? `包含「${kw}」的消息必提醒`
            : `忽略包含「${kw}」的消息`,
        priorityOverride: action === 'always_keep' ? 'high' : undefined,
        enabled: true,
        origin: 'user_feedback',
      };
    }
  }

  if (item.category && item.category !== 'noise' && item.category !== 'task') {
    const catLabel = CATEGORY_META[item.category]?.label || item.category;
    return {
      action,
      matchField: 'category',
      pattern: item.category,
      label:
        action === 'always_keep'
          ? `「${catLabel}」类消息一律保留`
          : `忽略「${catLabel}」类提醒`,
      priorityOverride: action === 'always_keep' ? 'high' : undefined,
      enabled: true,
      origin: 'user_feedback',
    };
  }

  // Fallback: take clean 2-6 character core phrase from title
  const fallbackKw = item.title
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '')
    .slice(0, 4) || item.rawText.trim().slice(0, 4);

  return {
    action,
    matchField: 'keyword',
    pattern: fallbackKw,
    label:
      action === 'always_keep'
        ? `包含「${fallbackKw}」的消息必提醒`
        : `忽略包含「${fallbackKw}」的消息`,
    priorityOverride: action === 'always_keep' ? 'high' : undefined,
    enabled: true,
    origin: 'user_feedback',
  };
}

/**
 * Parse natural language habit entered by the user, e.g.:
 * "老板老张发的消息一律高优提醒"
 * "包含报销的都要提醒我"
 * "所有拼多多的促销都别烦我"
 */
export function parseNaturalLanguageRule(
  rawInput: string
): Omit<PreferenceRule, 'id' | 'createdAt' | 'hitCount'> | null {
  const input = rawInput.trim();
  if (!input) return null;

  const isIgnore = /(忽略|屏蔽|别烦|不提醒|不要提醒|过滤|拉黑|免打扰|跳过|不看)/.test(input);
  const action: MemoryRuleAction = isIgnore ? 'always_ignore' : 'always_keep';
  const isUrgent = /(紧急|最高|立刻|马上|高优)/.test(input);
  const priorityOverride: ReminderPriority | undefined =
    action === 'always_keep' ? (isUrgent ? 'urgent' : 'high') : undefined;

  // Check quoted pattern first: 「...」 『...』 "..." “...” 【...】
  const quoted = input.match(/[「『"“'【\[]([^」』"”'】\]]{1,16})[」』"”'】\]]/);
  const isSenderHint = /(来源|来自|发的|发来|群里|商家|店铺)/.test(input);

  if (quoted) {
    const pattern = quoted[1].trim();
    const matchField: MemoryRuleMatchField = isSenderHint ? 'sender' : 'keyword';
    return {
      action,
      matchField,
      pattern,
      label:
        action === 'always_keep'
          ? `${matchField === 'sender' ? '来源' : '包含'}「${pattern}」必提醒`
          : `屏蔽${matchField === 'sender' ? '来源' : '含'}「${pattern}」的消息`,
      priorityOverride,
      enabled: true,
      origin: 'manual',
    };
  }

  // Try pattern: "<X>发的" or "来自<X>"
  const senderExtract =
    input.match(/(?:来自|来源是?)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10})/) ||
    input.match(/^(?:所有|凡是)?\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)(?:发的|发来的)/);

  if (senderExtract) {
    const pattern = senderExtract[1].replace(/^(老板|同事|客服|所有)/, '') || senderExtract[1];
    return {
      action,
      matchField: 'sender',
      pattern,
      label:
        action === 'always_keep'
          ? `来自「${pattern}」的消息必提醒`
          : `屏蔽来自「${pattern}」的通知`,
      priorityOverride,
      enabled: true,
      origin: 'manual',
    };
  }

  // Try pattern: "包含/关于/带有 <X> 的"
  const kwExtract = input.match(
    /(?:包含|带有?|关于|提到|有)\s*([\u4e00-\u9fa5A-Za-z0-9]{2,10}?)(?:的|都|一律|消息|通知|短信|$)/
  );
  if (kwExtract) {
    const pattern = kwExtract[1].trim();
    return {
      action,
      matchField: 'keyword',
      pattern,
      label:
        action === 'always_keep'
          ? `包含「${pattern}」的消息必提醒`
          : `忽略包含「${pattern}」的消息`,
      priorityOverride,
      enabled: true,
      origin: 'manual',
    };
  }

  // Fallback: strip filler verbs and treat core noun as keyword
  const cleaned = input
    .replace(/(所有|凡是|一律|统统|全部|都要|必提醒|提醒我|别烦我|不提醒|忽略|屏蔽|的消息|的通知|的短信)/g, '')
    .trim()
    .slice(0, 10);

  if (!cleaned) return null;

  return {
    action,
    matchField: 'keyword',
    pattern: cleaned,
    label:
      action === 'always_keep'
        ? `包含「${cleaned}」的消息必提醒`
        : `忽略包含「${cleaned}」的消息`,
    priorityOverride,
    enabled: true,
    origin: 'manual',
  };
}

/**
 * Format user memory rules and timing habits into a structured system prompt block for LLMs.
 */
export function buildMemoryPromptBlock(
  rules: PreferenceRule[],
  timing: TimingPreferences
): string {
  const active = rules.filter((r) => r.enabled);
  const keepLines = active
    .filter((r) => r.action === 'always_keep')
    .map((r) => `- [必提醒] ${r.label} (${r.matchField}="${r.pattern}")`);
  const ignoreLines = active
    .filter((r) => r.action === 'always_ignore')
    .map((r) => `- [必忽略] ${r.label} (${r.matchField}="${r.pattern}")`);

  const pad = (n: number) => String(n).padStart(2, '0');

  return [
    '【用户专属偏好记忆（最高优先级，必须严格遵守）】',
    keepLines.length > 0 ? keepLines.join('\n') : '- 暂无额外白名单',
    ignoreLines.length > 0 ? ignoreLines.join('\n') : '- 暂无额外黑名单',
    '【用户作息与提醒时间习惯】',
    `- 快递取件无明确时刻时，默认设在 ${pad(timing.parcelDefaultHour)}:${pad(timing.parcelDefaultMinute)}`,
    `- 会议/日程默认提前 ${timing.meetingLeadMinutes} 分钟提醒`,
    `- 账单/截止事项默认在上午 ${pad(timing.billRemindHour)}:00 提醒`,
    timing.quietHoursEnabled
      ? `- 夜间免打扰：${pad(timing.quietStartHour)}:00 至次日 ${pad(timing.quietEndHour)}:30 之间的非紧急事项顺延至次日早上`
      : '- 夜间免打扰：关闭',
  ].join('\n');
}

/**
 * Shift non-urgent notifications out of quiet hours so the user isn't woken up late at night.
 */
export function applyQuietHours(
  target: Date,
  priority: ReminderPriority,
  timing: TimingPreferences,
  now: Date = new Date()
): Date {
  const result = new Date(target.getTime());

  // Ensure reminder is never scheduled in the past (at least 1 minute ahead if already passed today)
  if (result.getTime() <= now.getTime()) {
    result.setTime(now.getTime() + 5 * 60 * 1000);
  }

  if (!timing.quietHoursEnabled || priority === 'urgent') {
    return result;
  }

  const h = result.getHours();
  const inLateNight = h >= timing.quietStartHour;
  const inEarlyMorning = h < timing.quietEndHour;

  if (inLateNight) {
    result.setDate(result.getDate() + 1);
    result.setHours(timing.quietEndHour, 30, 0, 0);
  } else if (inEarlyMorning) {
    result.setHours(timing.quietEndHour, 30, 0, 0);
  }

  return result;
}
