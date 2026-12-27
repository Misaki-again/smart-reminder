import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { makeBackup, parseBackup, planImport } from '@/services/backup';
import { DEFAULT_TIMING_PREFERENCES as timing, INITIAL_PREFERENCE_RULES as rules } from '@/services/preferenceMemory';

const item = {
  id: 'rem-123', title: '读书', rawText: '每月底读书', sourceApp: '手动新建', status: 'pending',
  category: 'task', priority: 'high', engine: 'manual', reason: '手动', confidence: 1,
  recurrence: 'monthly', monthlyDay: 31, recurrenceLabel: '每月重复',
  remindAt: '2028-03-01T12:00:00.000Z', recurrenceAnchor: '2028-02-29T12:00:00.000Z',
  timeLabel: '3月1日 12:00', createdAt: '2028-01-31T12:00:00.000Z', notificationId: 'old-device',
  syncedToSystem: true, imageUri: 'data:image/jpeg;base64,private-image',
};
const backup = makeBackup([item], rules, { ...timing, apiKey: 'private-key' });

test('backup round trip preserves scheduling data and excludes device-specific settings, images and credentials', () => {
  const json = JSON.stringify(backup);
  assert.doesNotMatch(json, /old-device|private-image|private-key|syncedToSystem|autoDetectClipboard|autoSchedulePush|hideNotificationDetails/);
  const result = parseBackup('\uFEFF' + json);
  assert.equal(result.reminders[0].recurrenceAnchor, item.recurrenceAnchor);
  assert.equal(result.reminders[0].monthlyDay, 31);
  assert.equal(result.timingPreferences.parcelDefaultMinute, timing.parcelDefaultMinute);
  assert.deepEqual(result.preferenceRules.map(r => r.label), rules.map(r => r.label));
});

test('legacy unversioned backups are sanitized before preview and import', () => {
  const legacy = { ...backup, version: undefined, reminders: [
    { ...item, apiKey: 'sensitive', custom: 'sensitive' },
    { ...item, id: 'otp', rawText: '验证码 123456', keyCode: '123456', location: '123456' },
  ], timingPreferences: { ...timing, apiKey: 'sensitive' } };
  const result = parseBackup(JSON.stringify(legacy));
  assert.equal(result.reminders[1].status, 'ignored');
  assert.equal(result.reminders[1].remindAt, null);
  assert.doesNotMatch(JSON.stringify(result), /123456|sensitive|old-device|private-image/);
  assert.equal(item.notificationId, 'old-device');
});

test('invalid files are rejected as a whole including malformed rows mixed into valid collections', () => {
  for (const change of [
    { app: 'other' }, { version: 300 }, { reminders: 'bad' }, { preferenceRules: [null] },
    { reminders: [item, { ...item, remindAt: null }] }, { reminders: [item, { ...item, remindAt: 'invalid' }] },
    { reminders: [{ ...item, remindAt: '2027-02-29T12:00:00Z' }] },
    { reminders: [{ ...item, id: 'foo/path' }] }, { reminders: [{ ...item, monthlyDay: 32 }] },
    { reminders: [{ ...item, status: 'bad' }] }, { timingPreferences: { ...timing, quietStartHour: 25 } },
  ]) assert.throws(() => parseBackup(JSON.stringify({ ...backup, ...change })), /备份|记录/);
  assert.throws(() => parseBackup('{bad'), /JSON/);
});

test('additive import is idempotent, skips collisions and preserves local edits and disabled rules', () => {
  const current = [{ ...item, title: '本地版本' }];
  const localRule = { ...rules[0], id: 'rule-local', enabled: false };
  const old = { ...item, id: 'late', remindAt: '2020-01-01T01:00:00.000Z' };
  const future = { ...item, id: 'future' };
  const data = makeBackup([old, item, future, old], [...rules, ...rules], timing);
  const first = planImport(data, current, [localRule], new Date('2027-01-01'));
  assert.deepEqual(first.reminders.map(row => row.id), ['late', 'future']);
  assert.equal(first.overdue, 1);
  assert.equal(first.future, 1);
  assert.equal(first.skippedReminders, 2);
  assert.equal(first.preferenceRules.length, rules.length - 1);
  assert.equal(localRule.enabled, false);
  assert.equal(current[0].title, '本地版本');
  const repeated = planImport(data, [...current, ...first.reminders], [localRule, ...first.preferenceRules]);
  assert.equal(repeated.reminders.length, 0);
  assert.equal(repeated.preferenceRules.length, 0);
});

const stubs = {
  'react-native': 'export const Platform = {OS:"ios"};',
  'expo-document-picker': `
    export const picker = { canceled: false, assets: [{ uri: 'cache/DocumentPicker/backup' }] };
    export const getDocumentAsync = async () => picker;
  `,
  'expo-file-system': `
    export const files = new Map();
    export const Paths = { cache: { uri: 'cache' } };
    export class File {
      constructor(path, name) { this.uri = name ? path.uri + '/' + name : path; }
      get exists() { return files.has(this.uri); }
      create() { files.set(this.uri, ''); }
      async write(text) { files.set(this.uri, text); }
      async text() { return files.get(this.uri); }
      delete() { files.delete(this.uri); }
    }
  `,
  'expo-sharing': `
    export const sharing = { available: true };
    export const isAvailableAsync = async () => sharing.available;
    export const shareAsync = async (uri, options) => { sharing.uri = uri; sharing.options = options; };
  `,
};
const mocks = registerHooks({
  resolve(name, context, next) {
    if (!(name in stubs)) return next(name, context);
    return { url: 'data:text/javascript,' + encodeURIComponent(stubs[name]), shortCircuit: true };
  },
});
const { files } = await import('expo-file-system');
const { picker } = await import('expo-document-picker');
const { sharing } = await import('expo-sharing');
const { chooseBackupFile, exportBackupFile } = await import('@/services/backupFiles');
mocks.deregister();

test('iOS uses the file share sheet, cleans temporary copies, and never deletes the original', async () => {
  await exportBackupFile(backup);
  assert.match(sharing.uri, /\.json$/);
  assert.equal(sharing.options.mimeType, undefined);
  assert.equal(files.size, 0);
  files.set(picker.assets[0].uri, JSON.stringify(backup));
  assert.equal((await chooseBackupFile()).reminders.length, 1);
  assert.equal(files.size, 0);
  picker.assets[0].uri = 'documents/original.json';
  files.set(picker.assets[0].uri, 'broken');
  await assert.rejects(chooseBackupFile(), /JSON/);
  assert.equal(files.size, 1);
  picker.canceled = true;
  assert.equal(await chooseBackupFile(), null);
  sharing.available = false;
  await assert.rejects(exportBackupFile(backup), /分享/);
});
