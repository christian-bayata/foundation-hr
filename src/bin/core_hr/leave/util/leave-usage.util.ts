import { DashboardInterval } from '../../dashboard/enum/dashboard.enum';
import {
  addDays,
  daysBetween,
  endOfDay,
  startOfDay,
} from '../../dashboard/dashboard.utility';
import { LeaveRequestDocument } from '../entity/leave-request.schema';

export interface LeaveUsagePeriod {
  start: Date;
  end: Date;
  buckets: { start: Date; end: Date }[];
}

/** One calendar day's share of a leave request */
export interface LeaveDayUsage {
  requestId: string;
  date: Date;
  employeeId: string;
  leaveCategoryId: string;
  days: number;
}

/**
 * @Responsibility: Resolve the window ending today for a duration filter, split
 * into monthly buckets for 12 months and daily buckets otherwise
 */
export function resolveLeaveUsagePeriod(
  duration: DashboardInterval,
  now: Date,
): LeaveUsagePeriod {
  const end = endOfDay(now);

  if (duration === DashboardInterval.TWELVE_MONTHS) {
    const buckets = Array.from({ length: 12 }, (_, index) => {
      const month = now.getMonth() - 11 + index;
      return {
        start: new Date(now.getFullYear(), month, 1),
        end: endOfDay(new Date(now.getFullYear(), month + 1, 0)),
      };
    });
    return { start: buckets[0].start, end, buckets };
  }

  const length = duration === DashboardInterval.SEVEN_DAYS ? 7 : 30;
  const buckets = Array.from({ length }, (_, index) => {
    const day = startOfDay(addDays(now, index - length + 1));
    return { start: day, end: endOfDay(day) };
  });
  return { start: buckets[0].start, end, buckets };
}

/**
 * @Responsibility: Spread each request's duration evenly over the calendar days
 * it covers, keeping only the days inside the window, so a leave crossing a
 * boundary counts only its share on each side
 */
export function toLeaveDayUsage(
  requests: LeaveRequestDocument[],
  start: Date,
  end: Date,
): LeaveDayUsage[] {
  return requests.flatMap((request) => {
    const firstDay = startOfDay(request.startDate);
    const span = Math.max(daysBetween(firstDay, request.endDate) + 1, 1);

    return Array.from({ length: span }, (_, index) => ({
      requestId: String(request._id),
      date: addDays(firstDay, index),
      employeeId: request.employeeId,
      leaveCategoryId: request.leaveCategoryId,
      days: request.durationDays / span,
    })).filter((usage) => usage.date >= start && usage.date <= end);
  });
}
