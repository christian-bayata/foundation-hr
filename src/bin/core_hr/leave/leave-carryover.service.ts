import { Inject, Injectable } from '@nestjs/common';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { LeaveRequestStatus } from './enum/leave.enum';
import { LeaveBalanceRepository } from './repository/leave-balance.repository';
import { LeaveCarryoverRepository } from './repository/leave-carryover.repository';
import { LeaveRequestRepository } from './repository/leave-request.repository';
import { DEFAULT_LEAVE_BALANCE, roundDays } from './util/leave-balance.util';
import {
  carryoverExpiresAt,
  LeaveCarryover,
  NO_CARRYOVER,
  usableCarryover,
} from './util/leave-carryover.util';

/**
 * Works out the days each employee brings into a leave year (the calendar
 * year). A year's figure is calculated the first time it is needed after the
 * year has started, and saved once nothing in the old year is still pending.
 */
@Injectable()
export class LeaveCarryoverService {
  constructor(
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(LeaveRequestRepository)
    private readonly leaveRequestRepository: LeaveRequestRepository,
    @Inject(LeaveBalanceRepository)
    private readonly leaveBalanceRepository: LeaveBalanceRepository,
    @Inject(LeaveCarryoverRepository)
    private readonly carryoverRepository: LeaveCarryoverRepository,
  ) {}

  async forEmployees(
    organizationId: string,
    employeeIds: string[],
    year: number,
    now: Date = new Date(),
  ): Promise<Map<string, LeaveCarryover>> {
    const result = new Map<string, LeaveCarryover>(
      employeeIds.map((id) => [id, NO_CARRYOVER]),
    );
    if (employeeIds.length === 0 || year > now.getFullYear()) return result;

    const organization = await this.organizationRepository.findOrg(
      { _id: organizationId },
      'leaveManagement leaveEntitlement createdAt',
    );
    const settings = organization?.leaveManagement;
    if (!settings?.allowCarryover) return result;

    const limit = Math.max(settings.maxCarryOverLimit ?? Infinity, 0);
    const expiry = settings.leaveExpiry;
    const leaveBalance =
      organization?.leaveEntitlement?.leaveBalance ?? DEFAULT_LEAVE_BALANCE;
    const orgCreatedAt = (organization as { createdAt?: Date }).createdAt;

    const [employees, stored] = await Promise.all([
      this.employeeRepository.findByOrganization(
        organizationId,
        'employmentDate createdAt',
      ),
      this.carryoverRepository.findForEmployees(
        organizationId,
        employeeIds,
        year,
      ),
    ]);

    // The first year each person had a balance: nothing is carried into it.
    const firstYears = new Map<string, number>();
    for (const employee of employees) {
      const id = String(employee._id);
      if (!result.has(id)) continue;
      const joined =
        employee.employmentDate ?? (employee as { createdAt?: Date }).createdAt;
      const start =
        joined && orgCreatedAt && joined < orgCreatedAt ? orgCreatedAt : joined;
      if (start) firstYears.set(id, new Date(start).getFullYear());
    }
    if (firstYears.size === 0) return result;

    const earliest = Math.min(...firstYears.values());
    if (earliest >= year) return result;

    const unused = new Map(
      stored.map((row) => [`${row.employeeId}:${row.year}`, row.unusedDays]),
    );
    const requests = await this.leaveRequestRepository.findForSummary(
      organizationId,
      [...firstYears.keys()],
      new Date(earliest, 0, 1),
      new Date(year - 1, 11, 31, 23, 59, 59, 999),
    );

    const toSave: {
      organizationId: string;
      employeeId: string;
      year: number;
      unusedDays: number;
    }[] = [];

    for (let target = earliest + 1; target <= year; target += 1) {
      const closing = target - 1;
      const due = [...firstYears]
        .filter(([id, first]) => first <= closing && !unused.has(`${id}:${target}`))
        .map(([id]) => id);
      if (due.length === 0) continue;

      const balances = await this.leaveBalanceRepository.findForEmployeesYear(
        organizationId,
        due,
        closing,
      );

      for (const id of due) {
        const own = requests.filter(
          (request) =>
            request.employeeId === id &&
            new Date(request.startDate).getFullYear() === closing &&
            request.status !== LeaveRequestStatus.REJECTED,
        );
        const used = own.reduce((sum, request) => sum + request.durationDays, 0);
        const adjustments = balances
          .filter((balance) => balance.employeeId === id)
          .reduce((sum, balance) => sum + (balance.adjustmentDays ?? 0), 0);
        const broughtIn = usableCarryover(
          {
            days: Math.min(unused.get(`${id}:${closing}`) ?? 0, limit),
            expiresAt: carryoverExpiresAt(closing, expiry),
          },
          own,
          new Date(closing, 11, 31, 23, 59, 59, 999),
        );
        const left = roundDays(
          Math.max(leaveBalance + adjustments + broughtIn - used, 0),
        );

        unused.set(`${id}:${target}`, left);
        if (!own.some((request) => request.status === LeaveRequestStatus.PENDING)) {
          toSave.push({
            organizationId,
            employeeId: id,
            year: target,
            unusedDays: left,
          });
        }
      }
    }

    await this.carryoverRepository.saveMissing(toSave);

    for (const id of employeeIds) {
      const days = Math.min(unused.get(`${id}:${year}`) ?? 0, limit);
      if (days > 0) {
        result.set(id, { days, expiresAt: carryoverExpiresAt(year, expiry) });
      }
    }
    return result;
  }
}
