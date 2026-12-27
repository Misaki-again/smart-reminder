import type {
  AnalysisInput,
  AnalysisResult,
  PreferenceRule,
  RecurrenceFrequency,
  ReminderCategory,
  ReminderPriority,
  TimingPreferences,
} from '@/types/models';
import {
  applyQuietHours,
  DEFAULT_TIMING_PREFERENCES,
  evaluatePreferenceRules,
  extractSenderTag,
  isLoginOtp,
} from '@/services/preferenceMemory';

const CN_NUM_MAP: Record<string, number> = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
};

const WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

export const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  none: '单次',
  daily: '每天重复',
  weekdays: '每个工作日',
  weekly: '每周重复',
  monthly: '每月重复',
};

function parseCnOrDigitHour(raw: string): number | null {
  if (/^\d+$/.test(raw)) return parseInt(raw, 10);
  if (raw in CN_NUM_MAP) return CN_NUM_MAP[raw];
  return null;
}

export function formatFriendlyDateTime(target: Date, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(target.getHours())}:${pad(target.getMinutes())}`;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays === 0) return `今天 ${hhmm}`;
  if (diffDays === 1) return `明天 ${hhmm}`;
  if (diffDays === 2) return `后天 ${hhmm}`;
  if (diffDays === -1) return `昨天 ${hhmm}`;
  return `${target.getMonth() + 1}月${target.getDate()}日 ${hhmm}`;
}

export function formatRelativeCountdown(remindAtIso: string | null, now: Date = new Date()): string {
  if (!remindAtIso) return '未设时间';
  const target = new Date(remindAtIso);
  if (Number.isNaN(target.getTime())) return '未设时间';

  const diffMs = target.getTime() - now.getTime();
  const absMin = Math.round(Math.abs(diffMs) / 60000);

  if (diffMs < -60000) {
    if (absMin < 60) return `已超时 ${absMin} 分钟`;
    const hrs = Math.floor(absMin / 60);
    if (hrs < 24) return `已超时 ${hrs} 小时`;
    return `已超时 ${Math.floor(hrs / 24)} 天`;
  }
  if (absMin <= 1) return '即将提醒';
  if (absMin < 60) return `${absMin} 分钟后`;
  const hrs = Math.floor(absMin / 60);
  const remMin = absMin % 60;
  if (hrs < 24) {
    return remMin > 0 ? `${hrs} 小时 ${remMin} 分后` : `${hrs} 小时后`;
  }
  const days = Math.floor(hrs / 24);
  return `${days} 天后`;
}

export type TimelineBucketKey = 'soon' | 'today' | 'tomorrow' | 'upcoming';

export function getTimelineBucket(
  remindAtIso: string | null,
  now: Date = new Date()
): TimelineBucketKey {
  if (!remindAtIso) return 'upcoming';
  const target = new Date(remindAtIso);
  if (Number.isNaN(target.getTime())) return 'upcoming';

  const diffMs = target.getTime() - now.getTime();
  // Overdue or due within 2 hours -> "soon"
  if (diffMs <= 2 * 60 * 60 * 1000) return 'soon';

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  const diffDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'tomorrow';
  return 'upcoming';
}

export interface ContextualSnoozeOption {
  id: string;
  label: string;
  targetDate: Date;
}

export function getContextualSnoozeOptions(
  timing: TimingPreferences = DEFAULT_TIMING_PREFERENCES,
  now: Date = new Date(),
  remindAt?: string | null
): ContextualSnoozeOption[] {
  const base = Math.max(now.getTime(), Date.parse(remindAt || '') || 0);
  const options: ContextualSnoozeOption[] = [
    {
      id: '15m',
      label: '+15分钟',
      targetDate: new Date(base + 15 * 60000),
    },
    {
      id: '1h',
      label: '+1小时',
      targetDate: new Date(base + 60 * 60000),
    },
  ];

  // Contextual "Evening on way home" option if it's still at least 30m away today
  const evening = new Date(now);
  evening.setHours(timing.parcelDefaultHour, timing.parcelDefaultMinute, 0, 0);
  if (evening.getTime() > now.getTime() + 30 * 60000) {
    const pad = (n: number) => String(n).padStart(2, '0');
    options.push({
      id: 'evening',
      label: `今晚 ${pad(timing.parcelDefaultHour)}:${pad(timing.parcelDefaultMinute)}`,
      targetDate: evening,
    });
  }

  // Next morning 09:00
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
  tomorrowMorning.setHours(9, 0, 0, 0);
  options.push({
    id: 'tomorrow9',
    label: '明早 09:00',
    targetDate: tomorrowMorning,
  });

  return options.filter(option => option.targetDate.getTime() > base);
}

/**
 * Detect recurring habit patterns in Chinese text.
 */
export function detectRecurrence(text: string): {
  recurrence: RecurrenceFrequency;
  recurrenceLabel?: string;
} {
  if (/(每个?工作日|工作日每天|周一到周五|周一至周五)/.test(text)) {
    return { recurrence: 'weekdays', recurrenceLabel: '每个工作日' };
  }
  if (/(每天|每日|每晚|每早|天天)/.test(text)) {
    return { recurrence: 'daily', recurrenceLabel: '每天重复' };
  }
  const weeklyMatch = text.match(/每(?:周|星期)([一二三四五六日天])/);
  if (weeklyMatch) {
    return {
      recurrence: 'weekly',
      recurrenceLabel: `每周${weeklyMatch[1]}`,
    };
  }
  if (/(每周|每星期)/.test(text)) {
    return { recurrence: 'weekly', recurrenceLabel: '每周重复' };
  }
  const monthlyDay = getMonthlyDay(text);
  if (/每个?月底/.test(text)) return { recurrence: 'monthly', recurrenceLabel: '每月底' };
  if (monthlyDay) {
    return {
      recurrence: 'monthly',
      recurrenceLabel: `每月${monthlyDay}日`,
    };
  }
  if (/(每月|每个月|每月底)/.test(text)) {
    return { recurrence: 'monthly', recurrenceLabel: '每月重复' };
  }
  return { recurrence: 'none' };
}

export function getMonthlyDay(text: string): number | undefined {
  if (/每个?月底/.test(text)) return 31;
  const day = Number(text.match(/每个?月\s*(\d{1,2})\s*[日号]/)?.[1]);
  return day >= 1 && day <= 31 ? day : undefined;
}

function setMonthlyDay(date: Date, month: number, requestedDay: number) {
  const lastDay = new Date(date.getFullYear(), month + 1, 0).getDate();
  date.setMonth(month, Math.min(requestedDay, lastDay));
}

function skipWeekend(date: Date) {
  if (date.getDay() === 6) date.setDate(date.getDate() + 2);
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
}

export function computeNextRecurrenceDate(
  currentIso: string | null,
  recurrence: RecurrenceFrequency,
  now: Date = new Date(),
  monthlyDay?: number
): Date | null {
  if (recurrence === 'none') return null;
  const next = currentIso ? new Date(currentIso) : new Date(now);
  if (!Number.isFinite(next.getTime())) return null;
  const day = monthlyDay && monthlyDay >= 1 && monthlyDay <= 31 ? monthlyDay : next.getDate();
  do {
    if (recurrence === 'monthly') {
      setMonthlyDay(next, next.getMonth() + 1, day);
    } else {
      next.setDate(next.getDate() + (recurrence === 'weekly' ? 7 : 1));
      if (recurrence === 'weekdays') skipWeekend(next);
    }
  } while (next.getTime() <= now.getTime());
  return Number.isFinite(next.getTime()) ? next : null;
}

/**
 * Split a pasted multi-message block (e.g. group chat log or multiple SMS alerts)
 * into clean individual messages for Batch Triage.
 */
export function splitBatchMessages(rawBlock: string): string[] {
  const normalized = rawBlock.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Split on blank lines first; if single paragraph with multiple lines, split per non-empty line
  const byBlank = normalized
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  if (byBlank.length > 1) return byBlank;

  const byLine = normalized
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  return byLine.length > 1 ? byLine : [normalized];
}

function detectCategory(text: string): ReminderCategory {
  if (/(取件码|提取码|包裹|快递|驿站|丰巢|快件|取货码|取餐码)/.test(text)) {
    return 'parcel';
  }
  if (/(12306|高铁|列车|检票口|航班|登机口|机票|车次|值机|航站楼)/i.test(text)) {
    return 'travel';
  }
  if (/(还款|账单|信用卡|房租|房贷|水电费|物业费|缴费|交费|欠费|花呗|白条|续费|到期|报销)/.test(text)) {
    return 'finance';
  }
  if (/(开会|会议|评审|面试|挂号|门诊|体检|预约|聚餐|约饭|电影|汇报|演示|答辩|周报)/.test(text)) {
    return 'schedule';
  }
  return 'task';
}

function extractKeyCodeAndLocation(text: string): { keyCode?: string; location?: string } {
  let keyCode: string | undefined;
  let location: string | undefined;

  const codeMatch = text.match(
    /(?:取件码|提取码|核销码|取餐码|取货码|预约号)[：:\s为是]*([A-Za-z0-9][A-Za-z0-9\-]{2,15})/
  );
  if (codeMatch) {
    keyCode = codeMatch[1];
  }

  const trainOrFlight = text.match(/\b([GCDZTK]\d{2,4}|[A-Z]{2}\d{3,4})\s*次?/i);
  const gateMatch = text.match(/(?:检票口|登机口)[：:\s]*([A-Za-z0-9]{1,6})/);
  if (!keyCode && trainOrFlight) {
    const code = trainOrFlight[1].toUpperCase();
    keyCode = gateMatch ? `${code} · 口${gateMatch[1].toUpperCase()}` : code;
  }

  const moneyMatch = text.match(
    /(?:人民币|金额|账单|应还|房租|房贷|费用|¥|￥)\s*([0-9][0-9,]*\.?[0-9]*)\s*元?/
  );
  const explicitYuan = text.match(/([0-9][0-9,]*\.?[0-9]*)\s*元/);
  if (
    !keyCode &&
    (moneyMatch ||
      (explicitYuan && /(还款|账单|房租|房贷|缴费|交费|转账|报销)/.test(text)))
  ) {
    const amt = (moneyMatch ? moneyMatch[1] : explicitYuan![1]).replace(/\s+/g, '');
    keyCode = `¥${amt}`;
  }

  const stationLoc = text.match(
    /(?:已到|到达|前往|地点[：:\s]*|在)([\u4e00-\u9fa5A-Za-z0-9]{2,14}?(?:驿站|店|柜|会议室|医院|大厦|航站楼|站|中心|校区|号楼))/
  );
  if (stationLoc) {
    location = stationLoc[1];
  }

  return { keyCode, location };
}

/**
 * Resolve Chinese natural date & time expressions into a concrete Date + descriptive label.
 */
export function resolveChineseSchedule(
  text: string,
  category: ReminderCategory,
  priority: ReminderPriority,
  timing: TimingPreferences = DEFAULT_TIMING_PREFERENCES,
  now: Date = new Date()
): { remindAt: Date; timeLabel: string } {
  // 1. Relative offset: "30分钟后", "2小时后", "3天后"
  const relMatch = text.match(/(\d+|半)\s*(分钟|小时|天)后/);
  if (relMatch) {
    const rawNum = relMatch[1] === '半' ? 0.5 : parseInt(relMatch[1], 10);
    const unit = relMatch[2];
    const ms =
      unit === '分钟'
        ? rawNum * 60000
        : unit === '小时'
        ? rawNum * 3600000
        : rawNum * 86400000;
    const target = new Date(now.getTime() + ms);
    return {
      remindAt: target,
      timeLabel: formatFriendlyDateTime(target, now),
    };
  }

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  let hasExplicitDay = false;

  const { recurrence } = detectRecurrence(text);
  let weekAnchor = false;
  // 2. Explicit Monthly Day: "每月25号"
  const monthlyDay = getMonthlyDay(text);
  const mdMatch = text.match(/(\d{1,2})月(\d{1,2})[日号]/);

  if (mdMatch) {
    const month = parseInt(mdMatch[1], 10) - 1;
    const day = parseInt(mdMatch[2], 10);
    let year = now.getFullYear();
    const candidate = new Date(year, month, day);
    if (candidate.getTime() < base.getTime() - 86400000 * 30) {
      year += 1;
    }
    base.setFullYear(year, month, day);
    hasExplicitDay = true;
  } else if (monthlyDay) {
    setMonthlyDay(base, base.getMonth(), monthlyDay);
    hasExplicitDay = true;
  } else if (recurrence === 'weekdays' && /周一[到至]周五/.test(text)) {
    hasExplicitDay = true;
  } else if (/大后天/.test(text)) {
    base.setDate(base.getDate() + 3);
    hasExplicitDay = true;
  } else if (/后天/.test(text)) {
    base.setDate(base.getDate() + 2);
    hasExplicitDay = true;
  } else if (/(明天|明早|明晚|明日)/.test(text)) {
    base.setDate(base.getDate() + 1);
    hasExplicitDay = true;
  } else if (/(今天|今晚|今日|今早)/.test(text)) {
    hasExplicitDay = true;
  } else {
    const weekMatch = text.match(/(下周|本周|这周|每周|每星期|周|星期)([一二三四五六日天])/);
    if (weekMatch) {
      weekAnchor = true;
      const prefix = weekMatch[1];
      const targetDow = WEEKDAY_MAP[weekMatch[2]];
      const currentDow = now.getDay();
      let delta = targetDow - currentDow;
      if (prefix === '下周') {
        const daysToNextMonday = ((8 - (currentDow === 0 ? 7 : currentDow)) % 7) || 7;
        const offsetFromMonday = targetDow === 0 ? 6 : targetDow - 1;
        delta = daysToNextMonday + offsetFromMonday;
      } else if (delta < 0) {
        delta += 7;
      }
      base.setDate(base.getDate() + delta);
      hasExplicitDay = true;
    } else if (/月底/.test(text)) {
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      base.setFullYear(endOfMonth.getFullYear(), endOfMonth.getMonth(), endOfMonth.getDate());
      hasExplicitDay = true;
    }
  }

  // Compare full local times before advancing a cycle, including today's weekday.
  function firstOccurrence(date: Date): Date {
    if (recurrence === 'weekdays') skipWeekend(date);
    if (date > now) return date;
    const cycle = weekAnchor ? 'weekly' : recurrence;
    return computeNextRecurrenceDate(date.toISOString(), cycle, now, monthlyDay) ?? date;
  }

  // 3. Closing time urgency for parcels
  const closingMatch = text.match(/(\d{1,2})[:：点](\d{0,2})\s*(?:关门|打烊|下班|结束营业)/);
  if (closingMatch && category === 'parcel') {
    const closeH = parseInt(closingMatch[1], 10);
    const closeM = closingMatch[2] ? parseInt(closingMatch[2], 10) : 0;
    const closeTime = new Date(base);
    closeTime.setHours(closeH, closeM, 0, 0);
    closeTime.setTime(firstOccurrence(closeTime).getTime());
    const preferred = new Date(closeTime);
    preferred.setHours(timing.parcelDefaultHour, timing.parcelDefaultMinute, 0, 0);
    const ninetyBefore = new Date(closeTime.getTime() - 90 * 60000);
    let chosen = preferred.getTime() < ninetyBefore.getTime() ? preferred : ninetyBefore;
    if (chosen.getTime() <= now.getTime()) {
      if (closeTime.getTime() > now.getTime() + 15 * 60000) {
        chosen = new Date(now.getTime() + 10 * 60000);
      } else {
        chosen = new Date(base);
        chosen.setDate(chosen.getDate() + 1);
        chosen.setHours(10, 0, 0, 0);
      }
    }
    const finalDate = applyQuietHours(chosen, priority, timing, now);
    return {
      remindAt: finalDate,
      timeLabel: `${formatFriendlyDateTime(finalDate, now)} (关门前取件)`,
    };
  }

  // 4. Explicit clock time
  const clockMatch = text.match(
    /(凌晨|早上|上午|中午|下午|傍晚|晚上|今晚|明早|明晚|每早|每晚)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,2})\s*(?:[:：](\d{2})|[点时](?:(\d{1,2})分?|(半|一刻|三刻))?)/
  );

  if (clockMatch) {
    const period = clockMatch[1] || '';
    const parsedH = parseCnOrDigitHour(clockMatch[2]);
    if (parsedH !== null && parsedH <= 24) {
      let hour = parsedH;
      let minute = 0;
      if (clockMatch[3]) {
        minute = parseInt(clockMatch[3], 10);
      } else if (clockMatch[4]) {
        minute = parseInt(clockMatch[4], 10);
      } else if (clockMatch[5] === '半') {
        minute = 30;
      } else if (clockMatch[5] === '一刻') {
        minute = 15;
      } else if (clockMatch[5] === '三刻') {
        minute = 45;
      }

      if (/(下午|傍晚|晚上|今晚|明晚|每晚)/.test(period) && hour < 12) {
        hour += 12;
      } else if (/中午/.test(period) && hour < 11) {
        hour += 12;
      } else if (
        !period &&
        hour >= 1 &&
        hour <= 6 &&
        /(开会|吃饭|聚餐|下班|电影|直播|周报)/.test(text)
      ) {
        hour += 12;
      }

      let eventDate = new Date(base);
      eventDate.setHours(hour, minute, 0, 0);

      eventDate = firstOccurrence(eventDate);
      if (!hasExplicitDay && eventDate.getTime() <= now.getTime()) {
        eventDate.setDate(eventDate.getDate() + 1);
      }

      let leadMin = 0;
      if (category === 'travel') {
        leadMin = /(航班|飞机|登机|航站楼|值机)/.test(text) ? 150 : 75;
      } else if (category === 'schedule' && !/(周报|吃药|维生素)/.test(text)) {
        leadMin = timing.meetingLeadMinutes;
      }

      let remindDate = new Date(eventDate.getTime() - leadMin * 60000);
      if (remindDate.getTime() <= now.getTime() && eventDate.getTime() > now.getTime()) {
        remindDate = new Date(Math.min(eventDate.getTime(), now.getTime() + 3 * 60000));
      }

      const actualLead = Math.floor((eventDate.getTime() - remindDate.getTime()) / 60000);
      const suffix =
        actualLead > 0
          ? ` (提前${actualLead % 60 === 0 ? `${actualLead / 60}小时` : `${actualLead}分钟`})`
          : '';

      return {
        remindAt: remindDate,
        timeLabel: `${formatFriendlyDateTime(remindDate, now)}${suffix}`,
      };
    }
  }

  // 5. Day anchor without specific clock time
  const fallback = new Date(base);
  if (/明早|今早|每早|早上|上午/.test(text)) {
    fallback.setHours(8, 30, 0, 0);
  } else if (/中午/.test(text)) {
    fallback.setHours(12, 0, 0, 0);
  } else if (/下午/.test(text)) {
    fallback.setHours(15, 0, 0, 0);
  } else if (/今晚|明晚|每晚|晚上/.test(text)) {
    fallback.setHours(20, 0, 0, 0);
  } else if (category === 'parcel') {
    fallback.setHours(timing.parcelDefaultHour, timing.parcelDefaultMinute, 0, 0);
    if (!hasExplicitDay && fallback.getTime() <= now.getTime()) {
      fallback.setTime(now.getTime() + 45 * 60000);
    }
  } else if (category === 'finance') {
    fallback.setHours(timing.billRemindHour, 0, 0, 0);
    if (!hasExplicitDay && fallback.getTime() <= now.getTime()) {
      fallback.setDate(fallback.getDate() + 1);
    }
  } else {
    fallback.setHours(hasExplicitDay ? 9 : 19, 30, 0, 0);
    if (!hasExplicitDay && fallback.getTime() <= now.getTime()) {
      fallback.setTime(now.getTime() + 60 * 60000);
    }
  }

  const adjusted = applyQuietHours(firstOccurrence(fallback), priority, timing, now);
  return {
    remindAt: adjusted,
    timeLabel: formatFriendlyDateTime(adjusted, now),
  };
}

export function buildSmartTitle(
  text: string,
  category: ReminderCategory,
  keyCode?: string,
  location?: string
): string {
  if (category === 'parcel') {
    const locPrefix = location ? `去${location}` : '去取快递';
    return keyCode ? `${locPrefix} (${keyCode})` : locPrefix;
  }
  if (category === 'travel') {
    return keyCode ? `出行提醒 · ${keyCode}` : '航班/高铁出行提醒';
  }
  if (category === 'finance') {
    if (/房租/.test(text)) return keyCode ? `交房租 (${keyCode})` : '交房租提醒';
    if (/房贷/.test(text)) return keyCode ? `还房贷 (${keyCode})` : '还房贷提醒';
    if (/信用卡|还款|账单/.test(text)) {
      return keyCode ? `信用卡/账单还款 (${keyCode})` : '账单还款提醒';
    }
    return keyCode ? `缴费/财务待办 (${keyCode})` : '财务缴费提醒';
  }

  const stripped = text
    .replace(/^[【\[][^】\]]+[】\]]\s*/, '')
    .replace(/^[\u4e00-\u9fa5A-Za-z0-9_\-]{2,8}[：:]\s*/, '')
    .replace(/[。！!？?]+$/, '')
    .trim();

  return stripped.length > 24 ? `${stripped.slice(0, 24)}…` : stripped || '重要待办提醒';
}

/**
 * Deterministic local smart analyzer with Preference Memory & Recurrence integration.
 */
export function analyzeWithLocalEngine(
  input: AnalysisInput,
  rules: PreferenceRule[],
  timing: TimingPreferences = DEFAULT_TIMING_PREFERENCES
): AnalysisResult {
  const now = input.now || new Date();
  const text = (input.text || '').trim();
  const senderTag = extractSenderTag(text);
  const category = detectCategory(text);
  const { keyCode, location } = extractKeyCodeAndLocation(text);
  const { recurrence, recurrenceLabel } = detectRecurrence(text);

  // 1. Check User Preference Memory first
  const matchedRule = evaluatePreferenceRules(text, senderTag, category, rules);

  if (isLoginOtp(text)) {
    return {
      keep: false, redactInput: true, title: '一次性验证码', category: 'noise', priority: 'normal',
      remindAt: null, timeLabel: '即时失效', recurrence: 'none',
      reason: '验证码已在本机过滤，未保留原文', confidence: 0.99, engine: 'local',
      matchedRuleId: matchedRule?.action === 'always_ignore' ? matchedRule.id : undefined,
    };
  }
  if (matchedRule && matchedRule.action === 'always_ignore') {
    return {
      keep: false,
      title: senderTag ? `${senderTag} · 已按偏好静默` : '已按你的偏好过滤',
      senderTag,
      category: 'noise',
      priority: 'normal',
      remindAt: null,
      timeLabel: '无需提醒',
      recurrence: 'none',
      keyCode,
      location,
      reason: `命中记忆规则：${matchedRule.label}`,
      confidence: 0.96,
      engine: 'local',
      matchedRuleId: matchedRule.id,
      matchedRuleSummary: matchedRule.label,
    };
  }

  // 3. Spam / promotion check
  const isPromo =
    /(满\d+减\d+|限时领券|退订回|全场[\d.]+折|狂欢|优惠券|点击链接|秒杀|直播间|特惠|免费领|大促|立即抢购|退订复)/.test(
      text
    );
  const hasHardObligation = /(还款|账单|取件码|检票口|登机口|面试|挂号)/.test(text);

  if (isPromo && !hasHardObligation && !matchedRule) {
    return {
      keep: false,
      title: senderTag ? `${senderTag} · 营销推送` : '商业促销广告',
      senderTag,
      category: 'noise',
      priority: 'normal',
      remindAt: null,
      timeLabel: '已拦截',
      recurrence: 'none',
      reason: '检测到优惠促销/退订特征词，自动过滤避免打扰',
      confidence: 0.91,
      engine: 'local',
    };
  }

  // 4. Actionability & casual chatter check
  const hasTimeCue =
    /(今天|今晚|明天|明早|明晚|后天|大后天|周[一二三四五六日天]|星期[一二三四五六日天]|每天|每日|每周|每月|\d{1,2}月\d{1,2}[日号]|\d{1,2}[:：点]\d{0,2}|\d+\s*(?:分钟|小时|天)后|月底)/.test(
      text
    );
  const hasActionVerb =
    /(取件|快递|包裹|驿站|开会|会议|记得|别忘|不要忘|截止|提交|汇报|发给|带上|买|交|缴费|还款|房贷|账单|房租|高铁|航班|检票|预约|挂号|体检|面试|聚餐|吃饭|电影|抢票|生日|续费|到期|停水|停电|报销|周报|吃药|维生素|打卡)/.test(
      text
    );
  const isCasual = /(哈哈+|笑死|早安|晚安|吃啥|无聊|牛逼|绝了|摸鱼)/.test(text);

  if (
    !matchedRule &&
    !hasActionVerb &&
    !hasTimeCue &&
    !keyCode &&
    recurrence === 'none' &&
    (isCasual || text.length < 12)
  ) {
    return {
      keep: false,
      title: '日常闲聊 / 无待办动作',
      senderTag,
      category: 'noise',
      priority: 'normal',
      remindAt: null,
      timeLabel: '无需提醒',
      recurrence: 'none',
      reason: '未检测到时间节点、凭证码或需要执行的事项',
      confidence: 0.84,
      engine: 'local',
    };
  }

  // 5. Keep & schedule
  const priority: ReminderPriority =
    matchedRule?.priorityOverride ||
    (category === 'travel' || /(紧急|马上|立刻|关门|最后还款|截止)/.test(text)
      ? 'urgent'
      : category === 'parcel' || category === 'finance' || category === 'schedule'
      ? 'high'
      : 'normal');

  const { remindAt, timeLabel } = resolveChineseSchedule(
    text,
    category,
    priority,
    timing,
    now
  );
  const title = buildSmartTitle(text, category, keyCode, location);

  const cues: string[] = [];
  if (matchedRule) cues.push(`命中偏好「${matchedRule.label}」`);
  if (recurrenceLabel) cues.push(`周期「${recurrenceLabel}」`);
  if (hasTimeCue) cues.push('已识别时间信息');
  if (keyCode) cues.push(`提取关键码「${keyCode}」`);
  if (location) cues.push(`地点「${location}」`);
  if (cues.length === 0) cues.push('包含需要跟进的行动事项');

  return {
    keep: true,
    title,
    senderTag,
    category,
    priority,
    remindAt: remindAt.toISOString(),
    timeLabel,
    recurrence,
    recurrenceLabel,
    keyCode,
    location,
    reason: cues.join(' · '),
    confidence: matchedRule ? 0.98 : 0.89,
    engine: 'local',
    matchedRuleId: matchedRule?.id,
    matchedRuleSummary: matchedRule?.label,
  };
}
