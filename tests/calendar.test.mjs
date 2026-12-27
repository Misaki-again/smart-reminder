import assert from 'node:assert/strict';
import test from 'node:test';

import { calendarFile, calendarNotes } from '@/services/calendarExport';

const item = {
  id: 'rem-1', title: '开会,讨论;回顾\\纪要', rawText: '第一行\r\n第二行\n第三行\r第四行',
  location: '会议室 A, B; C', keyCode: 'A12',
};
const start = new Date('2027-01-01T00:05:00+08:00');
const now = new Date('2026-12-29T16:00:00Z');

test('iCalendar uses the chosen minute, UTC times and escaped text for every field', () => {
  const file = calendarFile(item, start, now);
  const lines = file.replace(/\r\n /g, '').split('\r\n');
  for (const line of [
    'DTSTAMP:20261229T160000Z', 'DTSTART:20261231T160500Z', 'DTEND:20261231T163500Z',
    'TRIGGER:PT0S', 'SUMMARY:开会\\,讨论\\;回顾\\\\纪要', 'LOCATION:会议室 A\\, B\\; C',
    'DESCRIPTION:关键码 A12\\n第一行\\n第二行\\n第三行\\n第四行',
  ]) assert.ok(lines.includes(line), line);
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  assert.equal(calendarNotes({ ...item, rawText: '会议 A12' }), '会议 A12');
});

test('a multiline title or location stays text and UTF-8 folds survive reassembly', () => {
  const title = '📆整理报告'.repeat(35) + '\n下一行';
  const file = calendarFile({ ...item, title, location: 'A\r\nB', recurrence: 'weekly' }, start, now);
  const lines = file.split('\r\n');
  assert.ok(lines.every(line => Buffer.byteLength(line) <= 75));
  assert.ok(lines.some(line => line.startsWith(' ')));
  const unfolded = file.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('SUMMARY:' + title.replace('\n', '\\n') + '\r\n'));
  assert.ok(unfolded.includes('LOCATION:A\\nB\r\n'));
  assert.ok(unfolded.includes('UID:rem-1-20261231T160500Z@smartremind.app'));
});
