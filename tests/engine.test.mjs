import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyzeWithLocalEngine,
  computeNextRecurrenceDate,
  getContextualSnoozeOptions,
  getTimelineBucket,
  resolveChineseSchedule,
  splitBatchMessages,
} from '../src/services/localNlpEngine.ts';
import {
  DEFAULT_TIMING_PREFERENCES,
  deriveRuleFromItem,
  INITIAL_PREFERENCE_RULES,
  parseNaturalLanguageRule,
} from '../src/services/preferenceMemory.ts';

const FIXED_NOW = new Date('2026-12-26T14:00:00+08:00'); // Saturday 14:00

test('keeps parcel pickup SMS, extracts pickup code & station location, and schedules evening reminder', () => {
  const res = analyzeWithLocalEngine(
    {
      text: '【菜鸟驿站】您的包裹已到幸福里3号店，凭取件码 5-2-3041 尽快领取，21:00关门。',
      sourceApp: '短信',
      now: FIXED_NOW,
    },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );

  assert.equal(res.keep, true);
  assert.equal(res.category, 'parcel');
  assert.equal(res.keyCode, '5-2-3041');
  assert.equal(res.location, '幸福里3号店');
  assert.ok(res.remindAt, 'remindAt should be scheduled');
  const scheduled = new Date(res.remindAt);
  assert.equal(scheduled.getHours(), 18);
  assert.equal(scheduled.getMinutes(), 30);
});

test('filters out transient 5-minute login OTPs automatically', () => {
  const res = analyzeWithLocalEngine(
    {
      text: '【云服务】您的登录验证码为 839204，5分钟内有效，请勿泄露给他人。',
      sourceApp: '短信',
      now: FIXED_NOW,
    },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );

  assert.equal(res.keep, false);
  assert.equal(res.category, 'noise');
});

test('filters promotional marketing SMS but allows user Preference Memory to override with always_keep', () => {
  const promoText =
    '【星巴克会员】年末限时买一送一领券狂欢，全场特惠，退订回TD。';

  const initialRes = analyzeWithLocalEngine(
    { text: promoText, sourceApp: '短信', now: FIXED_NOW },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(initialRes.keep, false);

  const fakeIgnoredCard = {
    id: 'card-1',
    title: initialRes.title,
    rawText: promoText,
    sourceApp: '短信',
    senderTag: initialRes.senderTag,
    category: 'noise',
    priority: 'normal',
    status: 'ignored',
    remindAt: null,
    timeLabel: '已拦截',
    reason: initialRes.reason,
    engine: 'local',
    confidence: 0.9,
    createdAt: FIXED_NOW.toISOString(),
  };

  const learnedDraft = deriveRuleFromItem(fakeIgnoredCard, 'always_keep');
  assert.equal(learnedDraft.matchField, 'sender');
  assert.equal(learnedDraft.pattern, '星巴克会员');

  const updatedRules = [
    {
      ...learnedDraft,
      id: 'learned-1',
      hitCount: 1,
      createdAt: FIXED_NOW.toISOString(),
    },
    ...INITIAL_PREFERENCE_RULES,
  ];

  const afterLearnRes = analyzeWithLocalEngine(
    {
      text: '【星巴克会员】新品拿铁限时领券5折特惠，退订回TD。',
      sourceApp: '短信',
      now: FIXED_NOW,
    },
    updatedRules,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(afterLearnRes.keep, true);
  assert.equal(afterLearnRes.matchedRuleId, 'learned-1');
});

test('tapping "这类别烦我" learns sender block rule and mutes future notifications', () => {
  const gameNotice = '【某手游】今晚8点跨服联赛开启，记得上线领取奖励！';
  const before = analyzeWithLocalEngine(
    { text: gameNotice, sourceApp: '推送', now: FIXED_NOW },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(before.keep, true);

  const card = {
    id: 'card-2',
    title: before.title,
    rawText: gameNotice,
    sourceApp: '推送',
    senderTag: before.senderTag,
    category: before.category,
    priority: before.priority,
    status: 'pending',
    remindAt: before.remindAt,
    timeLabel: before.timeLabel,
    reason: before.reason,
    engine: 'local',
    confidence: 0.88,
    createdAt: FIXED_NOW.toISOString(),
  };

  const muteRuleDraft = deriveRuleFromItem(card, 'always_ignore');
  const rulesWithMute = [
    {
      ...muteRuleDraft,
      id: 'mute-game',
      hitCount: 1,
      createdAt: FIXED_NOW.toISOString(),
    },
    ...INITIAL_PREFERENCE_RULES,
  ];

  const after = analyzeWithLocalEngine(
    {
      text: '【某手游】明天下午3点新副本开启，记得预约！',
      sourceApp: '推送',
      now: FIXED_NOW,
    },
    rulesWithMute,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(after.keep, false);
  assert.equal(after.matchedRuleId, 'mute-game');
});

test('parses natural-language user habit statements accurately', () => {
  const r1 = parseNaturalLanguageRule('老板老张发的消息一律紧急提醒');
  assert.ok(r1);
  assert.equal(r1.action, 'always_keep');
  assert.equal(r1.matchField, 'sender');
  assert.equal(r1.pattern, '老张');
  assert.equal(r1.priorityOverride, 'urgent');

  const r2 = parseNaturalLanguageRule('所有来自拼多多的消息都别烦我');
  assert.ok(r2);
  assert.equal(r2.action, 'always_ignore');

  const r3 = parseNaturalLanguageRule('包含「报销」的都要提醒我');
  assert.ok(r3);
  assert.equal(r3.action, 'always_keep');
  assert.equal(r3.pattern, '报销');
});

test('subtracts meeting lead time and defers quiet-hours non-urgent tasks to morning', () => {
  const meeting = resolveChineseSchedule(
    '明天下午3点开评审会',
    'schedule',
    'high',
    DEFAULT_TIMING_PREFERENCES,
    FIXED_NOW
  );
  assert.equal(meeting.remindAt.getDate(), 27);
  assert.equal(meeting.remindAt.getHours(), 14);
  assert.equal(meeting.remindAt.getMinutes(), 45);

  const lateNow = new Date('2026-12-26T23:20:00+08:00');
  const lateTask = resolveChineseSchedule(
    '记得买洗衣液',
    'task',
    'normal',
    DEFAULT_TIMING_PREFERENCES,
    lateNow
  );
  assert.equal(lateTask.remindAt.getDate(), 27);
  assert.equal(lateTask.remindAt.getHours(), 8);
  assert.equal(lateTask.remindAt.getMinutes(), 30);
});

test('detects recurring reminders and computes next cycle date accurately', () => {
  const weekly = analyzeWithLocalEngine(
    {
      text: '团队通知：每周五下午5点提交本周工作周报',
      sourceApp: '微信',
      now: FIXED_NOW,
    },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(weekly.keep, true);
  assert.equal(weekly.recurrence, 'weekly');
  assert.equal(weekly.recurrenceLabel, '每周五');

  const monthly = analyzeWithLocalEngine(
    {
      text: '每月25号记得还房贷 4500元',
      sourceApp: '手动输入',
      now: FIXED_NOW,
    },
    INITIAL_PREFERENCE_RULES,
    DEFAULT_TIMING_PREFERENCES
  );
  assert.equal(monthly.keep, true);
  assert.equal(monthly.recurrence, 'monthly');
  assert.equal(monthly.keyCode, '¥4500');

  // Completing a weekday task on Friday rolls over to Monday (skipping Sat/Sun)
  const fri = new Date('2026-12-25T10:00:00+08:00');
  const nextWeekday = computeNextRecurrenceDate(fri.toISOString(), 'weekdays', fri);
  assert.ok(nextWeekday);
  assert.equal(nextWeekday.getDay(), 1); // Monday
});

test('splits multi-line batch chat bursts, classifies timeline buckets, and suggests contextual snooze', () => {
  const lines = splitBatchMessages(
    '老张：明天下午3点开会\n【XX商店】满300减50领券，退订回TD\n每月25号还房贷 4500元'
  );
  assert.equal(lines.length, 3);

  const soonIso = new Date(FIXED_NOW.getTime() + 45 * 60000).toISOString();
  const todayEveningIso = new Date('2026-12-26T20:00:00+08:00').toISOString();
  const tomorrowIso = new Date('2026-12-27T10:00:00+08:00').toISOString();
  const nextWeekIso = new Date('2026-12-30T10:00:00+08:00').toISOString();

  assert.equal(getTimelineBucket(soonIso, FIXED_NOW), 'soon');
  assert.equal(getTimelineBucket(todayEveningIso, FIXED_NOW), 'today');
  assert.equal(getTimelineBucket(tomorrowIso, FIXED_NOW), 'tomorrow');
  assert.equal(getTimelineBucket(nextWeekIso, FIXED_NOW), 'upcoming');

  const snoozes = getContextualSnoozeOptions(DEFAULT_TIMING_PREFERENCES, FIXED_NOW);
  assert.ok(snoozes.some((o) => o.id === 'evening'), 'should offer evening snooze at 14:00');
  assert.ok(snoozes.some((o) => o.id === 'tomorrow9'), 'should offer tomorrow morning snooze');
});
