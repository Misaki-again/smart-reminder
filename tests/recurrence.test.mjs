import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_AI_CONFIG, switchProvider } from '@/constants/providers';
import { buildAgenda } from '@/services/agenda';
import { analyzeSmartMessage } from '@/services/aiAnalyzer';
import { makeBackup, parseBackup } from '@/services/backup';
import { addDays, dayKey, fromLocalTime } from '@/services/localCalendar';
import { analyzeWithLocalEngine, detectRecurrence } from '@/services/localNlpEngine';
import { DEFAULT_TIMING_PREFERENCES as timing } from '@/services/preferenceMemory';
import {
  followingOccurrence, HISTORY_LIMIT, isoDay, nextEvent, recurrenceLabel, upcomingDates,
} from '@/services/recurrence';
import {
  advanceOccurrence, editOccurrence, finishOccurrence, postpone, restoreOccurrence, suggestReminder, validateDraft,
} from '@/services/reminderEdits';
import { buildManualReminder, buildReminder, createReminderStore } from '@/services/reminderStore';

const friday = new Date(2026, 11, 25, 9);
const iso = text => new Date(text).toISOString();
const analyze = (text, now = friday) => analyzeWithLocalEngine({ text, now }, [], timing);
const item = (text, now = friday) => ({
  ...analyze(text, now), id: 'sample', status: 'pending', rawText: text,
  sourceApp: '本机', createdAt: now.toISOString(),
});
const series = item('每周一、三、五晚上七点跑步');
const agenda = (items, extra, now = friday) => buildAgenda(items, {
  status: 'pending', scope: 'all', search: '', category: 'all', ...extra,
}, now);
const entries = result => result.sections.flatMap(s => s.data);

for (const [text, days, first, next] of [
  ['每周一、三、五晚上七点跑步', [1, 3, 5], '2026-12-25T19:00', '2026-12-28T19:00'],
  ['每周一三五六点跑步', [1, 3, 5], '2026-12-28T06:00', '2026-12-30T06:00'],
  ['每周五，周三和周一上午十点零五分', [1, 3, 5], '2026-12-25T10:05', '2026-12-28T10:05'],
  ['每周末早上八点远足', [6, 7], '2026-12-26T08:00', '2026-12-27T08:00'],
  ['每星期六和星期日下午3点读书', [6, 7], '2026-12-26T15:00', '2026-12-27T15:00'],
  ['每周二到周四晚上8点', [2, 3, 4], '2026-12-29T20:00', '2026-12-30T20:00'],
  ['每周六至周一 14:45', [1, 6, 7], '2026-12-26T14:45', '2026-12-27T14:45'],
  ['每周五、五下午三点', [5], '2026-12-25T15:00', '2027-01-01T15:00'],
  ['每两周周一、三、五晚上七点', [1, 3, 5], '2026-12-25T19:00', '2027-01-04T19:00'],
  ['每周五三点买菜', [5], '2027-01-01T03:00', '2027-01-08T03:00'],
]) {
  test('weekday selection preserves the clock in ' + text, () => {
    const suggestion = suggestReminder(text, friday, timing);
    const captured = analyze(text);
    assert.equal(suggestion.error, undefined);
    assert.equal(suggestion.recurrence, 'weekly');
    assert.deepEqual(suggestion.weeklyDays, days);
    assert.deepEqual(captured.weeklyDays, days);
    assert.equal(captured.remindAt, iso(first));
    assert.equal(fromLocalTime(suggestion.time).toISOString(), iso(first));
    assert.equal(followingOccurrence(captured, friday).remindAt, iso(next));
  });
}

test('skip one date, complete one and preview the rest without mutating the source', () => {
  const saved = JSON.stringify(series);
  assert.deepEqual(upcomingDates(series, friday, 3).map(dayKey), ['2026-12-28', '2026-12-30', '2027-01-01']);
  const skipped = advanceOccurrence(series, 'skipped', friday);
  assert.equal(skipped.remindAt, iso('2026-12-28T19:00'));
  assert.deepEqual(skipped.occurrenceHistory, [{ at: friday.toISOString(), due: series.remindAt, action: 'skipped' }]);
  assert.equal(skipped.completedAt, undefined);
  const done = finishOccurrence(skipped, new Date('2026-12-29T09:15'));
  assert.equal(done.remindAt, iso('2026-12-30T19:00'));
  assert.deepEqual(done.occurrenceHistory.map(r => r.action), ['done', 'skipped']);
  assert.equal(done.status, 'pending');
  assert.equal(JSON.stringify(series), saved);
  assert.equal(advanceOccurrence(item('买菜'), 'skipped', friday), null);
  assert.equal(advanceOccurrence({ ...series, status: 'done' }, 'skipped', friday), null);
});

test('a cross-day snooze never advances backwards, even on early completion', () => {
  const daily = item('每天上午十点喝水');
  const delayed = postpone(daily, new Date('2026-12-26T18:00'), friday);
  assert.equal(finishOccurrence(delayed, friday).remindAt, iso('2026-12-27T10:00'));
  const late = postpone(series, new Date('2027-01-04T19:00'), friday);
  const restart = JSON.parse(JSON.stringify(late));
  assert.equal(followingOccurrence(restart, friday).remindAt, iso('2027-01-06T19:00'));
  assert.equal(advanceOccurrence(restart, 'skipped', friday).remindAt, iso('2027-01-06T19:00'));
});

test('calendar intervals jump across missed cycles, including Monday-based alternating weeks', () => {
  for (const [text, step] of [['隔天晚上七点浇花', 2], ['每隔三天晚上7点跑步', 3], ['每10天晚上七点擦窗', 10]]) {
    const result = analyze(text);
    assert.equal(result.recurrence, 'daily');
    assert.equal(result.repeatEvery, step);
    assert.deepEqual(upcomingDates(result, friday, 3), [1, 2, 3].map(n => addDays(new Date(2026, 11, 25, 19), n * step)));
  }
  const alternating = analyze('每两周一、三、五晚上七点运动');
  assert.deepEqual(upcomingDates(alternating, friday, 4).map(dayKey),
    ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-18']);
  assert.deepEqual(upcomingDates(alternating, new Date('2027-01-06T19:01'), 2).map(dayKey),
    ['2027-01-08', '2027-01-18']);
  assert.equal(dayKey(nextEvent(new Date(1900, 0, 1, 9), { recurrence: 'daily' }, friday)), '2026-12-26');
});

test('annual dates use the last day of February in common years and recover the original date', () => {
  const birthday = item('每年2月29日早上九点庆生');
  assert.equal(birthday.remindAt, iso('2027-02-28T09:00'));
  assert.deepEqual(upcomingDates(birthday, friday, 5).map(dayKey),
    ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  assert.equal(analyze('每年五月二十日上午九点买花').remindAt, iso('2027-05-20T09:00'));
  assert.equal(analyze('每个月最后一天晚上八点记账').remindAt, iso('2026-12-31T20:00'));
  assert.equal(analyze('每个月三十一号下午五点交费').monthlyDay, 31);
  for (const text of ['每年2月30日出门', '每年13月1日出门', '每月三十二号交费', '每0天运动', '每366周跑步']) {
    assert.ok(suggestReminder(text, friday, timing).error, text);
  }
});

test('lead times crossing midnight stay tied to the event and a shortened first lead is temporary', () => {
  const midnight = item('每周一、三凌晨零点十分开会');
  assert.equal(midnight.recurrenceLead, 15);
  assert.equal(midnight.remindAt, iso('2026-12-27T23:55'));
  assert.deepEqual(upcomingDates(midnight, friday, 3), ['2026-12-29T23:55', '2027-01-03T23:55', '2027-01-05T23:55'].map(s => new Date(s)));
  const near = new Date(2026, 11, 25, 14, 55);
  const clipped = item('每周五下午三点开会', near);
  assert.equal(clipped.remindAt, iso('2026-12-25T14:58'));
  assert.equal(finishOccurrence(clipped, near).remindAt, iso('2027-01-01T14:45'));
  const after = finishOccurrence(item('每月1日凌晨零点十分开会'), friday);
  assert.equal(after.remindAt, iso('2027-01-31T23:55'));
});

test('repeat clocks recover after a spring DST gap and retain wall time after the autumn transition', () => {
  const beforeGap = new Date(2027, 2, 13, 2, 30);
  const source = { ...series, recurrence: 'daily', weeklyDays: undefined, remindAt: beforeGap.toISOString() };
  const after = finishOccurrence(source, beforeGap);
  const restored = parseBackup(JSON.stringify(makeBackup([after], [], timing))).reminders[0];
  assert.deepEqual(new Date(after.remindAt), new Date(2027, 2, 14, 2, 30));
  assert.equal(finishOccurrence(restored, new Date(restored.remindAt)).remindAt, iso('2027-03-15T02:30'));
  assert.equal(followingOccurrence({ ...source, remindAt: iso('2027-11-06T07:35') }, friday).remindAt,
    iso('2027-11-07T07:35'));
});

test('editing and validation preserve the original schedule only for unchanged plans', () => {
  const weekend = postpone(series, new Date(2026, 11, 26, 19), friday);
  const draft = {
    title: '做拉伸', rawText: '运动', priority: 'normal', category: 'task',
    remindAt: weekend.remindAt, recurrence: 'weekly', weeklyDays: [1, 3, 5],
  };
  assert.equal(validateDraft(draft, friday, weekend), undefined);
  assert.equal(editOccurrence(weekend, draft, friday).recurrenceAnchor, series.remindAt);
  for (const days of [[], [2, 4], [7, 6], [5, 5], [0, 6], [1, 8]]) {
    assert.match(validateDraft({ ...draft, weeklyDays: days }, friday, weekend), /星期/);
  }
  assert.match(validateDraft({ ...draft, repeatEvery: 0 }, friday), /间隔/);
  const changed = editOccurrence(weekend, { ...draft, weeklyDays: [6, 7], repeatEvery: 2 }, friday);
  assert.equal(changed.recurrenceAnchor, undefined);
  assert.equal(changed.recurrenceLabel, '每2周的周六、日');
  const once = editOccurrence(changed, { ...draft, recurrence: 'none' }, friday);
  for (const field of ['recurrence', 'weeklyDays', 'repeatEvery', 'recurrenceLabel', 'recurrenceLead', 'monthlyDay']) {
    assert.equal(once[field], undefined);
  }
  assert.equal(recurrenceLabel({ recurrence: 'weekly' }, friday), '每周五');
});

test('bounded history stores no message copy, counts only completions and cannot create extra active tasks', () => {
  let task = series;
  for (let i = 0; i < HISTORY_LIMIT + 4; i++) {
    task = advanceOccurrence(task, i % 2 ? 'skipped' : 'done', new Date(task.remindAt));
  }
  assert.equal(task.occurrenceHistory.length, HISTORY_LIMIT);
  assert.doesNotMatch(JSON.stringify(task.occurrenceHistory), /跑步|rawText|keyCode|title/);
  assert.equal(entries(agenda([task])).length, 1);
  const done = agenda([task], { status: 'done' });
  assert.equal(done.counts.done, HISTORY_LIMIT / 2);
  assert.equal(done.counts.pending, 1);
  assert.ok(entries(done).every(r => r.kind === 'completed' && r.series === task));
  assert.equal(entries(done)[0].completedAt, task.occurrenceHistory[1].at);
  assert.equal(entries(agenda([task], { status: 'done', search: '超市' })).length, 0);
  assert.equal(entries(agenda([], { status: 'done' })).length, 0);
});

test('seven-day forecasts are read-only, searchable and never double count the pending series', () => {
  const all = agenda([series]);
  assert.equal(all.counts.pending, 1);
  assert.deepEqual(entries(all), [series]);
  assert.deepEqual(all.days.map(d => d.count), [1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(all.days.map(d => d.forecast), [0, 0, 0, 1, 0, 1, 0]);
  const week = agenda([series], { scope: 'week', search: '跑步' });
  assert.equal(entries(week).length, 3);
  assert.equal(entries(week)[0], series);
  const future = entries(agenda([series], { day: '2026-12-30' }));
  assert.equal(future.length, 1);
  assert.equal(future[0].kind, 'forecast');
  assert.equal(future[0].series, series);
  assert.equal(future[0].due, iso('2026-12-30T19:00'));
  assert.equal(entries(agenda([series], { scope: 'week', category: 'finance' })).length, 0);
  assert.equal(entries(agenda([series], { scope: 'week', search: '买花' })).length, 0);
  const manual = { ...series, title: '跑步', rawText: '和朋友一起' };
  assert.deepEqual(entries(agenda([manual], { search: '重复 周三 跑步' })), [manual]);
  assert.equal(entries(agenda([manual], { search: '周四' })).length, 0);
  const missed = new Date('2027-01-06T20:00');
  assert.deepEqual(entries(agenda([series], { scope: 'week' }, missed)).map(row => dayKey(new Date(row.due))),
    ['2027-01-08', '2027-01-11']);
});

test('advanced backup is round-trippable, rejects broken dates and weekdays and ignores arbitrary history fields', () => {
  const skipped = advanceOccurrence({ ...series, repeatEvery: 2 }, 'skipped', friday);
  const moved = postpone(skipped, new Date(2027, 0, 5, 20), friday);
  const backup = makeBackup([moved], [], timing);
  assert.equal(backup.version, 3);
  assert.equal(makeBackup([item('20分钟后洗衣服')], [], timing).version, 2);
  const history = backup.reminders[0].occurrenceHistory[0];
  history.apiKey = 'sensitive';
  const roundTrip = parseBackup(JSON.stringify(backup)).reminders[0];
  assert.doesNotMatch(JSON.stringify(roundTrip), /sensitive/);
  assert.deepEqual(roundTrip.occurrenceHistory, moved.occurrenceHistory);
  assert.deepEqual(upcomingDates(roundTrip, friday, 6), upcomingDates(moved, friday, 6));
  for (const patch of [
    { weeklyDays: [] }, { weeklyDays: [1, 8] }, { weeklyDays: '1,2' }, { weeklyDays: [1, 1] },
    { repeatEvery: -1 }, { repeatEvery: 2.5 }, { repeatEvery: '2' }, { recurrenceLead: 1441 },
    { recurrenceClock: '24:00' }, { occurrenceHistory: Array(HISTORY_LIMIT + 1).fill(history) },
    { occurrenceHistory: [{ ...history, due: 'bad date' }] }, { occurrenceHistory: [{ ...history, action: 'wrong' }] },
  ]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...backup, reminders: [{ ...moved, ...patch }] })), /备份/);
  }
});

test('manual, local and provider-assisted creation retain the same weekday pattern', async t => {
  const now = new Date(2099, 2, 15, 7);
  const text = '每周一、三、五晚上七点跑步';
  const input = { text, now };
  const suggested = suggestReminder(text, now, timing);
  const manual = buildManualReminder({ title: '跑步', rawText: '和朋友一起', priority: 'normal',
    category: 'task', recurrence: 'weekly', weeklyDays: suggested.weeklyDays,
    remindAt: fromLocalTime(suggested.time).toISOString() });
  const local = buildReminder(input, analyze(input.text, now));
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: {
    content: JSON.stringify({ keep: true, recurrence: 'daily', title: '跑步', remindAt: '2080-11-01T10:00:00Z' }),
  } }] }));
  const model = await analyzeSmartMessage(input, switchProvider(DEFAULT_AI_CONFIG, 'deepseek'), 'fake', [], timing);
  assert.equal(model.engine, 'llm');
  const cloud = buildReminder(input, model);
  for (const result of [manual, local, cloud]) {
    assert.equal(result.recurrence, 'weekly');
    assert.equal(result.remindAt, local.remindAt);
    assert.deepEqual(result.weeklyDays, [1, 3, 5]);
    assert.equal(result.recurrenceLabel, '每周一、三、五');
    assert.equal(finishOccurrence(result, now).remindAt, finishOccurrence(local, now).remindAt);
  }
  assert.equal(detectRecurrence('每周末去公园').recurrenceLabel, '每周末');
});

test('undo of skip rolls back the full record and maintains exactly one pending notification', async () => {
  const before = { ...series, notificationId: 'old' };
  const queue = new Map([['old', before.remindAt]]);
  let writes = 0;
  const store = createReminderStore({
    save: async () => {}, publish: () => {},
    schedule: async r => { const id = 'alert-' + (++writes); queue.set(id, r.remindAt); return id; },
    cancel: async id => { queue.delete(id); },
  });
  store.hydrate([before]);
  const after = advanceOccurrence(before, 'skipped', friday);
  const { undo } = await store.commit([{ before, after }], true);
  assert.deepEqual([...queue.values()], [after.remindAt]);
  assert.equal(store.snapshot()[0].occurrenceHistory.length, 1);
  await assert.rejects(store.commit([{ before, after }], true), /变化/);
  await store.commit(undo, true);
  assert.equal(store.snapshot()[0].occurrenceHistory, undefined);
  assert.deepEqual([...queue.values()], [before.remindAt]);
  assert.equal(store.snapshot()[0].notificationId, 'alert-2');
});

test('weekly jumps match day-by-day enumeration for each weekday combination, cutoff and interval', () => {
  const origin = new Date(2026, 11, 25, 19);
  for (let mask = 1; mask < 128; mask++) {
    const days = [1, 2, 3, 4, 5, 6, 7].filter(d => mask & (1 << (d - 1)));
    for (const step of [1, 2, 4]) {
      const rule = { recurrence: 'weekly', weeklyDays: days, repeatEvery: step };
      for (const elapsed of [0, 3, 7, 25, 84, 337]) {
        const after = addDays(origin, elapsed);
        let expected;
        for (let i = elapsed + 1; i <= elapsed + step * 7 + 7; i++) {
          const check = addDays(origin, i);
          if (Math.floor((isoDay(origin) - 1 + i) / 7) % step === 0 && days.includes(isoDay(check))) {
            expected = check;
            break;
          }
        }
        assert.ok(expected);
        assert.deepEqual(nextEvent(origin, rule, after), expected);
      }
    }
  }
});


test('restoring a filtered series respects a snooze and advances missed periods without a history entry', () => {
  const delayed = postpone(series, new Date('2026-12-26T11:00'), friday);
  const ignored = { ...delayed, rawText: '每周六吃饭', title: '跑步和拉伸', status: 'ignored' };
  const kept = restoreOccurrence(ignored, timing, friday);
  assert.equal(kept.recurrenceAnchor, series.remindAt);
  assert.equal(kept.remindAt, delayed.remindAt);
  assert.equal(kept.title, ignored.title);
  const late = restoreOccurrence(ignored, timing, new Date('2026-12-30T22:00'));
  assert.equal(late.recurrenceAnchor, undefined);
  assert.equal(late.remindAt, iso('2027-01-01T19:00'));
  assert.equal(late.occurrenceHistory, undefined);
});

test('creating on a specific day starts a series on the next matching date and honors a written start', () => {
  const on = text => fromLocalTime(suggestReminder(text, friday, timing, '2026-12-29').time).toISOString();
  assert.equal(on('每周一、三、五晚上七点跑步'), iso('2026-12-30T19:00'));
  assert.equal(on('隔天上午八点浇花'), iso('2026-12-29T08:00'));
  assert.equal(on('明天开始每天上午八点跑步'), iso('2026-12-26T08:00'));
  assert.equal(on('每年6月1日上午十点'), iso('2027-06-01T10:00'));
});

test('a stated start week takes priority over an earlier match and the selected agenda date', () => {
  const samples = [
    ['下周开始每周六、日八点跑步', '2027-01-02T08:00'],
    ['下周一开始每周一、周六早上八点跑步', '2026-12-28T08:00'],
    ['明天开始每周一到周五晚上八点运动', '2026-12-28T20:00'],
    ['下周开始每周工作日早上八点打卡', '2026-12-28T08:00'],
    ['下个星期三开始每天上午十点打卡', '2026-12-30T10:00'],
    ['每周五和周日晚上八点从下周开始', '2027-01-01T20:00'],
  ];
  for (const [text, first] of samples) {
    assert.equal(analyze(text).remindAt, iso(first), text);
    assert.equal(fromLocalTime(suggestReminder(text, friday, timing, '2026-12-26').time).toISOString(), iso(first), text);
  }
});

test('mixed ranges, alternate weekends and the first day of each month keep the complete pattern', () => {
  const extended = analyze('每周一到周五、周日早上七点');
  assert.deepEqual(extended.weeklyDays, [1, 2, 3, 4, 5, 7]);
  assert.equal(extended.remindAt, iso('2026-12-27T07:00'));
  const weekends = analyze('每两周的周末上午十点');
  assert.equal(weekends.remindAt, iso('2026-12-26T10:00'));
  assert.deepEqual(upcomingDates(weekends, friday, 3).map(dayKey), ['2026-12-27', '2027-01-09', '2027-01-10']);
  assert.equal(analyze('每个月的第一天上午十点').remindAt, iso('2027-01-01T10:00'));
});

test('a first occurrence in a DST gap recovers the requested clock on every creation path', () => {
  const text = '每天凌晨两点半';
  const start = new Date(2027, 2, 14, 0, 30);
  const first = new Date(2027, 2, 14, 2, 30);
  const next = new Date(2027, 2, 15, 2, 30);
  assert.equal(analyze('每周一凌晨两点半', start).remindAt, next.toISOString());
  assert.equal(analyze(text, new Date(2027, 2, 14, 7)).remindAt, next.toISOString());
  const captured = item(text, start);
  const expectedClock = first.getHours() === 2 ? undefined : '02:30';
  assert.equal(captured.recurrenceClock, expectedClock);
  const restored = parseBackup(JSON.stringify(makeBackup([captured], [], timing))).reminders[0];
  assert.equal(finishOccurrence(restored, start).remindAt, next.toISOString());
  for (const suggestion of [suggestReminder(text, start, timing),
    suggestReminder(text, new Date(2027, 2, 12, 7), timing, '2027-03-14')]) {
    assert.equal(suggestion.recurrenceClock, expectedClock);
    const remindAt = fromLocalTime(suggestion.time).toISOString();
    assert.equal(remindAt, first.toISOString());
    assert.equal(followingOccurrence({ ...suggestion, remindAt }, start).remindAt, next.toISOString());
  }
  assert.deepEqual(fromLocalTime(suggestReminder(text, start, timing, '2027-03-15').time), next);
});

test('invalid intervals can be corrected without discarding the clock or accepting an invalid month day', () => {
  const input = suggestReminder('每366天晚上八点跑步', friday, timing);
  assert.match(input.error, /间隔/);
  assert.equal(input.repeatEvery, 366);
  assert.equal(fromLocalTime(input.time).toISOString(), iso('2026-12-25T20:00'));
  const draft = { ...series, recurrence: 'monthly', weeklyDays: undefined, monthlyDay: 0 };
  assert.match(validateDraft(draft, friday), /日期/);
  assert.equal(dayKey(nextEvent(friday, draft, friday)), '2027-01-25');
});
