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
 * @Responsibility: Work out one employee's balances for a year. Categories
 * without their own entitlement share the organization's leave balance, so
 * each shows the same pool and what is left of it; a category with its own
 * entitlement keeps a separate allowance.
 */
export function buildEmployeeLeaveBalances(
  employeeId: string,
  categories: LeaveCategory[],
  balanceMap: Map<string, LeaveBalanceDocument>,
  requests: LeaveRequestDocument[],
  leaveBalance: number,
): EmployeeLeaveBalances {
  const sum = <T>(items: T[], pick: (item: T) => number) =>
    items.reduce((total, item) => total + pick(item), 0);

  const rows = categories.map((category) => {
    const balance = balanceMap.get(leaveBalanceKey(employeeId, category.id));
    const isShared = !(category.entitlementDays > 0);
    const daysWithStatus = (status: LeaveRequestStatus) =>
      sum(
        requests.filter(
          (request) =>
            request.employeeId === employeeId &&
            request.leaveCategoryId === category.id &&
            request.status === status,
        ),
        (request) => request.durationDays,
      );

    return {
      category,
      isShared,
      // Stored entitlements are ignored for shared categories, so the pool
      // always follows the organization's current leave balance
      entitledDays: isShared
        ? leaveBalance
        : (balance?.entitledDays ?? category.entitlementDays),
      carriedOverDays: balance?.carriedOverDays ?? 0,
      adjustmentDays: balance?.adjustmentDays ?? 0,
      usedDays: daysWithStatus(LeaveRequestStatus.APPROVED),
      pendingDays: daysWithStatus(LeaveRequestStatus.PENDING),
    };
  });

  const shared = rows.filter((row) => row.isShared);
  const separate = rows.filter((row) => !row.isShared);
  const pool = {
    entitledDays: shared.length ? leaveBalance : 0,
    carriedOverDays: sum(shared, (row) => row.carriedOverDays),
    adjustmentDays: sum(shared, (row) => row.adjustmentDays),
  };
  const allowanceDays = (allowance: typeof pool) =>
    allowance.entitledDays +
    allowance.carriedOverDays +
    allowance.adjustmentDays;
  const poolRemainingDays =
    allowanceDays(pool) - sum(shared, (row) => row.usedDays + row.pendingDays);

  const leaveBalances = rows.map((row) => {
    const allowance = row.isShared ? pool : row;

    return {
      leaveCategoryId: row.category.id,
      label: row.category.label,
      entitledDays: roundDays(allowance.entitledDays),
      carriedOverDays: roundDays(allowance.carriedOverDays),
      adjustmentDays: roundDays(allowance.adjustmentDays),
      usedDays: roundDays(row.usedDays),
      pendingDays: roundDays(row.pendingDays),
      remainingDays: roundDays(
        row.isShared
          ? poolRemainingDays
          : allowanceDays(row) - row.usedDays - row.pendingDays,
      ),
    };
  });

  // The pool is counted once, however many categories draw from it
  const entitledDays = allowanceDays(pool) + sum(separate, allowanceDays);
  const usedDays = sum(rows, (row) => row.usedDays);
  const pendingDays = sum(rows, (row) => row.pendingDays);

  return {
    leaveBalances,
    totals: {
      entitledDays: roundDays(entitledDays),
      usedDays: roundDays(usedDays),
      pendingDays: roundDays(pendingDays),
      remainingDays: roundDays(entitledDays - usedDays - pendingDays),
    },
  };
}
