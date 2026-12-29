import type { ReportSchedule } from './report.schema';

/** West Africa Time has no daylight saving, so the offset never changes. */
const WAT_HOURS = 1;

/**
 * The next sending time after `after`: Mondays for weekly schedules, the first
 * of the month for monthly ones. A two-week rhythm counts from the last send.
 */
export function nextRun(
  schedule: Pick<ReportSchedule, 'frequency' | 'hour' | 'lastRunAt'>,
  after: Date,
): Date {
  const hour = schedule.hour - WAT_HOURS;
  const next = new Date(
    Date.UTC(
      after.getUTCFullYear(),
      after.getUTCMonth(),
      after.getUTCDate(),
      hour,
    ),
  );
  if (schedule.frequency === 'monthly') {
    next.setUTCDate(1);
    while (next <= after) next.setUTCMonth(next.getUTCMonth() + 1);
    return next;
  }
  while (next <= after || next.getUTCDay() !== 1)
    next.setUTCDate(next.getUTCDate() + 1);
  if (schedule.frequency === 'every_two_weeks' && schedule.lastRunAt) {
    const earliest = schedule.lastRunAt.getTime() + 13 * 86_400_000;
    while (next.getTime() < earliest) next.setUTCDate(next.getUTCDate() + 7);
  }
  return next;
}
