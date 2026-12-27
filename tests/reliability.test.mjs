import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_AI_CONFIG, switchProvider } from '@/constants/providers';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import {
  analyzeWithLocalEngine,
  computeNextRecurrenceDate,
  getContextualSnoozeOptions,
} from '@/services/localNlpEngine';
import { INITIAL_PREFERENCE_RULES, DEFAULT_TIMING_PREFERENCES } from '@/services/preferenceMemory';
import {
  buildReminder,
  createReminderStore,
  notificationNote,
  reminderTimeLabel,
} from '@/services/reminderStore';

const rules = INITIAL_PREFERENCE_RULES;
const timing = DEFAULT_TIMING_PREFERENCES;
const cloud = switchProvider(DEFAULT_AI_CONFIG, 'deepseek');

for (const [text, reference, expected] of [
  ['本周五下午3点开会', '2026-12-25T09:00', '2026-12-25T14:45'],
  ['每周五下午5点提交周报', '2026-12-25T09:00', '2026-12-25T17:00'],
  ['每周五下午5点前提交周报', '2026-12-25T18:00', '2027-01-01T17:00'],
  ['每个工作日上午9点打卡', '2026-12-26T08:00', '2026-12-28T09:00'],
  ['周一到周五上午9点打卡', '2026-12-25T14:00', '2026-12-28T09:00'],
  ['每月31号上午9点还房贷', '2026-12-01T10:00', '2026-12-31T09:00'],
  ['每月25号上午10点还房贷', '2026-12-25T14:00', '2027-01-25T10:00'],
  ['每月31号上午9点还房贷', '2028-02-02T09:00', '2028-02-29T09:00'],
  ['明天下午3点开会', '2026-12-26T14:00', '2026-12-27T14:45'],
]) {
  test(reference + ' ' + text, () => {
    const result = analyzeWithLocalEngine({ text, now: new Date(reference) }, rules, timing);
    assert.equal(result.keep, true);
    assert.equal(result.remindAt, new Date(expected).toISOString());
  });
}

test('a February clamp preserves the intended March day', () => {
  const jan = new Date(2027, 0, 31, 10);
  const feb = computeNextRecurrenceDate(jan.toISOString(), 'monthly', jan, 31);
  assert.deepEqual(feb, new Date(2027, 1, 28, 10));
  assert.deepEqual(computeNextRecurrenceDate(feb.toISOString(), 'monthly', feb, 31),
    new Date(2027, 2, 31, 10));
});

test('relative labels follow midnight and snoozing never moves an item earlier', () => {
  const now = new Date(2026, 11, 26, 10);
  const remindAt = new Date(2026, 11, 26, 15).toISOString();
  assert.equal(reminderTimeLabel({ remindAt, timeLabel: '明天 15:00' }, now), '今天 15:00');
  const options = getContextualSnoozeOptions(timing, now, remindAt);
  assert.deepEqual(options[0].targetDate, new Date(2026, 11, 26, 15, 15));
  assert.ok(options.every(option => option.targetDate > new Date(remindAt)));
});

test('past one-off reminders require confirmation', () => {
  const input = { text: '今天上午9点开会', now: new Date(2020, 11, 25, 14) };
  assert.throws(() => buildReminder(input, analyzeWithLocalEngine(input, rules, timing)), /已过/);
});

for (const config of [DEFAULT_AI_CONFIG, cloud]) {
  test(config.providerId + ' filters OTPs before network and persistence', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
    for (const text of ['【测试服务】登录验证码 123456，5分钟有效', '验证码：123456', 'OTP 123456']) {
      const input = { text, imageUri: 'test-file' };
      const result = await analyzeSmartMessage(input, config, 'fake', [], timing);
      assert.equal(result.keep, false);
      assert.doesNotMatch(JSON.stringify(buildReminder(input, result)), /123456|test-file/);
    }
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('ignore rules block requests and switching providers isolates vision models', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  const qwen = { ...switchProvider(cloud, 'qwen'), visionModel: 'private-model' };
  const deepseek = switchProvider(qwen, 'deepseek');
  assert.equal(deepseek.visionModel, '');
  assert.equal(switchProvider(deepseek, 'qwen').visionModel, 'private-model');
  await assert.rejects(analyzeSmartMessage({ text: '', imageBase64: 'test' },
    deepseek, 'fake', rules, timing), /不支持图片/);
  const filtered = await analyzeSmartMessage({ text: '广告退订回TD' }, cloud, 'fake', rules, timing);
  assert.equal(filtered.keep, false);
  assert.equal(fetch.mock.callCount(), 0);
});

function setup() {
  const original = { id: 'a', status: 'pending', remindAt: 'original', notificationId: 'old' };
  const queue = new Map([['old', 'original']]);
  let counter = 0;
  const io = {
    publish: items => { io.items = items; },
    save: async () => {},
    schedule: async item => {
      const id = String(++counter);
      queue.set(id, item.remindAt);
      return id;
    },
    cancel: async id => { queue.delete(id); },
  };
  const store = createReminderStore(io);
  store.hydrate([original]);
  return { io, queue, store, original };
}

for (const status of ['done', 'ignored', 'deleted', 'pending']) {
  test('undo ' + status + ' restores the correct notification without reverting other rows', async () => {
    const { store, queue, original, io } = setup();
    const after = status === 'deleted' ? undefined : { ...original, status, remindAt: 'later' };
    const { undo } = await store.commit([{ before: original, after }], true);
    assert.deepEqual([...queue.values()], status === 'pending' ? ['later'] : []);
    await store.commit([{ after: { id: 'other', status: 'ignored' } }], true);
    const { saved } = await store.commit(undo, true);
    assert.equal(queue.size, 1);
    assert.notEqual(saved[0].notificationId, 'old');
    assert.equal(queue.get(saved[0].notificationId), 'original');
    assert.equal(io.items.length, 2);
  });
}

test('a failed batch save cancels only new notifications and the queue recovers', async () => {
  const { store, queue, original, io } = setup();
  io.save = async () => { throw Error('write failure'); };
  await assert.rejects(store.commit([
    { before: original, after: { ...original, remindAt: 'later' } },
    { after: { id: 'new', status: 'pending', remindAt: 'tomorrow' } },
  ], true), /write failure/);
  assert.deepEqual([...queue.entries()], [['old', 'original']]);
  assert.deepEqual(io.items, [original]);
  io.save = async () => {};
  io.schedule = async () => undefined;
  const { saved } = await store.commit([{ before: original, after: { ...original } }], true);
  assert.equal(saved[0].notificationId, undefined);
  assert.match(notificationNote(saved), /未安排系统通知/);
});
