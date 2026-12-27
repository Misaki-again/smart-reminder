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
  'expo-clipboard': '',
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
    export async function setItemAsync() { throw Error('locked'); }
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
const { calendars } = await import('expo-calendar');
const { data, default: storage } = await import('@react-native-async-storage/async-storage');
const { calls } = await import('expo-notifications');
const { syncToSystemReminderOrCalendar, scheduleReminderNotification, getNotificationRepairs,
  listenForReminderResponses, configureNotificationsOnce } = await import('@/services/nativeBridge');
const { loadStoredReminders, loadStoredRules, saveProviderApiKeyStorage,
  loadProviderApiKey, saveLastHandledClipboard } = await import('@/services/storage');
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
  await assert.rejects(saveProviderApiKeyStorage('qwen', 'mock'), /locked/);
  Platform.OS = 'web';
  data.clear();
  data.set('sr_apikey_qwen', 'legacy');
  assert.equal(await loadProviderApiKey('qwen'), '');
  await saveProviderApiKeyStorage('qwen', 'new');
  await saveLastHandledClipboard('您的验证码为 123456');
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
