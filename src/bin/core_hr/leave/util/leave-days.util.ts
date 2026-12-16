import {
  dateKeyAt,
  eventOffset,
} from '../../../generic/calendar/calendar.utility';
import type { CalendarEventDocument } from '../../../generic/calendar/entity/calendar-event.schema';

const dateKey = (date: Date): string =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

function eachDay(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (day <= end) {
    days.push(new Date(day));
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/**
 * The calendar days (YYYY-MM-DD) within the range that a holiday event covers.
 * Only the event's own dates count: the calendar's daily and weekday
 * recurrences have no end date, so following them would make every future day
 * a public holiday.
 */
export function holidayDateKeys(
  events: CalendarEventDocument[],
  start: Date,
  end: Date,
): Set<string> {
  const keys = new Set<string>();
  const range = eachDay(start, end).map(dateKey);

  for (const event of events) {
    const offset = eventOffset(event);
    const first = dateKeyAt(event.startDateTime, offset);
    const last = dateKeyAt(event.endDateTime, offset);
    for (const key of range) {
      if (key < first || key > last) continue;
      keys.add(key);
    }
  }
  return keys;
}

/**
 * Days a leave from start to end takes off the balance. When holidays count as
 * leave that is every calendar day; otherwise weekends and public holidays are
 * left out.
 */
export function countLeaveDays(
  start: Date,
  end: Date,
  holidaysCountAsLeave: boolean,
  holidays: Set<string>,
): number {
  const days = eachDay(start, end);
  if (holidaysCountAsLeave) return days.length;
  return days.filter(
    (day) => day.getDay() !== 0 && day.getDay() !== 6 && !holidays.has(dateKey(day)),
  ).length;
}
