import type { LeaveRequestDocument } from '../entity/leave-request.schema';
import { LeaveRequestStatus } from '../enum/leave.enum';
import { LeaveExpiry } from '../../../generic/setting/leave-management/enum/leave-management.enum';
import { roundDays } from './leave-balance.util';

export interface LeaveCarryover {
  /** Days brought into the year, after the organization's cap. */
  days: number;
  /** Last moment they can be used; null when they don't expire. */
  expiresAt: Date | null;
}

export const NO_CARRYOVER: LeaveCarryover = { days: 0, expiresAt: null };

const endOf = (year: number, month: number, day: number) =>
  new Date(year, month, day, 23, 59, 59, 999);

/** When days carried into `year` stop being usable. */
export function carryoverExpiresAt(
  year: number,
  expiry: LeaveExpiry | null | undefined,
): Date | null {
  switch (expiry) {
    case LeaveExpiry.END_OF_YEAR:
      return endOf(year, 11, 31);
    case LeaveExpiry.END_OF_MONTH:
      return endOf(year, 0, 31);
    case LeaveExpiry.AFTER_30_DAYS:
      return endOf(year, 0, 30);
    case LeaveExpiry.AFTER_90_DAYS:
      return endOf(year, 0, 90);
    default:
      return null;
  }
}

/** Approved and pending days of these requests that fall on or before `until`. */
export function committedDaysUntil(
  requests: Pick<
    LeaveRequestDocument,
    'startDate' | 'durationDays' | 'status'
  >[],
  until: Date,
): number {
  let total = 0;
  for (const request of requests) {
    if (
      request.status !== LeaveRequestStatus.APPROVED &&
      request.status !== LeaveRequestStatus.PENDING
    ) {
      continue;
    }
    const start = new Date(request.startDate);
    if (start > until) continue;
    const daysToExpiry =
      Math.floor((until.getTime() - start.getTime()) / 86_400_000) + 1;
    total += Math.min(request.durationDays, daysToExpiry);
  }
  return roundDays(total);
}

/**
 * How much of a carryover counts at `asOf`: all of it until it expires, and
 * afterwards only the part that was used in time.
 */
export function usableCarryover(
  carryover: LeaveCarryover,
  requests: Pick<
    LeaveRequestDocument,
    'startDate' | 'durationDays' | 'status'
  >[],
  asOf: Date,
): number {
  if (!carryover.expiresAt || asOf <= carryover.expiresAt) {
    return carryover.days;
  }
  return Math.min(
    carryover.days,
    committedDaysUntil(requests, carryover.expiresAt),
  );
}
