import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_AI_CONFIG, switchProvider } from '@/constants/providers';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import { analyzeWithLocalEngine } from '@/services/localNlpEngine';
import {
  applyQuietHours, DEFAULT_TIMING_PREFERENCES as timing, extractSenderTag,
  parseNaturalLanguageRule, sameCondition,
} from '@/services/preferenceMemory';

for (const [text, pattern, field, action] of [
  ['所有来自拼多多的消息都别烦我', '拼多多', 'sender', 'always_ignore'],
  ['来自老张的消息一律紧急提醒', '老张', 'sender', 'always_keep'],
  ['物业发来的通知不要提醒', '物业', 'sender', 'always_ignore'],
  ['忽略所有带有广告的推送', '广告', 'keyword', 'always_ignore'],
  ['别提醒我直播间', '直播间', 'keyword', 'always_ignore'],
  ['不再提醒直播间', '直播间', 'keyword', 'always_ignore'],
  ['包含「报销」的消息必提醒', '报销', 'keyword', 'always_keep'],
]) {
  test('natural language rule ' + text, () => {
    const rule = parseNaturalLanguageRule(text);
    assert.equal(rule.pattern, pattern);
    assert.equal(rule.matchField, field);
    assert.equal(rule.action, action);
    const message = field === 'sender' ? '【' + pattern + '】明天上午10点出门' : '明天上午10点' + pattern;
    const result = analyzeWithLocalEngine({ text: message }, [{ ...rule, id: 'test' }], timing);
    assert.equal(result.keep, action === 'always_keep');
    assert.equal(result.matchedRuleId, 'test');
  });
}

test('rule identity ignores capitalization but separates keywords from senders', () => {
  const a = parseNaturalLanguageRule('来自「Team」的都要提醒');
  const b = parseNaturalLanguageRule('忽略来自「team」的消息');
  const c = parseNaturalLanguageRule('包含「team」的消息都提醒');
  assert.equal(sameCondition(a, b), true);
  assert.equal(sameCondition(b, c), false);
  assert.equal(parseNaturalLanguageRule('添加验证码 123456'), null);
  assert.equal(parseNaturalLanguageRule('登录验证码必须提醒'), null);
});

test('times near the start of a message are not mistaken for a sender', () => {
  assert.equal(extractSenderTag('明天09:40出发'), undefined);
  assert.equal(extractSenderTag('15:00讨论项目'), undefined);
  assert.equal(extractSenderTag('老张：15:00讨论项目'), '老张');
});

test('local rules win over the model without disclosing unrelated names or patterns', async t => {
  const rules = [
    { ...parseNaturalLanguageRule('来自「不相关联系人」的都要提醒'), id: 'other' },
    { ...parseNaturalLanguageRule('来自「同事小林」的消息一律紧急提醒'), id: 'important' },
    { ...parseNaturalLanguageRule('忽略来自「私人群」的消息'), id: 'private' },
  ];
  const cloud = { ...switchProvider(DEFAULT_AI_CONFIG, 'deepseek'), enableFallbackToLocal: false };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const prompt = JSON.parse(options.body).messages;
    assert.doesNotMatch(JSON.stringify(prompt), /不相关联系人|私人群/);
    assert.doesNotMatch(prompt[0].content, /同事小林/);
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({
      keep: false, title: '普通信息', senderTag: '分类器误识别', category: 'noise', priority: 'normal',
    }) } }] }) };
  });
  const result = await analyzeSmartMessage({ text: '【同事小林】明天提交报告' }, cloud, 'test', rules, timing);
  assert.equal(result.keep, true);
  assert.equal(result.priority, 'urgent');
  assert.equal(result.matchedRuleId, 'important');
  const ignored = await analyzeSmartMessage({ text: '【私人群】明天提交报告' }, cloud, 'test', rules, timing);
  assert.equal(ignored.keep, false);
  assert.equal(fetch.mock.callCount(), 1);
});

test('quiet ending time includes the first half hour and respects an urgent exception', () => {
  const now = new Date(2026, 11, 25, 5);
  const target = new Date(2026, 11, 25, 8, 15);
  assert.deepEqual(applyQuietHours(target, 'normal', timing, now), new Date(2026, 11, 25, 8, 30));
  assert.deepEqual(applyQuietHours(target, 'urgent', timing, now), target);
  assert.deepEqual(applyQuietHours(target, 'normal', { ...timing, quietEndHour: 7 }, now), target);
});
