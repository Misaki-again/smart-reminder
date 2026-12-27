const NUMBER = '零一二三四五六七八九';
const RELATIVE = /(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3}|半)\s*(?:个(半)?)?\s*(分钟|小时|天|周)(半)?(?:以|之)?后/;
const CLOCK = /(?:^|[^\d])(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|今晚|明早|明晚|每早|每晚|今早|早|晚)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*(?:[:：](\d{2})(?!\d)|[点时](?!点|间)(?:(\d{1,2})分?|(半|一刻|三刻)|([零一二两三四五六七八九十]{1,3})分)?)/;
const CLOSING_CLOCK = new RegExp(CLOCK.source + '\\s*(?:关门|打烊|下班|结束营业)');
export const MONTH_DATE = /(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/;
const DAY = /今天|今日|今早|今晚|明天|明日|明早|明晚|后天|(?:周|星期)[一二三四五六日天]|每[天日周月晚早]|每个?工作日|\d{1,2}月\d{1,2}[日号]|月底/;

function numberValue(raw: string) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  if (raw === '半') return 0.5;
  if (raw === '两') return 2;
  if (raw.length === 1 && raw !== '十') return NUMBER.indexOf(raw);
  const tens = raw.match(/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/);
  if (tens) return (tens[1] ? NUMBER.indexOf(tens[1]) : 1) * 10 + (tens[2] ? NUMBER.indexOf(tens[2]) : 0);
  return -1;
}

export function hasDateOrInterval(text: string): boolean {
  return DAY.test(text) || RELATIVE.test(text);
}

export function hasTimeCue(text: string): boolean {
  return hasDateOrInterval(text) || CLOCK.test(text);
}

export function relativeTime(text: string, now: Date): { date: Date; calendarDays: boolean } | null {
  const match = text.match(RELATIVE);
  if (!match) return null;
  const unit = match[3];
  const n = numberValue(match[1]) + (match[2] || match[4] ? 0.5 : 0);
  if (n <= 0 || n > 100000) return null;
  const days = unit === '天' ? n : unit === '周' ? n * 7 : 0;
  if (days && Number.isInteger(days)) {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    return { date, calendarDays: true };
  }
  const minutes = days ? days * 1440 : unit === '小时' ? n * 60 : n;
  return { date: new Date(now.getTime() + minutes * 60000), calendarDays: false };
}

export function clockParts(text: string, closing = false): { hour: number; minute: number } | null {
  // In “周五三点” the first numeral belongs to the weekday.
  const message = text.replace(/(?:周|星期)[一二三四五六日天]/g, ' ');
  const match = message.match(closing ? CLOSING_CLOCK : CLOCK);
  if (!match) return null;
  const [, period, rawHour, mm, minutes, fraction, cnMinutes] = match;
  let hour = numberValue(rawHour);
  const minute = fraction === '半' ? 30 : fraction === '一刻' ? 15 : fraction === '三刻' ? 45
    : numberValue(mm || minutes || cnMinutes || '0');
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  if (/下午|傍晚|晚/.test(period) && hour < 12) hour += 12;
  else if (period === '中午' && hour < 11) hour += 12;
  else if (period === '凌晨' && hour === 12) hour = 0;
  else if (!period && !mm && hour >= 1 && hour <= 6 && /开会|吃饭|聚餐|下班|电影|直播|周报/.test(text)) hour += 12;
  return { hour, minute };
}

export function invalidTimeHint(text: string, now: Date): string | undefined {
  const monthly = text.match(/每个?月\s*(\d+)\s*[日号]/);
  if (monthly && (Number(monthly[1]) < 1 || Number(monthly[1]) > 31)) return '每月日期应在 1 至 31 日之间';
  const md = text.match(MONTH_DATE);
  if (md) {
    const month = Number(md[2]) - 1;
    const day = Number(md[3]);
    const currentYear = now.getFullYear();
    const pastDay = new Date(currentYear, month, day) < new Date(currentYear, now.getMonth(), now.getDate());
    const year = Number(md[1] ?? currentYear + Number(pastDay));
    const date = new Date(year, month, day);
    if (date.getMonth() !== month || date.getDate() !== day) return '日期不存在，请检查月份和日期';
  }
  if (CLOCK.test(text) && !clockParts(text)) return '无法识别这个时间，请使用 00:00 到 23:59';
  if (RELATIVE.test(text) && !relativeTime(text, now)) return '请使用有效的时间间隔';
}
