import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Only replace device boundaries. Exercise the same service modules as the app.
const stubs = new Map(Object.entries({
  'react-native': 'export const Platform = { OS: "ios" };',
  'expo-calendar': `
    export const EntityTypes = { REMINDER: 'reminder', EVENT: 'event' };
    export const calendars = { reminder: [], event: [] };
    export const getCalendars = async type => calendars[type];
    export const requestRemindersPermissions = async () => ({ status: 'granted' });
    export const requestCalendarPermissions = async () => ({ status: 'granted' });
  `,
  'expo-clipboard': `
    export const clipboard = { status: 'saved' };
    export const setStringAsync = async () => {
      if (clipboard.status === 'error') throw Error('permission');
      return clipboard.status === 'saved';
    };
  `,
  'expo-notifications': `
    export const DEFAULT_ACTION_IDENTIFIER = 'open';
    export const SchedulableTriggerInputTypes = { DATE: 'date' };
    export const calls = { requests: [], categories: [], permission: 'granted', cleared: 0 };
    export const getPermissionsAsync = async () => ({ status: calls.permission });
    export const requestPermissionsAsync = getPermissionsAsync;
    export const setNotificationHandler = () => {};
    export const setNotificationCategoryAsync = async (...args) => calls.categories.push(args);
    export const scheduleNotificationAsync = async value => {
      calls.requests.push({ ...value, identifier: 'request-id' });
      return 'request-id';
    };
    export const getAllScheduledNotificationsAsync = async () => calls.requests;
    export const addNotificationResponseReceivedListener = callback => {
      calls.listener = callback;
      return { remove: () => { calls.listener = null; } };
    };
    export const getLastNotificationResponse = () => calls.last;
    export const clearLastNotificationResponse = () => { calls.last = null; calls.cleared++; };
  `,
  'expo-haptics': '',
  'expo-secure-store': `
    export const secure = new Map();
    export const getItemAsync = async key => secure.get(key);
    export const deleteItemAsync = async key => secure.delete(key);
    export async function setItemAsync(key, value) {
      if (secure.has('locked')) throw Error('locked');
      secure.set(key, value);
    }
  `,
  '@react-native-async-storage/async-storage': `
    export const data = new Map();
    export default {
      async getItem(key) { return data.get(key) ?? null; },
      async setItem(key, value) { data.set(key, value); },
      async removeItem(key) { data.delete(key); },
    };
  `,
}));
const hooks = registerHooks({
  resolve(name, context, next) {
    if (!stubs.has(name)) return next(name, context);
    return { url: 'data:text/javascript,' + encodeURIComponent(stubs.get(name)), shortCircuit: true };
  },
});
const { Platform } = await import('react-native');
const { secure } = await import('expo-secure-store');
const { clipboard } = await import('expo-clipboard');
const { calendars } = await import('expo-calendar');
const { data, default: storage } = await import('@react-native-async-storage/async-storage');
const { calls } = await import('expo-notifications');
const { copyToClipboard, sendTestNotification, syncToSystemReminderOrCalendar, scheduleReminderNotification, getNotificationRepairs,
  listenForReminderResponses, configureNotificationsOnce } = await import('@/services/nativeBridge');
const { loadStoredReminders, loadStoredRules, saveProviderApiKeyStorage,
  loadProviderApiKey, saveRecognitionSettings, loadStoredTiming } = await import('@/services/storage');
hooks.deregister();

test('iOS uses writable reminder calendar and falls back to an event if unavailable', async () => {
  const item = { title: '会议', rawText: '明天开会', keyCode: 'B203', remindAt: new Date().toISOString() };
  const written = [];
  calendars.reminder = [
    { allowsModifications: false },
    { allowsModifications: true, createReminder: async row => written.push(row) },
  ];
  calendars.event = [{ allowsModifications: true, createEvent: async row => written.push(row) }];
  assert.equal((await syncToSystemReminderOrCalendar(item)).ok, true);
  assert.equal(written[0].dueDate.toISOString(), item.remindAt);
  calendars.reminder = [];
  assert.equal((await syncToSystemReminderOrCalendar(item)).ok, true);
  assert.equal(written[1].startDate.toISOString(), item.remindAt);
  for (const copy of written) {
    assert.equal(copy.alarms[0].relativeOffset, 0);
    assert.match(copy.notes, /B203/);
  }
  assert.equal((await syncToSystemReminderOrCalendar({ ...item, remindAt: null })).ok, false);
  calendars.event = [];
  assert.equal((await syncToSystemReminderOrCalendar(item)).ok, false);
  assert.equal(written.length, 2);
});

test('temporary storage failures and malformed records cannot overwrite saved data', async t => {
  data.clear();
  data.set('sr_reminders_v1', 'existing');
  const mock = t.mock.method(storage, 'getItem', async () => { throw Error('unavailable'); });
  await assert.rejects(loadStoredReminders(), /unavailable/);
  assert.equal(data.get('sr_reminders_v1'), 'existing');
  mock.mock.restore();
  await assert.rejects(loadStoredReminders(), SyntaxError);
  assert.equal(data.get('sr_reminders_v1'), 'existing');
  data.set('sr_pref_rules_v1', '{}');
  await assert.rejects(loadStoredRules());
  assert.equal(data.get('sr_pref_rules_v1'), '{}');
  data.set('sr_reminders_v1', '[]');
  assert.deepEqual(await loadStoredReminders(), []);
  data.clear();
  assert.deepEqual(await loadStoredReminders(), []);
  assert.ok((await loadStoredRules()).every(rule => rule.hitCount === 0));
  const legacy = [{ id: 'seed-parcel-1', rawText: '我的快递', title: '快递', reason: '',
    timeLabel: '未来', status: 'pending' }];
  data.set('sr_reminders_v1', JSON.stringify(legacy));
  assert.deepEqual(await loadStoredReminders(), legacy);
});

test('native keychain errors propagate, web keys and OTPs stay out of persistent storage', async () => {
  Platform.OS = 'ios';
  secure.set('locked', true);
  await assert.rejects(saveProviderApiKeyStorage('qwen', 'mock', 'https://example.test'), /locked/);
  secure.clear();
  Platform.OS = 'web';
  data.clear();
  data.set('sr_apikey_qwen', 'legacy');
  assert.equal(await loadProviderApiKey('qwen', 'https://example.test'), '');
  await saveProviderApiKeyStorage('qwen', 'new', 'https://example.test');
  data.set('sr_last_clip_v1', '上个版本忽略的文字');
  assert.equal((await loadStoredTiming()).autoDetectClipboard, false);
  assert.equal(data.size, 0);
});

test('iOS registers both authenticated actions, reads cold taps once and respects disabled permission', async () => {
  Platform.OS = 'ios';
  const item = { id: 'rem-ios', status: 'pending', title: '提醒', rawText: '敏感的消息',
    remindAt: new Date(Date.now() + 3600000).toISOString() };
  configureNotificationsOnce();
  configureNotificationsOnce();
  calls.permission = 'denied';
  assert.equal(await scheduleReminderNotification(item, true), undefined);
  assert.equal(calls.requests.length, 0);
  await assert.rejects(getNotificationRepairs([item], true), /允许通知/);
  calls.permission = 'granted';
  const notificationId = await scheduleReminderNotification(item, true);
  assert.equal(notificationId, 'request-id');
  assert.equal(calls.categories.length, 1);
  const [category, actions] = calls.categories[0];
  assert.equal(actions.length, 2);
  assert.ok(actions.every(a => a.options.opensAppToForeground && a.options.isAuthenticationRequired));
  const request = calls.requests[0];
  assert.equal(request.content.categoryIdentifier, category);
  assert.equal(request.trigger.date.toISOString(), item.remindAt);
  assert.doesNotMatch(JSON.stringify(request.content), /敏感的消息/);
  assert.deepEqual(await getNotificationRepairs([{ ...item, notificationId }], true), []);

  const response = { notification: { request }, actionIdentifier: 'open' };
  calls.last = response;
  const received = [];
  const stop = listenForReminderResponses(r => received.push(r.actionIdentifier));
  calls.listener(response);
  assert.deepEqual(received, ['open']);
  assert.equal(calls.cleared, 1);
  calls.last = { ...response, actionIdentifier: actions[1].identifier };
  calls.listener(calls.last);
  assert.deepEqual(received, ['open', actions[1].identifier]);
  assert.equal(calls.cleared, 2);
  stop();
  assert.equal(calls.listener, null);
  Platform.OS = 'web';
  assert.equal(listenForReminderResponses(() => assert.fail()), undefined);
  assert.equal(await scheduleReminderNotification(item), undefined);
  assert.equal(calls.requests.length, 1);
});

test('saved credentials are bound to one provider and address, including after a failed configuration write', async t => {
  Platform.OS = 'ios';
  secure.clear();
  data.clear();
  const a = { providerId: 'custom', baseUrl: 'https://one.test/v1' };
  const b = { ...a, baseUrl: 'https://two.test/v1' };
  secure.set('sr_apikey_custom', 'legacy');
  assert.equal(await loadProviderApiKey('custom', a.baseUrl), 'legacy');
  await saveRecognitionSettings(a, 'first-key', a, 'legacy');
  assert.equal(await loadProviderApiKey('custom', a.baseUrl), 'first-key');
  assert.equal(await loadProviderApiKey('custom', b.baseUrl), '');
  assert.equal(await loadProviderApiKey('qwen', a.baseUrl), '');
  assert.doesNotMatch(JSON.stringify([...data.values()]), /first-key|legacy/);
  const mock = t.mock.method(storage, 'setItem', async () => { throw Error('full'); });
  await assert.rejects(saveRecognitionSettings(b, 'second-key', a, 'first-key'), /full/);
  mock.mock.restore();
  assert.equal(await loadProviderApiKey('custom', a.baseUrl), 'first-key');
  assert.equal(await loadProviderApiKey('custom', b.baseUrl), '');
  await saveRecognitionSettings(b, 'second-key', a, 'first-key');
  assert.equal(await loadProviderApiKey('custom', a.baseUrl), '');
  assert.equal(await loadProviderApiKey('custom', b.baseUrl), 'second-key');
  await saveRecognitionSettings(b, '', b, 'second-key');
  assert.equal(secure.size, 0);
});

test('copy feedback respects both denied results and clipboard exceptions', async () => {
  Platform.OS = 'web';
  for (const state of ['saved', 'denied', 'error']) {
    clipboard.status = state;
    assert.equal(await copyToClipboard('测试'), state === 'saved');
  }
});

test('web test notifications handle browsers with unsupported constructors and denied permission', async t => {
  Platform.OS = 'web';
  const browser = {};
  globalThis.window = browser;
  t.after(() => { delete globalThis.window; });
  assert.equal((await sendTestNotification()).ok, false);
  browser.Notification = class {
    static permission = 'granted';
    constructor() { throw Error('unsupported'); }
  };
  assert.equal((await sendTestNotification()).ok, false);
  browser.Notification = class {
    static permission = 'default';
    static requestPermission = async () => 'denied';
  };
  assert.equal((await sendTestNotification()).ok, false);
  browser.Notification.permission = 'granted';
  assert.equal((await sendTestNotification()).ok, true);
});

test('legacy monthly dates recover from February and unreadable history never overwrites stored data', async () => {
  const sample = { id: 'test', status: 'pending', title: '交表', rawText: '每月31号交表', timeLabel: '月底',
    reason: '', recurrence: 'monthly', remindAt: new Date(2027, 1, 28, 12).toISOString() };
  data.set('sr_reminders_v1', JSON.stringify([sample]));
  assert.equal((await loadStoredReminders())[0].monthlyDay, 31);
  assert.equal(data.get('sr_reminders_v1'), JSON.stringify([sample]));
  data.set('sr_reminders_v1', JSON.stringify([{ ...sample, recurrence: 'none', recurrenceLabel: '旧标签' }]));
  const [once] = await loadStoredReminders();
  assert.equal(once.recurrence, undefined);
  assert.equal(once.recurrenceLabel, undefined);
  for (const update of [{ occurrenceHistory: [null] }, { weeklyDays: [0] }, { repeatEvery: -1 }, { monthlyDay: 32 }]) {
    const raw = JSON.stringify([{ ...sample, ...update }]);
    data.set('sr_reminders_v1', raw);
    await assert.rejects(loadStoredReminders(), /格式/);
    assert.equal(data.get('sr_reminders_v1'), raw);
  }
  data.clear();
});
