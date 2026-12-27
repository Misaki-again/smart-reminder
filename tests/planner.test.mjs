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

test('pickup respects the closing clock even when another time appears first', () => {
  const pickup = (text, now) => new Date(analyzeWithLocalEngine({ text: '快递已到，' + text, now }, [], timing).remindAt);
  assert.deepEqual(pickup('晚上9点关门', friday), new Date(2026, 11, 25, 18, 30));
  assert.deepEqual(pickup('上午10点开门，晚八点半打烊', friday), new Date(2026, 11, 25, 18, 30));
  const late = new Date(2026, 11, 25, 20, 52);
  const urgent = pickup('21:00关门', late);
  assert.ok(urgent > late && urgent < new Date(2026, 11, 25, 21));
  const closed = new Date(2026, 11, 25, 21, 30);
  assert.ok(pickup('今天21:00关门', closed) < closed);
  assert.equal(dayKey(pickup('21:00关门', closed)), '2026-12-26');
});

test('an explicit weekday in this week never silently becomes next week', () => {
  const dateFor = (text, now) => fromLocalTime(suggestReminder(text, now, timing).time);
  const sunday = new Date(2026, 11, 27, 9);
  assert.deepEqual(dateFor('本周一上午十点交表', friday), new Date(2026, 11, 21, 10));
  assert.deepEqual(dateFor('这周五下午三点开会', sunday), new Date(2026, 11, 25, 15));
  assert.deepEqual(dateFor('本周日上午八点跑步', sunday), new Date(2026, 11, 27, 8));
  assert.deepEqual(dateFor('下周一上午十点交表', sunday), new Date(2026, 11, 28, 10));
  assert.deepEqual(dateFor('周一上午十点交表', friday), new Date(2026, 11, 28, 10));
  assert.deepEqual(dateFor('本周日中午十二点吃饭', friday), new Date(2026, 11, 27, 12));
  assert.ok(dateFor('2026年12月23日交表', friday) < friday);
  for (const text of ['每月0号房租', '每月32日交表']) assert.match(suggestReminder(text, friday, timing).error, /日期/);
});

test('editing the clock in a short month preserves the intended monthly day', () => {
  const february = { ...base, recurrence: 'monthly', monthlyDay: 31, status: 'pending',
    remindAt: iso('2027-02-28T12:00'), recurrenceLabel: '每月31日' };
  const edit = date => editOccurrence(february, { ...base, recurrence: 'monthly', remindAt: iso(date) }, friday);
  const later = edit('2027-02-28T17:00');
  assert.equal(later.monthlyDay, 31);
  assert.equal(finishOccurrence(later, new Date(later.remindAt)).remindAt, iso('2027-03-31T17:00'));
  assert.equal(edit('2027-02-27T17:00').monthlyDay, 27);
});

test('a weekend snooze on a weekday task can still be renamed without changing the series', () => {
  const original = { ...base, status: 'pending', recurrence: 'weekdays', remindAt: iso('2026-12-25T17:00') };
  const snoozed = postpone(original, new Date('2026-12-26T10:00'), friday);
  const renamed = { ...base, title: '周记', recurrence: 'weekdays', remindAt: snoozed.remindAt };
  assert.equal(validateDraft(renamed, friday, snoozed), undefined);
  assert.match(validateDraft({ ...renamed, remindAt: iso('2026-12-27T10:00') }, friday, snoozed), /周一/);
  const edited = editOccurrence(snoozed, renamed, friday);
  assert.equal(finishOccurrence(edited, new Date(edited.remindAt)).remindAt, iso('2026-12-28T17:00'));
});

test('a chosen agenda day accepts an inferred clock while explicit dates and offsets still win', () => {
  const start = new Date(2026, 11, 25, 18);
  const suggested = (text, day = '2026-12-27') => fromLocalTime(suggestReminder(text, start, timing, day).time);
  assert.deepEqual(suggested('买菜'), new Date(2026, 11, 27, 9));
  assert.deepEqual(suggested('下午三点买菜'), new Date(2026, 11, 27, 15));
  assert.deepEqual(suggested('明天下午三点买菜'), new Date(2026, 11, 26, 15));
  assert.deepEqual(suggested('15分钟后买菜'), new Date(2026, 11, 25, 18, 15));
  assert.deepEqual(suggested('买菜', '2026-12-24'), new Date(2026, 11, 25, 19));
  assert.deepEqual(suggested('买菜', 'invalid'), new Date(2026, 11, 25, 19));
});
