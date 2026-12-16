import { LeaveCategory } from '../../organization/entity/organization.schema';
import { LeaveBalanceDocument } from '../entity/leave-balance.schema';
import { LeaveRequestDocument } from '../entity/leave-request.schema';
import { LeaveRequestStatus } from '../enum/leave.enum';

export const DEFAULT_LEAVE_BALANCE = 15;

export interface LeaveTypeBalance {
  leaveCategoryId: string;
  label: string;
  entitledDays: number;
  carriedOverDays: number;
  adjustmentDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

export interface EmployeeLeaveBalances {
  leaveBalances: LeaveTypeBalance[];
  totals: {
    entitledDays: number;
    usedDays: number;
    pendingDays: number;
    remainingDays: number;
  };
}

export function leaveBalanceKey(
  employeeId: string,
  leaveCategoryId: string,
): string {
  return `${employeeId}:${leaveCategoryId}`;
}

export function roundDays(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * @Responsibility: Work out one employee's balances for a year. Categories are
 * only types of leave: they all draw from the organization's one leave balance
 * (plus anything carried over), so each shows the same pool and what is left
 * of it.
 *
 * @param options.year - Count only requests that start in this year
 * @param options.carriedOverDays - Days brought in from the year before
 */
export function buildEmployeeLeaveBalances(
  employeeId: string,
  categories: LeaveCategory[],
  balanceMap: Map<string, LeaveBalanceDocument>,
  requests: LeaveRequestDocument[],
  leaveBalance: number,
  options: { year?: number; carriedOverDays?: number } = {},
): EmployeeLeaveBalances {
  const sum = <T>(items: T[], pick: (item: T) => number) =>
    items.reduce((total, item) => total + pick(item), 0);
  const own = requests.filter(
    (request) =>
      request.employeeId === employeeId &&
      (options.year === undefined ||
        new Date(request.startDate).getFullYear() === options.year),
  );

  const rows = categories.map((category) => {
    const daysWithStatus = (status: LeaveRequestStatus) =>
      sum(
        own.filter(
          (request) =>
            request.leaveCategoryId === category.id &&
            request.status === status,
        ),
        (request) => request.durationDays,
      );

    return {
      category,
      adjustmentDays:
        balanceMap.get(leaveBalanceKey(employeeId, category.id))
          ?.adjustmentDays ?? 0,
      usedDays: daysWithStatus(LeaveRequestStatus.APPROVED),
      pendingDays: daysWithStatus(LeaveRequestStatus.PENDING),
    };
  });

  const pool = {
    entitledDays: rows.length ? leaveBalance : 0,
    carriedOverDays: rows.length ? (options.carriedOverDays ?? 0) : 0,
    adjustmentDays: sum(rows, (row) => row.adjustmentDays),
  };
  // The pool is counted once, however many categories draw from it
  const entitledDays =
    pool.entitledDays + pool.carriedOverDays + pool.adjustmentDays;
  const usedDays = sum(rows, (row) => row.usedDays);
  const pendingDays = sum(rows, (row) => row.pendingDays);
  const remainingDays = roundDays(entitledDays - usedDays - pendingDays);

  return {
    leaveBalances: rows.map((row) => ({
      leaveCategoryId: row.category.id,
      label: row.category.label,
      entitledDays: roundDays(pool.entitledDays),
      carriedOverDays: roundDays(pool.carriedOverDays),
      adjustmentDays: roundDays(pool.adjustmentDays),
      usedDays: roundDays(row.usedDays),
      pendingDays: roundDays(row.pendingDays),
      remainingDays,
    })),
    totals: {
      entitledDays: roundDays(entitledDays),
      usedDays: roundDays(usedDays),
      pendingDays: roundDays(pendingDays),
      remainingDays,
    },
  };
}
