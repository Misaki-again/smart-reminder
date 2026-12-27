import assert from 'node:assert/strict';
import test from 'node:test';

import { addDays, dayDistance, dayKey, fromLocalTime, monthGrid, toLocalTime } from '@/services/localCalendar';
import { analyzeWithLocalEngine } from '@/services/localNlpEngine';
import { DEFAULT_TIMING_PREFERENCES as timing } from '@/services/preferenceMemory';
import { editOccurrence, finishOccurrence, postpone, suggestReminder, validateDraft } from '@/services/reminderEdits';
import { buildManualReminder, buildReminder } from '@/services/reminderStore';

const friday = new Date(2026, 11, 25, 9);
const iso = value => new Date(value).toISOString();
const base = {
  title: '喝水', rawText: '喝水', category: 'task', priority: 'normal',
  recurrence: 'none', remindAt: iso('2027-01-15T08:00'),
};

for (const [text, expected] of [
  ['一小时后散步', '2026-12-25T10:00'],
  ['一个半小时后出门', '2026-12-25T10:30'],
  ['1小时半后出门', '2026-12-25T10:30'],
  ['半小时后喝水', '2026-12-25T09:30'],
  ['二十分钟后休息', '2026-12-25T09:20'],
  ['三天后下午两点半出门', '2026-12-28T14:30'],
  ['下星期三晚上八点一刻', '2026-12-30T20:15'],
  ['每晚十点十五分读书', '2026-12-25T22:15'],
  ['周五下午五点交周报', '2026-12-25T17:00'],
  ['2028年2月29日早上9点取报告', '2028-02-29T09:00'],
  ['1月1日00:01看日出', '2027-01-01T00:01'],
]) {
  test('local capture and quick entry agree about ' + text, () => {
    const suggestion = suggestReminder(text, friday, timing);
    assert.equal(suggestion.error, undefined);
    assert.equal(suggestion.timed, true);
    assert.equal(fromLocalTime(suggestion.time).toISOString(), iso(expected));
    const captured = analyzeWithLocalEngine({ text, now: friday }, [], timing);
    assert.equal(captured.keep, true);
    assert.equal(captured.remindAt, iso(expected));
  });
}

test('manual entry keeps short tasks and uses the exact chosen time instead of meeting lead time', () => {
  const manual = buildManualReminder({ ...base, remindAt: new Date(Date.now() + 3600000).toISOString() });
  assert.equal(manual.status, 'pending');
  assert.equal(manual.engine, 'manual');
  assert.equal(manual.title, '喝水');
  assert.equal(suggestReminder('喝水', friday, timing).timed, false);
  const text = '明天下午三点开会';
  const quick = suggestReminder(text, friday, timing);
  assert.equal(quick.category, 'schedule');
  assert.deepEqual(fromLocalTime(quick.time), new Date(2026, 11, 26, 15));
  assert.equal(analyzeWithLocalEngine({ text, now: friday }, [], timing).remindAt, iso('2026-12-26T14:45'));
  assert.match(validateDraft({ ...base, rawText: '登录验证码 123456' }, friday), /验证码/);
  assert.match(validateDraft({ ...base, remindAt: friday.toISOString() }, friday), /已过/);
  assert.match(validateDraft({ ...base, recurrence: 'weekdays', remindAt: iso('2026-12-26T09:00') }, friday), /周一/);
});

test('invalid dates and clocks require a correction before capture', () => {
  for (const text of ['2月30号去看牙', '明天25:00开会', '下午4点89分下课', '0分钟后出门']) {
    assert.ok(suggestReminder(text, friday, timing).error);
    const input = { text, now: friday };
    assert.throws(() => buildReminder(input, analyzeWithLocalEngine(input, [], timing)), /日期|时间/);
  }
  for (const [day, hour, minute] of [['2027-02-29', '09', '00'], ['2027-02-02', '24', '00'],
    ['2027-01-01', '', '30'], ['2027-01-01', '12', '60']]) {
    assert.equal(fromLocalTime({ day, hour, minute }), null);
  }
});

test('local calendar handles leap years, Monday columns, year boundaries and daylight saving', () => {
  const feb = monthGrid(new Date(2028, 1, 1));
  assert.equal(feb[0].getDay(), 1);
  assert.equal(feb.at(-1).getDay(), 0);
  assert.equal(feb.filter(d => d.getMonth() === 1).length, 29);
  assert.equal(dayKey(addDays(friday, 7)), '2027-01-01');
  const sat = new Date(2027, 2, 13, 10);
  const sun = addDays(sat, 1);
  assert.equal(dayDistance(sat, sun), 1);
  assert.deepEqual(fromLocalTime(toLocalTime(sun)), sun);
  assert.deepEqual(fromLocalTime(suggestReminder('一天后出发', sat, timing).time), sun);
  if (sat.getTimezoneOffset() !== sun.getTimezoneOffset()) {
    assert.equal(fromLocalTime({ day: '2027-03-14', hour: '02', minute: '30' }), null);
  }
});

test('postponing twice and editing a title preserves the original weekly cycle across restart', () => {
  const original = { ...base, status: 'pending', recurrence: 'weekly', syncedToSystem: true };
  const once = postpone(original, new Date('2027-01-15T08:15'), friday);
  assert.equal(once.syncedToSystem, undefined);
  const twice = postpone(once, new Date('2027-01-16T14:00'), friday);
  assert.equal(twice.recurrenceAnchor, original.remindAt);
  const renamed = editOccurrence(JSON.parse(JSON.stringify(twice)), {
    ...base, recurrence: 'weekly', remindAt: twice.remindAt, title: '带水杯',
  }, friday);
  const next = finishOccurrence(renamed, new Date('2027-01-16T14:05'));
  assert.equal(next.remindAt, iso('2027-01-22T08:00'));
  assert.equal(next.recurrenceAnchor, undefined);
  const moved = editOccurrence(twice, { ...base, recurrence: 'weekly', remindAt: iso('2027-01-17T10:00') }, friday);
  assert.equal(moved.recurrenceAnchor, undefined);
  assert.equal(finishOccurrence(moved, friday).remindAt, iso('2027-01-24T10:00'));
  assert.equal(postpone(original, new Date(original.remindAt), friday), null);
});

test('late completion skips missed cycles and keeps month-end anchors', () => {
  const january = { ...base, status: 'pending', recurrence: 'monthly', remindAt: iso('2027-01-31T12:00') };
  const postponed = postpone(january, new Date('2027-02-01T09:15'), friday);
  const feb = finishOccurrence(postponed, new Date('2027-02-01T09:16'));
  assert.equal(feb.remindAt, iso('2027-02-28T12:00'));
  assert.equal(finishOccurrence(feb, new Date('2027-04-02T18:00')).remindAt, iso('2027-04-30T12:00'));
  assert.equal(finishOccurrence(base, friday).status, 'done');
});
