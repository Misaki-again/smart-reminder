import assert from 'node:assert/strict';
import test from 'node:test';

import { buildAgenda } from '@/services/agenda';
import { addDays } from '@/services/localCalendar';

const now = new Date(2026, 11, 30, 23, 30);
const item = (id, due, extra = {}) => ({
  id, title: '安排 ' + id, priority: 'normal', category: 'task', rawText: '', status: 'pending',
  remindAt: due?.toISOString() ?? null, ...extra,
});
const data = [
  item('later', addDays(now, 7), { priority: 'high' }),
  item('end', new Date(2027, 0, 5, 23, 59)),
  item('midnight', new Date(2026, 11, 31, 0, 0), { senderTag: '老王', rawText: '取件码 123-9',
    keyCode: '123-9', category: 'parcel', location: '1号店', priority: 'urgent' }),
  item('past', new Date(2026, 11, 29, 12)),
  item('today', new Date(2026, 11, 30, 23, 45)),
  item('late', new Date(2026, 11, 30, 22)),
  item('none', null),
  item('ignored', null, { status: 'ignored' }),
  item('done', now, { status: 'done' }),
];
const query = partial => buildAgenda(data, { status: 'pending', category: 'all', search: '', scope: 'all', ...partial }, now);
const ids = result => result.sections.flatMap(s => s.data.map(item => item.id));

test('groups overdue separately and keeps tomorrow separate even when less than an hour away', () => {
  const result = query({});
  assert.deepEqual(result.counts, { pending: 7, done: 1, ignored: 1 });
  assert.deepEqual(result.scopes, { all: 7, week: 4, overdue: 2, important: 2 });
  assert.deepEqual(result.sections.map(group => group.title), ['已逾期', '今天', '明天', '2027年1月5日', '2027年1月6日', '未设时间']);
  assert.deepEqual(ids(result), ['past', 'late', 'today', 'midnight', 'end', 'later', 'none']);
  assert.equal(data[0].id, 'later');
});

test('week and day scopes are local and preserve other days’ dots', () => {
  assert.deepEqual(ids(query({ scope: 'week' })), ['late', 'today', 'midnight', 'end']);
  assert.deepEqual(ids(query({ scope: 'important' })), ['midnight', 'later']);
  assert.deepEqual(ids(query({ scope: 'overdue' })), ['past', 'late']);
  const one = query({ day: '2026-12-31' });
  assert.deepEqual(ids(one), ['midnight']);
  assert.deepEqual(one.days.map(d => d.count), [2, 1, 0, 0, 0, 0, 1]);
  assert.deepEqual(ids(query({ day: '2026-12-30' })), ['late', 'today']);
  assert.deepEqual(ids(query({ status: 'done' })), ['done']);
  assert.deepEqual(ids(query({ status: 'ignored' })), ['ignored']);
});

test('search combines source, sender, key code and location with category and priority', () => {
  const search = '  老王  123-9  1号店  ';
  assert.deepEqual(ids(query({ search, category: 'parcel', scope: 'important' })), ['midnight']);
  assert.deepEqual(ids(query({ search, category: 'finance' })), []);
  assert.equal(query({ search }).counts.pending, 1);
});
