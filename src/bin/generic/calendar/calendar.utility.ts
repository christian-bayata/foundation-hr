import { CalendarEventCategory } from './enum/calendar.enum';
import {
  CALENDAR_CATEGORY_COLORS,
  CalendarRecurrence,
  REPEATING_RECURRENCES,
} from './enum/calendar.enum';

export const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const MONTHS_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

export function startOfDay(value: Date): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function endOfDay(value: Date): Date {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
}

export function formatDate(value?: Date | null): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function formatDateTime(value?: Date | null): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function formatTime(value?: Date | null): string | null {
  if (!value) {
    return null;
  }

  return new Date(value)
    .toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(/\s/g, '');
}

export function formatWeekdayMonthDay(value: Date): string {
  const date = new Date(value);
  const weekday = WEEKDAYS_SHORT[date.getDay()];
  const month = MONTHS_SHORT[date.getMonth()];
  const day = String(date.getDate()).padStart(2, '0');

  return `${weekday}, ${month} ${day}`.toUpperCase();
}

export function addDays(value: Date, days: number): Date {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

export function startOfWeek(value: Date): Date {
  const date = startOfDay(value);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  return date;
}

export function endOfWeek(value: Date): Date {
  return endOfDay(addDays(startOfWeek(value), 6));
}

export function startOfMonth(value: Date): Date {
  const date = startOfDay(value);
  date.setDate(1);
  return date;
}

export function endOfMonth(value: Date): Date {
  const result = new Date(
    value.getFullYear(),
    value.getMonth() + 1,
    0,
    23,
    59,
    59,
    999,
  );
  return result;
}

export function startOfYear(value: Date): Date {
  const date = startOfDay(value);
  date.setMonth(0, 1);
  return date;
}

export function endOfYear(value: Date): Date {
  const result = new Date(value.getFullYear(), 11, 31, 23, 59, 59, 999);
  return result;
}

export function parseDate(value?: string | null): Date | null {
  if (!value) {
    return null;
  }

  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) {
    return null;
  }

  return new Date(year, month - 1, day);
}

export function parseDateTime(value?: string | null): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

export function initialsFromName(
  firstName?: string | null,
  lastName?: string | null,
): string {
  const first = (firstName ?? '').trim();
  const last = (lastName ?? '').trim();

  if (first && last) {
    return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  }

  if (first) {
    return first.charAt(0).toUpperCase();
  }

  if (last) {
    return last.charAt(0).toUpperCase();
  }

  return '??';
}

export function defaultColorForCategory(category?: string | null): string {
  if (category && category in CALENDAR_CATEGORY_COLORS) {
    return CALENDAR_CATEGORY_COLORS[category as CalendarEventCategory];
  }

  return CALENDAR_CATEGORY_COLORS.other;
}

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

interface TimedEvent {
  startDateTime: Date;
  endDateTime: Date;
  recurrence?: string | null;
  utcOffsetMinutes?: number | null;
}

export interface Occurrence {
  start: Date;
  end: Date;
}

/** Offset written on an ISO date-time, falling back to the server's own. */
export function utcOffsetOf(value: string, parsed: Date): number {
  if (value.endsWith('Z')) {
    return 0;
  }

  const match = /([+-])(\d{2}):?(\d{2})$/.exec(value);
  if (!match) {
    return -parsed.getTimezoneOffset();
  }

  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

export function eventOffset(event: TimedEvent): number {
  return event.utcOffsetMinutes ?? -event.startDateTime.getTimezoneOffset();
}

/** YYYY-MM-DD of an instant as read at the given offset. */
export function dateKeyAt(value: Date, offsetMinutes: number): string {
  return new Date(value.getTime() + offsetMinutes * MINUTE_MS)
    .toISOString()
    .slice(0, 10);
}

export function timeAt(value: Date, offsetMinutes: number): string {
  return new Date(value.getTime() + offsetMinutes * MINUTE_MS)
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'UTC',
    })
    .replace(/\s/g, '');
}

/** Stretches an instant to the first or last moment of its day at the offset. */
export function dayBoundaryAt(
  value: Date,
  offsetMinutes: number,
  boundary: 'start' | 'end',
): Date {
  const time = boundary === 'start' ? '00:00:00.000' : '23:59:59.999';
  const utc = Date.parse(`${dateKeyAt(value, offsetMinutes)}T${time}Z`);
  return new Date(utc - offsetMinutes * MINUTE_MS);
}

function isRepeating(recurrence?: string | null): boolean {
  return REPEATING_RECURRENCES.includes(recurrence as CalendarRecurrence);
}

/** Saturday or Sunday as read at the event's offset, not the server's. */
function isWeekendAt(value: Date, offsetMinutes: number): boolean {
  const day = new Date(value.getTime() + offsetMinutes * MINUTE_MS).getUTCDay();
  return day === 0 || day === 6;
}

function isSkipped(event: TimedEvent, start: Date): boolean {
  return (
    event.recurrence === CalendarRecurrence.WEEKDAYS &&
    isWeekendAt(start, eventOffset(event))
  );
}

/** Days to push a weekend start forward so a weekday series begins on Monday. */
export function msUntilWeekday(value: Date, offsetMinutes: number): number {
  let shift = 0;
  while (isWeekendAt(new Date(value.getTime() + shift), offsetMinutes)) {
    shift += DAY_MS;
  }
  return shift;
}

/** Occurrences of an event that touch any day between two YYYY-MM-DD keys. */
export function occurrencesBetween(
  event: TimedEvent,
  fromKey: string,
  toKey: string,
): Occurrence[] {
  const offset = eventOffset(event);
  const first = event.startDateTime.getTime();
  const duration = event.endDateTime.getTime() - first;
  const repeats = isRepeating(event.recurrence);
  const occurrences: Occurrence[] = [];

  const from = Date.parse(`${fromKey}T00:00:00.000Z`) - offset * MINUTE_MS;
  let index = repeats
    ? Math.max(0, Math.floor((from - first - duration) / DAY_MS))
    : 0;

  for (; ; index++) {
    const start = new Date(first + index * DAY_MS);
    if (dateKeyAt(start, offset) > toKey) {
      break;
    }

    // An event ending exactly at midnight does not spill into the next day.
    const lastMoment = new Date(start.getTime() + Math.max(duration - 1, 0));
    if (dateKeyAt(lastMoment, offset) >= fromKey && !isSkipped(event, start)) {
      occurrences.push({ start, end: new Date(start.getTime() + duration) });
    }

    if (!repeats) {
      break;
    }
  }

  return occurrences;
}

/** Start of the first occurrence after the given moment, if there is one. */
export function nextOccurrenceStart(
  event: TimedEvent,
  after: Date,
): Date | null {
  const first = event.startDateTime.getTime();
  const isUpcoming = first > after.getTime();

  if (!isRepeating(event.recurrence)) {
    return isUpcoming ? event.startDateTime : null;
  }

  let index = isUpcoming
    ? 0
    : Math.floor((after.getTime() - first) / DAY_MS) + 1;

  while (isSkipped(event, new Date(first + index * DAY_MS))) {
    index++;
  }

  return new Date(first + index * DAY_MS);
}
