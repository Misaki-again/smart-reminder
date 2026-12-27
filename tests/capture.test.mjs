import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_AI_CONFIG, switchProvider } from '@/constants/providers';
import { analyzeSmartMessage, testAIConnection } from '@/services/aiAnalyzer';
import { clipboardSuggestion, existingMessages, prepareBatch, shortcutInput, validateCapture } from '@/services/captureReview';
import { addDays } from '@/services/localCalendar';
import { analyzeWithLocalEngine, splitBatchMessages } from '@/services/localNlpEngine';
import { DEFAULT_TIMING_PREFERENCES as timing } from '@/services/preferenceMemory';
import { buildReminder, createReminderStore } from '@/services/reminderStore';

const input = { text: '30分钟后记得出门' };
const analyze = message => analyzeWithLocalEngine(message, [], timing);
const cloud = { ...switchProvider(DEFAULT_AI_CONFIG, 'qwen'), enableFallbackToLocal: false };

test('valid shortcut URLs decode once and unrelated routes never trigger a capture', () => {
  const text = '时间 15:00 & 一起去 + 100%';
  assert.deepEqual(shortcutInput('smartreminder://capture?source=短信&text=' + encodeURIComponent(text)),
    { sourceApp: '短信', text });
  assert.equal(shortcutInput('smartreminder:///capture?capture=取快递').text, '取快递');
  for (const url of [null, 'https://example.com/?text=x', 'https://app.test/capture?text=x',
    'smartreminder://foo?text=x', 'smartreminder://capture/settings?text=x', 'smartreminder://capture?text=%20']) {
    assert.equal(shortcutInput(url), null);
  }
});

test('batch splitting retains short lines and respects blank-line paragraphs', () => {
  assert.deepEqual(splitBatchMessages('吃药\r\n喝水\r\n交周报'), ['吃药', '喝水', '交周报']);
  assert.deepEqual(splitBatchMessages('周一\n交周报\n   \n吃药'), ['周一\n交周报', '吃药']);
});

test('review skips duplicates before analysis, masks private text, and flags invalid dates for correction', async () => {
  const existing = buildReminder(input, analyze(input));
  const calls = [];
  const rows = await prepareBatch([
    input, { text: '一个半小时后  健身' }, { text: '  一个半小时后 健身 ' },
    { text: '登录验证码 123456' }, { text: '登录验证码 123456' }, { text: '2月30日打卡' },
  ], [existing], async msg => {
    calls.push(msg.text);
    return analyze(msg);
  });
  assert.equal(calls.length, 3);
  assert.equal(rows.filter(row => row.duplicate).length, 3);
  assert.equal(rows[1].item.status, 'pending');
  assert.equal(rows[3].item.status, 'ignored');
  assert.match(rows[5].problem, /日期/);
  assert.doesNotMatch(JSON.stringify(rows), /123456/);
  assert.equal(existingMessages([existing], addDays(new Date(), 1)).size, 0);
  assert.equal(existingMessages([{ ...existing, recurrence: 'weekly' }], addDays(new Date(), 1)).size, 1);
  assert.equal(existingMessages([{ ...existing, status: 'done' }]).size, 0);
});

test('a cloud error aborts review without returning a partial selection', async () => {
  const calls = [];
  await assert.rejects(prepareBatch([input, { text: '一小时后读书' }], [], async msg => {
    calls.push(msg.text);
    if (calls.length === 2) throw Error('network');
    return analyze(msg);
  }), /network/);
  assert.equal(calls.length, 2);
});

test('serialized commit rejects simultaneous duplicates and items that expired while reviewing', async () => {
  const first = buildReminder(input, analyze(input));
  const second = { ...first, id: 'second' };
  const scheduled = [];
  const store = createReminderStore({
    schedule: async item => { scheduled.push(item); return 'notification'; },
    save: async () => {}, cancel: async () => {}, publish: () => {},
  });
  const send = item => store.commit([{ after: item }], true, false, current => validateCapture([item], current));
  const results = await Promise.allSettled([send(first), send(second)]);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected']);
  assert.equal(store.snapshot().length, 1);
  assert.equal(scheduled.length, 1);
  await assert.rejects(send({ ...second, remindAt: new Date(0).toISOString() }), /过期/);
  assert.equal(scheduled.length, 1);
});

test('cloud replies cannot silently turn a string "false" into a reminder', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({
    choices: [{ message: { content: JSON.stringify({ keep: 'false', category: 'task' }) } }],
  }) }));
  await assert.rejects(analyzeSmartMessage(input, cloud, 'test', [], timing), /格式/);
});

test('screenshots with sensitive replies are hidden, and raw images never enter saved records', async t => {
  const data = { keep: true, title: '登录验证码 123456', keyCode: '123456' };
  const request = { text: '', imageUri: 'data:image/jpeg;base64,private-image', imageBase64: 'private-image' };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({
    choices: [{ message: { content: JSON.stringify(data) } }],
  }) }));
  const result = await analyzeSmartMessage(request, cloud, 'test', [], timing);
  assert.equal(result.redactInput, true);
  assert.doesNotMatch(JSON.stringify(buildReminder(request, result)), /private-image|123456/);
  const plain = buildReminder(request, analyze(input));
  assert.equal(plain.fromImage, true);
  assert.doesNotMatch(JSON.stringify(plain), /private-image/);
  await assert.rejects(analyzeSmartMessage({ ...request, text: '说明' }, DEFAULT_AI_CONFIG, '', [], timing), /截图/);
});

test('remote API keys require HTTPS and error messages do not echo provider responses', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 401, text: async () => 'private-detail' }));
  for (const baseUrl of ['http://example.test/v1', 'https://example.test/v1?secret=x', 'https://user:secret@example.test/']) {
    await assert.rejects(analyzeSmartMessage(input, { ...cloud, baseUrl }, 'test', [], timing), /HTTPS/);
  }
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(analyzeSmartMessage(input, cloud, 'test', [], timing), e =>
    e.message.includes('401') && !e.message.includes('private-detail'));
  const testResult = await testAIConnection(cloud, 'test');
  assert.equal(testResult.ok, false);
  assert.doesNotMatch(testResult.message, /private-detail/);
});

test('neither a transport error nor a malformed success body is echoed to the user', async t => {
  const sensitive = 'private-synthetic-field';
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error(sensitive); });
  for (const failure of ['transport', 'parse']) {
    if (failure === 'parse') fetch.mock.mockImplementation(async () => ({
      ok: true, json: async () => { throw SyntaxError(sensitive); },
    }));
    await assert.rejects(analyzeSmartMessage(input, cloud, 'test', [], timing), error =>
      !error.message.includes(sensitive) && /无法连接|有效消息/.test(error.message));
    const result = await testAIConnection(cloud, 'test');
    assert.equal(result.ok, false);
    assert.ok(!result.message.includes(sensitive));
  }
});

test('clipboard suggestions skip ignored messages, saved items, URLs and login codes', () => {
  assert.equal(clipboardSuggestion(input.text, null, []), input.text);
  assert.equal(clipboardSuggestion(input.text, input.text, []), null);
  assert.equal(clipboardSuggestion(input.text, null, [{ rawText: ' ' + input.text }]), null);
  for (const text of ['https://example.test/', 'SMARTREMINDER://capture?text=x', '短信验证码 123456', '喝水', 'x'.repeat(501)]) {
    assert.equal(clipboardSuggestion(text, null, []), null);
  }
});
