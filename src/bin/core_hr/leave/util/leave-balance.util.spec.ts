import { describe, it, expect } from '@jest/globals';
import { LeaveRequestStatus } from '../enum/leave.enum';
import { buildEmployeeLeaveBalances } from './leave-balance.util';

const EMPLOYEE_ID = 'employee-1';

const category = (id: string) => ({ id, label: id });

const approved = (leaveCategoryId: string, durationDays: number) =>
  ({
    employeeId: EMPLOYEE_ID,
    leaveCategoryId,
    durationDays,
    status: LeaveRequestStatus.APPROVED,
  }) as any;

/** A stored per-category row, as upsertDefaults writes it. */
const stored = (entitledDays: number) => ({ entitledDays }) as any;

describe('buildEmployeeLeaveBalances', () => {
  it('counts the shared balance once, ignoring stored per-category days', () => {
    const result = buildEmployeeLeaveBalances(
      EMPLOYEE_ID,
      [category('annual'), category('sick')],
      new Map([
        [`${EMPLOYEE_ID}:annual`, stored(21)],
        [`${EMPLOYEE_ID}:sick`, stored(21)],
      ]),
      [approved('annual', 7)],
      21,
    );

    expect(result.leaveBalances).toMatchObject([
      { entitledDays: 21, usedDays: 7, remainingDays: 14 },
      { entitledDays: 21, usedDays: 0, remainingDays: 14 },
    ]);
    expect(result.totals).toEqual({
      entitledDays: 21,
      usedDays: 7,
      pendingDays: 0,
      remainingDays: 14,
    });
  });

});
