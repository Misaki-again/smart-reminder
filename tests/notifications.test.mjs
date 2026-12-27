import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COMPLETE_ACTION, notificationContent, notificationIntent, notificationRepairs,
  REMINDER_CATEGORY, SNOOZE_ACTION,
} from '@/services/notificationPlan';
import { createReminderStore } from '@/services/reminderStore';

const open = 'DEFAULT';
const now = new Date('2026-12-25T00:00:00Z');
const item = {
  id: 'rem-1', title: '取快递', rawText: '取件码 5-2-3111', status: 'pending', keyCode: '5-2-3111',
  remindAt: '2026-12-25T09:00:00Z', notificationId: 'request-1', location: '幸福里',
};
const request = { identifier: item.notificationId, content: notificationContent(item, false) };

test('private notifications include only generic text, opaque reminder ID and scheduling metadata', () => {
  const privateContent = notificationContent(item, true);
  assert.equal(privateContent.categoryIdentifier, REMINDER_CATEGORY);
  assert.doesNotMatch(JSON.stringify(privateContent), /取快递|3111|幸福里/);
  assert.doesNotMatch(JSON.stringify(request.content.data), /3111|幸福里/);
  assert.match(request.content.body, /3111/);
});

test('tap opens details and the two buttons target the exact delivered occurrence', () => {
  for (const [value, action] of [[open, 'open'], [COMPLETE_ACTION, 'complete'], [SNOOZE_ACTION, 'snooze']]) {
    assert.deepEqual(notificationIntent(request, value, open, [item]), { action, id: item.id });
  }
  assert.equal(notificationIntent(request, 'unrecognized', open, [item]).action, 'ignore');
  assert.equal(notificationIntent({ identifier: 'test', content: {} }, open, open, [item]).action, 'ignore');
});

test('old banners cannot mutate a newer, deleted, completed or ignored reminder', () => {
  for (const reminders of [[], [{ ...item, status: 'ignored' }], [{ ...item, status: 'done' }],
    [{ ...item, notificationId: 'replaced' }], [{ ...item, remindAt: '2027-01-01T09:00:00Z' }]]) {
    assert.equal(notificationIntent(request, COMPLETE_ACTION, open, reminders).action, 'stale');
    assert.equal(notificationIntent(request, SNOOZE_ACTION, open, reminders).action, 'stale');
  }
  const legacy = { ...request, content: { data: { reminderId: item.id } } };
  assert.equal(notificationIntent(legacy, open, open, [item]).action, 'open');
  assert.equal(notificationIntent(legacy, COMPLETE_ACTION, open, [item]).action, 'stale');
});

test('manual repair reuses matching requests, upgrades privacy, and skips past, demo and exported items', () => {
  const skipped = [
    { ...item, status: 'done' }, { ...item, status: 'ignored' },
    { ...item, remindAt: 'bad timestamp' }, { ...item, remindAt: now.toISOString() },
    { ...item, id: 'seed-old' }, { ...item, syncedToSystem: true, notificationId: undefined },
  ];
  assert.deepEqual(notificationRepairs(skipped, [], true, now), []);
  assert.deepEqual(notificationRepairs([item], [request], false, now), []);
  const restored = notificationRepairs([{ ...item, notificationId: undefined }], [request], false, now);
  assert.equal(restored[0].keepNotification, true);
  assert.equal(restored[0].after.notificationId, request.identifier);
  assert.equal(notificationRepairs([item], [request], true, now)[0].requireNotification, true);
  assert.equal(notificationRepairs([item], [], false, now)[0].requireNotification, true);
});

test('repair failure rolls back new requests and preserves the entire previous schedule', async () => {
  const other = { ...item, id: 'rem-2', notificationId: 'request-2' };
  const cancelled = [];
  const store = createReminderStore({
    schedule: async (row, hide) => { assert.equal(hide, true); return row === other || row.id === other.id ? undefined : 'new'; },
    cancel: async id => cancelled.push(id),
    save: async () => { throw Error('should not save a partial repair'); },
    publish: () => {},
  });
  store.hydrate([item, other]);
  await assert.rejects(store.commit(notificationRepairs([item, other], [], true, now), true, true), /安排通知/);
  assert.deepEqual(cancelled, ['new']);
});
