import type { ReminderItem } from '@/types/models';

export interface SimulationScenario {
  id: string;
  sourceApp: string;
  label: string;
  expectedHint: 'keep' | 'skip';
  text: string;
}

export const SIMULATION_SCENARIOS: SimulationScenario[] = [
  {
    id: 'sim-parcel',
    sourceApp: '短信',
    label: '📦 驿站取件码',
    expectedHint: 'keep',
    text: '【菜鸟驿站】您的包裹已到幸福里3号店，凭取件码 5-2-3041 尽快领取，21:00关门。',
  },
  {
    id: 'sim-meeting',
    sourceApp: '微信',
    label: '💬 老板约明天开会',
    expectedHint: 'keep',
    text: '老张：明天下午3点在3楼会议室过一下季度方案，记得把最新版报价单带上。',
  },
  {
    id: 'sim-promo',
    sourceApp: '短信',
    label: '🛍️ 电商大促广告',
    expectedHint: 'skip',
    text: '【潮流服饰旗舰店】年末狂欢全场5折起，满300减50限时领券，点击链接抢购，退订回TD。',
  },
  {
    id: 'sim-otp',
    sourceApp: '短信',
    label: '🔐 一次性登录验证码',
    expectedHint: 'skip',
    text: '【云账号】您的登录验证码为 839204，5分钟内有效，请勿泄露给他人。',
  },
  {
    id: 'sim-bill',
    sourceApp: '银行通知',
    label: '💳 信用卡最后还款',
    expectedHint: 'keep',
    text: '【招商银行】您尾号8821信用卡本期应还金额 2,360.50 元，最后还款日为本周五，请留意资金安排。',
  },
  {
    id: 'sim-train',
    sourceApp: '铁路12306',
    label: '🚄 高铁检票出行',
    expectedHint: 'keep',
    text: '【铁路12306】您已购明天09:40上海虹桥站至杭州东站 G7305 次列车，检票口12B，请提前进站候车。',
  },
  {
    id: 'sim-property',
    sourceApp: '业主群',
    label: '🏠 物业停水通知',
    expectedHint: 'keep',
    text: '【阳光物业】因管网维修，明天上午9点至下午4点小区暂停供水，请各位业主今晚提前储水。',
  },
  {
    id: 'sim-recurring',
    sourceApp: '微信',
    label: '🔁 每周五发周报',
    expectedHint: 'keep',
    text: '团队通知：每周五下午5点前记得在钉钉提交本周工作周报。',
  },
  {
    id: 'sim-chat',
    sourceApp: '微信群',
    label: '😂 群聊日常闲聊',
    expectedHint: 'skip',
    text: '哈哈哈哈刚才那个视频笑死我了，你们晚上吃啥？',
  },
];

export function createSeedReminders(now: Date = new Date()): ReminderItem[] {
  const todayEvening = new Date(now);
  todayEvening.setHours(18, 30, 0, 0);
  if (todayEvening.getTime() <= now.getTime()) {
    todayEvening.setTime(now.getTime() + 45 * 60000);
  }

  const tomorrowMeeting = new Date(now);
  tomorrowMeeting.setDate(tomorrowMeeting.getDate() + 1);
  tomorrowMeeting.setHours(14, 45, 0, 0);

  return [
    {
      id: 'seed-parcel-1',
      title: '去幸福里3号店 (5-2-3041)',
      rawText: '【菜鸟驿站】您的包裹已到幸福里3号店，凭取件码 5-2-3041 尽快领取，21:00关门。',
      sourceApp: '短信',
      senderTag: '菜鸟驿站',
      category: 'parcel',
      priority: 'high',
      status: 'pending',
      remindAt: todayEvening.toISOString(),
      timeLabel: '今天下班顺路提醒',
      keyCode: '5-2-3041',
      location: '幸福里3号店',
      reason: '命中偏好「包含取件码一律自动设提醒」 · 提取关键码「5-2-3041」',
      engine: 'local',
      matchedRuleId: 'rule-preset-pickup',
      matchedRuleSummary: '包含「取件码」一律自动设提醒',
      confidence: 0.98,
      createdAt: new Date(now.getTime() - 25 * 60000).toISOString(),
    },
    {
      id: 'seed-meeting-2',
      title: '明天下午3点在3楼会议室过一下季度方案…',
      rawText: '老张：明天下午3点在3楼会议室过一下季度方案，记得把最新版报价单带上。',
      sourceApp: '微信',
      senderTag: '老张',
      category: 'schedule',
      priority: 'high',
      status: 'pending',
      remindAt: tomorrowMeeting.toISOString(),
      timeLabel: '明天 14:45 (提前15分钟)',
      location: '3楼会议室',
      reason: '检测到明确会议时间与待办物品 · 自动提前15分钟提醒',
      engine: 'local',
      confidence: 0.92,
      createdAt: new Date(now.getTime() - 55 * 60000).toISOString(),
    },
    {
      id: 'seed-promo-3',
      title: '潮流服饰旗舰店 · 已按偏好静默',
      rawText: '【潮流服饰旗舰店】年末狂欢全场5折起，满300减50限时领券，退订回TD。',
      sourceApp: '短信',
      senderTag: '潮流服饰旗舰店',
      category: 'noise',
      priority: 'normal',
      status: 'ignored',
      remindAt: null,
      timeLabel: '已拦截',
      reason: '命中记忆规则：屏蔽含「退订回TD」的营销短信',
      engine: 'local',
      matchedRuleId: 'rule-preset-promo',
      matchedRuleSummary: '屏蔽含「退订回TD」的营销短信',
      confidence: 0.96,
      createdAt: new Date(now.getTime() - 90 * 60000).toISOString(),
    },
  ];
}
