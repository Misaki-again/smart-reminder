import type { ReminderItem } from '@/types/models';

export function calendarNotes(item: ReminderItem) {
  const code = item.keyCode;
  return code && !item.rawText.includes(code) ? '关键码 ' + code + '\n' + item.rawText : item.rawText;
}

// RFC 5545 TEXT properties must stay on one logical line.
function text(value: string) {
  return value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
}

// Fold at 75 UTF-8 octets, including the continuation space, without splitting a code point.
function fold(line: string) {
  let result = '';
  let bytes = 0;
  for (const char of line) {
    const code = char.codePointAt(0)!;
    const length = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    if (bytes + length > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += length;
  }
  return result;
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/** Export only the selected occurrence. Its stored time already includes any user-selected lead. */
export function calendarFile(item: ReminderItem, start: Date, now = new Date()) {
  const end = new Date(start.getTime() + 30 * 60000);
  const occurrence = item.recurrence ? '-' + stamp(new Date(item.recurrenceAnchor || start)) : '';
  const title = text(item.title);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smart Reminder//Reminder Export//ZH',
    'BEGIN:VEVENT',
    'UID:' + text(item.id) + occurrence + '@smartremind.app',
    'DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + title,
    'DESCRIPTION:' + text(calendarNotes(item)),
    ...(item.location ? ['LOCATION:' + text(item.location)] : []),
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + title,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n');
}
