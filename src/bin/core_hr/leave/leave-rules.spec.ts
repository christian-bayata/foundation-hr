import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { LeaveService } from './leave.service';
import { LeaveCarryoverService } from './leave-carryover.service';
import { LeaveRequestStatus } from './enum/leave.enum';
import { countLeaveDays, holidayDateKeys } from './util/leave-days.util';
import {
  carryoverExpiresAt,
  usableCarryover,
} from './util/leave-carryover.util';
import {
  allowedLeaveEmploymentTypes,
  isEligibleForLeave,
} from './util/leave-eligibility.util';
import { LeaveExpiry } from '../../generic/setting/leave-management/enum/leave-management.enum';
import { EmploymentType } from '../../generic/setting/employee-profiles/enum/employee-profile.enum';

const ORG = 'org1';
const EMP = 'emp1';
const leave = (
  startDate: Date,
  durationDays: number,
  status = LeaveRequestStatus.APPROVED,
) => ({ employeeId: EMP, startDate, durationDays, status }) as any;

describe('countLeaveDays', () => {
  // Fri 5 March 2027 to Tue 9 March 2027
  const start = new Date(2027, 2, 5);
  const end = new Date(2027, 2, 9, 23, 59, 59);

  it('counts every calendar day when holidays count as leave', () => {
    expect(countLeaveDays(start, end, true, new Set(['2027-03-08']))).toBe(5);
  });

  it('leaves out weekends when they do not', () => {
    expect(countLeaveDays(start, end, false, new Set())).toBe(3);
  });

  it('leaves out public holidays from the calendar', () => {
    const holidays = holidayDateKeys(
      [
        {
          startDateTime: new Date('2027-03-07T23:00:00.000Z'),
          endDateTime: new Date('2027-03-08T22:59:59.999Z'),
          utcOffsetMinutes: 60,
          recurrence: 'none',
        } as any,
      ],
      start,
      end,
    );
    expect([...holidays]).toEqual(['2027-03-08']);
    expect(countLeaveDays(start, end, false, holidays)).toBe(2);
  });
});

describe('holidayDateKeys', () => {
  it.each(['daily', 'weekdays'])(
    'does not follow a %s recurrence past the holiday itself',
    (recurrence) => {
      const events = [
        {
          startDateTime: new Date('2026-01-01T00:00:00Z'),
          endDateTime: new Date('2026-01-01T23:59:59Z'),
          utcOffsetMinutes: 0,
          recurrence,
        },
      ] as unknown as Parameters<typeof holidayDateKeys>[0];

      expect(
        holidayDateKeys(events, new Date(2026, 2, 2), new Date(2026, 2, 4)).size,
      ).toBe(0);
      expect([
        ...holidayDateKeys(events, new Date(2026, 0, 1), new Date(2026, 0, 3)),
      ]).toEqual(['2026-01-01']);
    },
  );
});

describe('carryover expiry', () => {
  it.each([
    [LeaveExpiry.END_OF_YEAR, new Date(2027, 11, 31, 23, 59, 59, 999)],
    [LeaveExpiry.END_OF_MONTH, new Date(2027, 0, 31, 23, 59, 59, 999)],
    [LeaveExpiry.AFTER_30_DAYS, new Date(2027, 0, 30, 23, 59, 59, 999)],
    [LeaveExpiry.AFTER_90_DAYS, new Date(2027, 2, 31, 23, 59, 59, 999)],
    [LeaveExpiry.NEVER, null],
  ])('%s', (expiry, expected) => {
    expect(carryoverExpiresAt(2027, expiry)).toEqual(expected);
  });

  const carry = { days: 5, expiresAt: carryoverExpiresAt(2027, LeaveExpiry.END_OF_MONTH) };

  it('counts in full until it expires', () => {
    expect(usableCarryover(carry, [], new Date(2027, 0, 31))).toBe(5);
  });

  it('afterwards counts only what was used in time', () => {
    const requests = [leave(new Date(2027, 0, 11), 2), leave(new Date(2027, 4, 3), 4)];
    expect(usableCarryover(carry, requests, new Date(2027, 1, 1))).toBe(2);
  });

  it('ignores rejected leave', () => {
    const requests = [leave(new Date(2027, 0, 11), 2, LeaveRequestStatus.REJECTED)];
    expect(usableCarryover(carry, requests, new Date(2027, 1, 1))).toBe(0);
  });
});

describe('employment type eligibility', () => {
  const only = [EmploymentType.FULL_TIME];

  it('does not restrict an organization that never configured the list', () => {
    expect(allowedLeaveEmploymentTypes({ employmentTypes: [] })).toHaveLength(4);
    expect(allowedLeaveEmploymentTypes(null)).toHaveLength(4);
  });

  it('restricts everyone when an admin unticked every type', () => {
    expect(
      allowedLeaveEmploymentTypes({
        employmentTypes: [],
        employmentTypesConfigured: true,
      }),
    ).toEqual([]);
  });

  it('matches on job type, and on employee type for contractors', () => {
    const person = (employeeType: any, jobType: any) => ({ employeeType, jobType });
    expect(isEligibleForLeave(person('employee', 'full_time'), only)).toBe(true);
    expect(isEligibleForLeave(person('employee', 'intern'), only)).toBe(false);
    expect(isEligibleForLeave(person('contractor', 'full_time'), only)).toBe(false);
    expect(
      isEligibleForLeave(person('contractor', null), [EmploymentType.CONTRACT]),
    ).toBe(true);
  });

  it('lets someone with no type apply only while all types are allowed', () => {
    const unknown = { employeeType: null, jobType: null };
    expect(isEligibleForLeave(unknown, Object.values(EmploymentType))).toBe(true);
    expect(isEligibleForLeave(unknown, only)).toBe(false);
  });
});

describe('LeaveCarryoverService', () => {
  const build = (options: {
    settings: Record<string, unknown>;
    requests?: any[];
    stored?: any[];
    employmentDate?: Date;
  }) => {
    const saveMissing = jest.fn<any>();
    const service = new LeaveCarryoverService(
      {
        findOrg: async () => ({
          createdAt: new Date(2026, 0, 5),
          leaveManagement: options.settings,
          leaveEntitlement: { leaveBalance: 15 },
        }),
      } as any,
      {
        findByOrganization: async () => [
          { _id: EMP, employmentDate: options.employmentDate ?? new Date(2026, 1, 2) },
        ],
      } as any,
      { findForSummary: async () => options.requests ?? [] } as any,
      { findForEmployeesYear: async () => [] } as any,
      {
        findForEmployees: async () => options.stored ?? [],
        saveMissing,
      } as any,
    );
    const run = async (year = 2027) =>
      (await service.forEmployees(ORG, [EMP], year, new Date(2027, 5, 1))).get(EMP);
    return { run, saveMissing };
  };
  const on = { allowCarryover: true, maxCarryOverLimit: 5, leaveExpiry: 'never' };

  it('carries nothing while carryover is off', async () => {
    const { run } = build({ settings: { allowCarryover: false } });
    expect((await run())?.days).toBe(0);
  });

  it('carries unused days up to the limit', async () => {
    const { run } = build({ settings: on, requests: [leave(new Date(2026, 5, 1), 4)] });
    expect((await run())?.days).toBe(5);
  });

  it('carries less than the limit when less is left', async () => {
    const { run, saveMissing } = build({
      settings: on,
      requests: [leave(new Date(2026, 5, 1), 12)],
    });
    expect((await run())?.days).toBe(3);
    expect(saveMissing).toHaveBeenCalledWith([
      { organizationId: ORG, employeeId: EMP, year: 2027, unusedDays: 3 },
    ]);
  });

  it('does not save the figure while the old year has a pending request', async () => {
    const { run, saveMissing } = build({
      settings: on,
      requests: [leave(new Date(2026, 11, 20), 12, LeaveRequestStatus.PENDING)],
    });
    expect((await run())?.days).toBe(3);
    expect(saveMissing).toHaveBeenCalledWith([]);
  });

  it('uses the saved figure once there is one', async () => {
    const { run } = build({
      settings: on,
      stored: [{ employeeId: EMP, year: 2027, unusedDays: 2 }],
    });
    expect((await run())?.days).toBe(2);
  });

  it('gives nothing to someone who joined this year', async () => {
    const { run } = build({ settings: on, employmentDate: new Date(2027, 1, 1) });
    expect((await run())?.days).toBe(0);
  });

  it('gives nothing for a year that has not started', async () => {
    const { run } = build({ settings: on });
    expect((await run(2028))?.days).toBe(0);
  });
});

describe('LeaveService.createRequest rules', () => {
  afterEach(() => jest.useRealTimers());

  const build = (options: {
    management?: Record<string, unknown>;
    entitlement?: Record<string, unknown>;
    jobType?: string;
  }) => {
    const create = jest.fn<any>(async (data: any) => ({ _id: 'req1', ...data }));
    const dispatch = jest.fn<any>();
    const service = new LeaveService(
      { create, findForSummary: async () => [] } as any,
      { upsertDefaults: async () => {}, findForEmployeesYear: async () => [] } as any,
      {
        findById: async () => ({
          _id: EMP,
          organizationId: ORG,
          email: 'a@example.test',
          employeeType: 'employee',
          jobType: options.jobType ?? 'full_time',
        }),
      } as any,
      {
        findOrg: async () => ({
          leaveManagement: {
            leaveCategories: [{ id: 'annual_leave', label: 'Annual leave' }],
            ...options.management,
          },
          leaveEntitlement: { leaveBalance: 15, ...options.entitlement },
        }),
      } as any,
      { findByOrganization: async () => [] } as any,
      { findByOrganization: async () => [] } as any,
      { dispatch } as any,
      undefined as any,
      { forEmployees: async () => new Map() } as any,
      { findAll: async () => [] } as any,
    );
    const apply = (durationDays = 1) =>
      service.createRequest(
        ORG,
        { userId: EMP, email: 'a@example.test', employeeId: EMP },
        {
          leaveCategoryId: 'annual_leave',
          startDate: '2027-03-05',
          endDate: '2027-03-09',
          durationDays,
        },
      );
    return { apply, create, dispatch };
  };

  it('counts the days itself, ignoring what the client sent', async () => {
    const { apply, create } = build({ management: { holidaysCountAsLeave: false } });
    await apply(1);
    expect(create.mock.calls[0][0]).toMatchObject({ durationDays: 3 });
  });

  it('allows a half day less', async () => {
    const { apply, create } = build({ management: { holidaysCountAsLeave: true } });
    await apply(4.5);
    expect(create.mock.calls[0][0]).toMatchObject({ durationDays: 4.5 });
  });

  it('checks the balance against the counted days', async () => {
    const { apply } = build({
      management: { holidaysCountAsLeave: true },
      entitlement: { leaveBalance: 4 },
    });
    await expect(apply(1)).rejects.toThrow('Insufficient Annual leave balance');
  });

  it('rejects an employment type that is not eligible', async () => {
    const { apply } = build({
      jobType: 'intern',
      entitlement: { employmentTypes: ['full_time'] },
    });
    await expect(apply()).rejects.toThrow(
      'Your employment type is not eligible for leave',
    );
  });

  it('approves at once when the type is auto-approved', async () => {
    const { apply, create, dispatch } = build({
      management: {
        autoApprovalEnabled: true,
        autoApprovedLeaveTypes: ['annual_leave'],
      },
    });
    await apply();
    expect(create.mock.calls[0][0]).toMatchObject({ status: 'approved' });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'leave_request_approved' }),
    );
  });

  it.each([
    ['auto-approval is off', { autoApprovalEnabled: false, autoApprovedLeaveTypes: ['annual_leave'] }],
    ['the type is not in the list', { autoApprovalEnabled: true, autoApprovedLeaveTypes: ['sick_leave'] }],
  ])('stays pending when %s', async (_name, management) => {
    const { apply, create } = build({ management });
    await apply();
    expect(create.mock.calls[0][0]).toMatchObject({ status: 'pending' });
  });
});
