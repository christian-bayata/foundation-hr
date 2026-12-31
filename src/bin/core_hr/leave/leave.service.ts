import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { avatarsByUserId } from '../../generic/auth/avatar.utility';
import { MssContext } from '../../../common/mss/mss-context';
import { QueryFilter } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import { EmployeeDocument } from '../employee/entity/employee.schema';
import { EmployeeStatus } from '../employee/enum/employee.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import {
  LeaveCategory,
  LeaveRestrictedPeriod,
} from '../organization/entity/organization.schema';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import {
  ApproveLeaveRequestDto,
  CancelLeaveRequestDto,
  CreateLeaveRequestDto,
  LeaveSummaryQueryDto,
  ListLeaveRequestQueryDto,
  ListMyLeaveRequestsQueryDto,
  MyLeaveSummaryQueryDto,
  RejectLeaveRequestDto,
  RetrieveLeaveRequestDto,
  UpdateLeaveRequestDto,
} from './dto/leave.dto';
import { LeaveBalanceDocument } from './entity/leave-balance.schema';
import {
  LeaveReliefSnapshot,
  LeaveRequestDocument,
} from './entity/leave-request.schema';
import { LeaveRequestStatus, LeaveRequestViewStatus } from './enum/leave.enum';
import {
  LeaveBalanceDefault,
  LeaveBalanceRepository,
} from './repository/leave-balance.repository';
import { LeaveRequestRepository } from './repository/leave-request.repository';
import { LeaveCarryoverService } from './leave-carryover.service';
import {
  LeaveCarryover,
  NO_CARRYOVER,
  usableCarryover,
} from './util/leave-carryover.util';
import {
  allowedLeaveEmploymentTypes,
  isEligibleForLeave,
} from './util/leave-eligibility.util';
import { countLeaveDays, holidayDateKeys } from './util/leave-days.util';
import { CalendarEventRepository } from '../../generic/calendar/repository/calendar-event.repository';
import { CalendarEventCategory } from '../../generic/calendar/enum/calendar.enum';
import {
  buildEmployeeLeaveBalances,
  DEFAULT_LEAVE_BALANCE,
  leaveBalanceKey,
  LeaveTypeBalance,
  roundDays,
} from './util/leave-balance.util';
import {
  LeaveDayUsage,
  LeaveUsagePeriod,
  resolveLeaveUsagePeriod,
  toLeaveDayUsage,
} from './util/leave-usage.util';
import { DashboardInterval } from '../dashboard/enum/dashboard.enum';
import { NotificationService } from '../../generic/notification/notification.service';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';
import { EmploymentType } from '../../generic/setting/employee-profiles/enum/employee-profile.enum';

type MongoFilter = QueryFilter<LeaveRequestDocument>;

interface LeaveCategoryTotals {
  leaveCategoryId: string;
  label: string;
  entitledDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

interface LeaveSettings {
  categories: LeaveCategory[];
  holidaysCountAsLeave: boolean;
  autoApprovalEnabled: boolean;
  autoApprovedLeaveTypes: string[];
  employmentTypes: EmploymentType[];
  restrictedPeriods: LeaveRestrictedPeriod[];
  leaveBalance: number;
}

interface LeaveSummaryEmployee {
  employeeId: string;
  employeeUniqueId: string | null;
  employeeName: string;
  email: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  departmentCode: string | null;
  department: string | null;
  status: string;
  leaveBalances: LeaveTypeBalance[];
  totals: {
    entitledDays: number;
    usedDays: number;
    pendingDays: number;
    remainingDays: number;
  };
}

@Injectable()
export class LeaveService {
  private readonly logger = new Logger(LeaveService.name);

  constructor(
    @Inject(LeaveRequestRepository)
    private readonly leaveRequestRepository: LeaveRequestRepository,
    @Inject(LeaveBalanceRepository)
    private readonly leaveBalanceRepository: LeaveBalanceRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(LeaveCarryoverService)
    private readonly leaveCarryoverService: LeaveCarryoverService,
    @Inject(CalendarEventRepository)
    private readonly calendarEventRepository: CalendarEventRepository,
  ) {}

  /** Days each employee has carried into a year, as they count today. */
  private async carriedOverDays(
    organizationId: string,
    employeeIds: string[],
    year: number,
    requests: LeaveRequestDocument[],
  ): Promise<Map<string, number>> {
    const carryovers = await this.leaveCarryoverService.forEmployees(
      organizationId,
      employeeIds,
      year,
    );
    const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);
    const now = new Date();
    const asOf = now < yearEnd ? now : yearEnd;

    return new Map(
      employeeIds.map((id) => [
        id,
        usableCarryover(
          carryovers.get(id) ?? NO_CARRYOVER,
          requests.filter(
            (request) =>
              request.employeeId === id &&
              new Date(request.startDate).getFullYear() === year,
          ),
          asOf,
        ),
      ]),
    );
  }

  /** The current avatar of each reviewer, keyed by their admin user id. */
  private reviewerAvatars(
    requests: Array<{ reviewedBy?: { userId: string } | null }>,
  ) {
    return avatarsByUserId(
      this.userRepository,
      this.employeeRepository,
      requests.map((request) => request.reviewedBy?.userId),
    );
  }

  async listRequests(organizationId: string, query: ListLeaveRequestQueryDto) {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? 10;
      const where = this.buildRequestWhere(
        organizationId,
        query,
        await MssContext.employeeIds(),
      );

      const { items, total } = await this.leaveRequestRepository.paginatedQuery(
        where,
        { createdAt: -1 },
        batch,
        limit,
      );

      const employeeIds = [
        ...new Set(items.map((request) => request.employeeId)),
      ];
      // History ignores the list filters: it covers every request the employee made
      const [history, leaveBalances] = await Promise.all([
        this.leaveRequestRepository.findHistoryForEmployees(
          organizationId,
          employeeIds,
        ),
        this.getCurrentLeaveBalances(organizationId, employeeIds),
      ]);

      const avatars = await this.reviewerAvatars(items);

      return {
        data: items.map((request) => ({
          ...this.toLeaveRequestView(request, avatars),
          leaveBalance: leaveBalances.get(request.employeeId),
          summary: history
            .filter((entry) => entry.employeeId === request.employeeId)
            .map((entry) => ({
              leaveType: entry.leaveCategory?.label ?? null,
              durationDays: entry.durationDays,
              status: entry.status,
            })),
        })),
        count: total,
      };
    } catch (error: unknown) {
      this.handleError(error, this.listRequests.name);
    }
  }

  async retrieveRequest(organizationId: string, dto: RetrieveLeaveRequestDto) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.leaveRequestId,
      );

      return this.toLeaveRequestView(
        request,
        await this.reviewerAvatars([request]),
      );
    } catch (error: unknown) {
      this.handleError(error, this.retrieveRequest.name);
    }
  }

  async approveRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveLeaveRequestDto & ApproveLeaveRequestDto,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.leaveRequestId,
      );
      await MssContext.assertNotSelf(request.employeeId);
      this.assertPending(request);

      const reviewer = await this.resolveReviewer(organizationId, user);
      const updated = await this.leaveRequestRepository.updateById(
        String(request._id),
        {
          status: LeaveRequestStatus.APPROVED,
          reviewedBy: reviewer,
          reviewedAt: new Date(),
          reviewComment: this.normaliseOptionalString(dto.comment),
          rejectionReason: null,
        },
      );

      this.logger.log(
        `Approved leave request ${String(request._id)} in org ${organizationId}`,
      );

      await this.notifyLeaveOutcome(
        organizationId,
        request,
        LeaveRequestStatus.APPROVED,
        user,
      );

      const result = updated ?? request;
      return this.toLeaveRequestView(
        result,
        await this.reviewerAvatars([result]),
      );
    } catch (error: unknown) {
      this.handleError(error, this.approveRequest.name);
    }
  }

  async rejectRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveLeaveRequestDto & RejectLeaveRequestDto,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.leaveRequestId,
      );
      await MssContext.assertNotSelf(request.employeeId);
      this.assertPending(request);

      const reviewer = await this.resolveReviewer(organizationId, user);
      const updated = await this.leaveRequestRepository.updateById(
        String(request._id),
        {
          status: LeaveRequestStatus.REJECTED,
          reviewedBy: reviewer,
          reviewedAt: new Date(),
          reviewComment: this.normaliseOptionalString(dto.comment),
          rejectionReason: dto.reason.trim(),
        },
      );

      this.logger.log(
        `Rejected leave request ${String(request._id)} in org ${organizationId}`,
      );

      await this.notifyLeaveOutcome(
        organizationId,
        request,
        LeaveRequestStatus.REJECTED,
        user,
      );

      const result = updated ?? request;
      return this.toLeaveRequestView(
        result,
        await this.reviewerAvatars([result]),
      );
    } catch (error: unknown) {
      this.handleError(error, this.rejectRequest.name);
    }
  }

  async getSummary(organizationId: string, query: LeaveSummaryQueryDto) {
    try {
      const duration = query.duration ?? DashboardInterval.TWELVE_MONTHS;
      const now = new Date();
      const period = resolveLeaveUsagePeriod(duration, now);
      // Balances are annual, so they always cover the current year
      const year = now.getFullYear();
      const yearStart = new Date(year, 0, 1);
      const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

      const { categories, leaveBalance } =
        await this.getLeaveSettings(organizationId);

      const [allEmployees, departments] = await Promise.all([
        this.employeeRepository.findByOrganization(
          organizationId,
          'firstName lastName employeeId employeeUniqueId email avatarUrl departmentCode jobTitleCode status',
        ),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
      ]);
      // Employees reference departments by code, so resolve the id to its code
      const selectedDepartment = departments.find(
        (department) => String(department._id) === query.departmentId,
      );
      const reportIds = await MssContext.employeeIds();
      const employees = this.filterEmployees(allEmployees, query).filter(
        (employee) =>
          (!reportIds || reportIds.includes(String(employee._id))) &&
          (!query.employeeId || String(employee._id) === query.employeeId) &&
          (!query.departmentId ||
            (!!selectedDepartment &&
              employee.departmentCode === selectedDepartment.code)),
      );
      const employeeIds = employees.map((employee) => String(employee._id));

      const balanceDefaults = this.buildBalanceDefaults(
        employeeIds,
        categories,
        leaveBalance,
      );
      await this.leaveBalanceRepository.upsertDefaults(
        organizationId,
        year,
        balanceDefaults,
      );

      const [balances, requests, periodRequests, jobTitles] = await Promise.all(
        [
          this.leaveBalanceRepository.findForEmployeesYear(
            organizationId,
            employeeIds,
            year,
          ),
          this.leaveRequestRepository.findForSummary(
            organizationId,
            employeeIds,
            yearStart,
            yearEnd,
          ),
          // No upper bound, so upcoming requests stay visible in the counts
          this.leaveRequestRepository.findForSummary(
            organizationId,
            employeeIds,
            period.start,
            new Date(2100, 11, 31),
          ),
          this.jobTitleRepository.findByOrganization(
            organizationId,
            'code name',
          ),
        ],
      );

      const balanceMap = new Map<string, LeaveBalanceDocument>();
      for (const balance of balances) {
        balanceMap.set(
          leaveBalanceKey(balance.employeeId, balance.leaveCategoryId),
          balance,
        );
      }

      const departmentMap = new Map(
        departments.map((department) => [department.code, department.name]),
      );
      const jobTitleMap = new Map(
        jobTitles.map((jobTitle) => [jobTitle.code, jobTitle.name]),
      );
      const carried = await this.carriedOverDays(
        organizationId,
        employeeIds,
        year,
        requests,
      );

      const { leaveCategoryId } = query;
      const isSelectedCategory = (id: string) =>
        !leaveCategoryId || id === leaveCategoryId;
      // Balances are built from every category first, because categories can
      // share one pool; the category filter only narrows what is reported
      const categoryTotals = this.buildCategoryTotals(
        categories,
        employees,
        balanceMap,
        requests,
        leaveBalance,
        year,
        carried,
      ).filter((total) => isSelectedCategory(total.leaveCategoryId));

      const employeeRows = employees.map((employee) =>
        this.toSummaryEmployee(
          employee,
          categories,
          balanceMap,
          requests,
          departmentMap,
          jobTitleMap,
          leaveBalance,
          year,
          carried,
        ),
      );
      const data = leaveCategoryId
        ? employeeRows.map((row) => this.narrowToCategory(row, leaveCategoryId))
        : employeeRows;
      const selectedPeriodRequests = periodRequests.filter((request) =>
        isSelectedCategory(request.leaveCategoryId),
      );

      const onLeaveEmployeeIds = new Set(
        requests
          .filter(
            (request) =>
              isSelectedCategory(request.leaveCategoryId) &&
              request.status === LeaveRequestStatus.APPROVED &&
              request.startDate <= now &&
              request.endDate >= now,
          )
          .map((request) => request.employeeId),
      );
      const countByStatus = (status: LeaveRequestStatus) =>
        selectedPeriodRequests.filter((request) => request.status === status)
          .length;

      // Leave taken: approved days that fall inside the window, up to today
      const usage = toLeaveDayUsage(
        selectedPeriodRequests.filter(
          (request) => request.status === LeaveRequestStatus.APPROVED,
        ),
        period.start,
        period.end,
      );

      return {
        duration,
        startDate: period.start.toISOString(),
        endDate: period.end.toISOString(),
        totalEmployees: employees.length,
        onLeave: onLeaveEmployeeIds.size,
        pendingRequests: countByStatus(LeaveRequestStatus.PENDING),
        approvedRequests: countByStatus(LeaveRequestStatus.APPROVED),
        rejectedRequests: countByStatus(LeaveRequestStatus.REJECTED),
        leaveUtilisationRate: this.toUtilisationRate(
          this.sumUsageDays(usage),
          data.reduce((sum, row) => sum + row.totals.entitledDays, 0),
        ),
        chart: this.buildLeaveChart(
          period,
          categories.filter((category) => isSelectedCategory(category.id)),
          usage,
        ),
        departmentUsage: this.buildDepartmentUsage(data, usage),
        categoryTotals,
        data,
        count: employees.length,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getSummary.name);
    }
  }

  async exportRequests(
    organizationId: string,
    query: ListLeaveRequestQueryDto,
  ): Promise<{ filename: string; content: string }> {
    try {
      const where = this.buildRequestWhere(
        organizationId,
        query,
        await MssContext.employeeIds(),
      );
      const requests = await this.leaveRequestRepository.findAll(where, {
        createdAt: -1,
      });

      const header = [
        'Employee',
        'Employee ID',
        'Email',
        'Department',
        'Leave type',
        'Duration',
        'Start date',
        'End date',
        'Note',
        'Requested on',
        'Status',
        'Reviewer',
        'Reviewed date',
        'Relief staff',
      ];

      const rows = requests.map((request) => [
        request.employee?.employeeName ?? '',
        request.employee?.employeeUniqueId ?? request.employeeId,
        request.employee?.email ?? '',
        request.employee?.department ?? '',
        request.leaveCategory?.label ?? '',
        String(request.durationDays ?? ''),
        this.formatDate(request.startDate) ?? '',
        this.formatDate(request.endDate) ?? '',
        request.note ?? '',
        this.formatDateTime(request.requestedAt ?? request.createdAt) ?? '',
        request.status,
        request.reviewedBy?.name ?? request.reviewedBy?.email ?? '',
        this.formatDateTime(request.reviewedAt) ?? '',
        request.reliefEmployee?.name ?? '',
      ]);

      const content = [header, ...rows]
        .map((row) => row.map((cell) => this.escapeCsv(cell)).join(','))
        .join('\r\n');

      return {
        filename: `leave-requests-${this.formatDate(new Date())}.csv`,
        content,
      };
    } catch (error: unknown) {
      this.handleError(error, this.exportRequests.name);
    }
  }

  async listMyRequests(
    organizationId: string,
    user: ICurrentUser,
    query: ListMyLeaveRequestsQueryDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const batch = query.batch ?? 1;
      const limit = query.limit ?? 10;
      const where = this.buildMyRequestWhere(organizationId, employeeId, query);

      const { items, total } = await this.leaveRequestRepository.paginatedQuery(
        where,
        { createdAt: -1 },
        batch,
        limit,
      );

      return {
        data: items.map((request) => this.toMyLeaveRequestView(request)),
        count: total,
        page: batch,
        limit,
      };
    } catch (error: unknown) {
      this.handleError(error, this.listMyRequests.name);
    }
  }

  async retrieveMyRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveLeaveRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const request = await this.findMyRequestOrFail(
        organizationId,
        employeeId,
        dto.leaveRequestId,
      );

      return this.toMyLeaveRequestView(request);
    } catch (error: unknown) {
      this.handleError(error, this.retrieveMyRequest.name);
    }
  }

  async createRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: CreateLeaveRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const employee = await this.findEmployeeForUser(organizationId, user);
      const settings = await this.getLeaveSettings(organizationId);
      this.assertEligible(employee, settings);
      const category = this.findCategoryOrFail(settings, dto.leaveCategoryId);
      const reliefEmployee = await this.findReliefEmployee(
        organizationId,
        employeeId,
        dto.reliefStaffId,
      );
      const { start, end } = this.assertDateRange(dto.startDate, dto.endDate);
      const durationDays = await this.resolveDurationDays(
        organizationId,
        start,
        end,
        dto.durationDays,
        settings,
      );

      await this.assertSufficientBalance(
        organizationId,
        employeeId,
        category,
        start,
        durationDays,
        settings,
      );
      const autoApproved =
        settings.autoApprovalEnabled &&
        settings.autoApprovedLeaveTypes.includes(category.id);

      const employeeSnapshot = await this.buildEmployeeSnapshot(
        organizationId,
        employee,
      );
      const created = await this.leaveRequestRepository.create({
        organizationId,
        employeeId,
        employee: employeeSnapshot,
        leaveCategoryId: category.id,
        leaveCategory: { id: category.id, label: category.label },
        startDate: start,
        endDate: end,
        durationDays,
        reliefEmployee,
        note: this.normaliseOptionalString(dto.note),
        attachmentUrls: dto.attachmentUrls ?? [],
        status: autoApproved
          ? LeaveRequestStatus.APPROVED
          : LeaveRequestStatus.PENDING,
        requestedAt: new Date(),
        reviewedBy: null,
        reviewedAt: autoApproved ? new Date() : null,
        reviewComment: null,
        rejectionReason: null,
      });

      if (autoApproved) {
        await this.notifyLeaveOutcome(
          organizationId,
          created,
          LeaveRequestStatus.APPROVED,
        );
      }

      return this.toMyLeaveRequestView(created);
    } catch (error: unknown) {
      this.handleError(error, this.createRequest.name);
    }
  }

  async updateMyRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateLeaveRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const request = await this.findMyRequestOrFail(
        organizationId,
        employeeId,
        dto.leaveRequestId,
      );
      this.assertEditable(request);

      const settings = await this.getLeaveSettings(organizationId);
      this.assertEligible(
        await this.findEmployeeForUser(organizationId, user),
        settings,
      );
      const category = this.findCategoryOrFail(settings, dto.leaveCategoryId);
      const reliefEmployee = await this.findReliefEmployee(
        organizationId,
        employeeId,
        dto.reliefStaffId,
      );
      const { start, end } = this.assertDateRange(dto.startDate, dto.endDate);
      const durationDays = await this.resolveDurationDays(
        organizationId,
        start,
        end,
        dto.durationDays,
        settings,
      );

      await this.assertSufficientBalance(
        organizationId,
        employeeId,
        category,
        start,
        durationDays,
        settings,
        String(request._id),
      );

      const updated = await this.leaveRequestRepository.updateById(
        String(request._id),
        {
          leaveCategoryId: category.id,
          leaveCategory: { id: category.id, label: category.label },
          startDate: start,
          endDate: end,
          durationDays,
          reliefEmployee,
          note: this.normaliseOptionalString(dto.note),
          attachmentUrls: dto.attachmentUrls ?? [],
        },
      );

      return this.toMyLeaveRequestView(updated ?? request);
    } catch (error: unknown) {
      this.handleError(error, this.updateMyRequest.name);
    }
  }

  async cancelMyRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: CancelLeaveRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const request = await this.findMyRequestOrFail(
        organizationId,
        employeeId,
        dto.leaveRequestId,
      );
      this.assertEditable(request);

      const updated = await this.leaveRequestRepository.updateById(
        String(request._id),
        {
          status: LeaveRequestStatus.CANCELLED,
          reviewedBy: null,
          reviewedAt: null,
          reviewComment: null,
          rejectionReason: null,
        },
      );

      return this.toMyLeaveRequestView(updated ?? request);
    } catch (error: unknown) {
      this.handleError(error, this.cancelMyRequest.name);
    }
  }

  async listLeaveCategories(organizationId: string) {
    try {
      const { categories } = await this.getLeaveSettings(organizationId);

      return categories.map((category) => ({
        id: category.id,
        label: category.label,
      }));
    } catch (error: unknown) {
      this.handleError(error, this.listLeaveCategories.name);
    }
  }

  async getMyLeaveSettings(organizationId: string) {
    try {
      const settings = await this.getLeaveSettings(organizationId);

      return {
        leaveCategories: settings.categories.map((category) => ({
          id: category.id,
          label: category.label,
        })),
        holidaysCountAsLeave: settings.holidaysCountAsLeave,
        employmentTypes: settings.employmentTypes,
        restrictedPeriods: settings.restrictedPeriods.map((period) => ({
          id: period.id,
          name: period.name,
          startDate: period.startDate ?? null,
          endDate: period.endDate ?? null,
          departmentCodes: period.departmentCodes ?? [],
        })),
        leaveBalance: settings.leaveBalance,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getMyLeaveSettings.name);
    }
  }

  async getMySummary(
    organizationId: string,
    user: ICurrentUser,
    query: MyLeaveSummaryQueryDto,
  ) {
    try {
      const employee = await this.findEmployeeForUser(organizationId, user);
      const employeeId = String(employee._id);
      const year = query.year ?? new Date().getFullYear();
      const yearStart = new Date(year, 0, 1);
      const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);
      const { categories, leaveBalance } =
        await this.getLeaveSettings(organizationId);

      await this.leaveBalanceRepository.upsertDefaults(
        organizationId,
        year,
        this.buildBalanceDefaults([employeeId], categories, leaveBalance),
      );

      const [balances, requests] = await Promise.all([
        this.leaveBalanceRepository.findForEmployeesYear(
          organizationId,
          [employeeId],
          year,
        ),
        this.leaveRequestRepository.findForSummary(
          organizationId,
          [employeeId],
          yearStart,
          yearEnd,
        ),
      ]);

      const balanceMap = new Map<string, LeaveBalanceDocument>();
      for (const balance of balances) {
        balanceMap.set(
          leaveBalanceKey(balance.employeeId, balance.leaveCategoryId),
          balance,
        );
      }

      const summary = this.toSummaryEmployee(
        employee,
        categories,
        balanceMap,
        requests,
        new Map(),
        new Map(),
        leaveBalance,
        year,
        await this.carriedOverDays(
          organizationId,
          [employeeId],
          year,
          requests,
        ),
      );

      const completedRequests = requests.filter(
        (request) =>
          request.status === LeaveRequestStatus.APPROVED &&
          request.endDate < this.startOfToday(),
      );

      return {
        year,
        ...summary,
        pendingRequests: requests.filter(
          (request) => request.status === LeaveRequestStatus.PENDING,
        ).length,
        approvedRequests: requests.filter(
          (request) => request.status === LeaveRequestStatus.APPROVED,
        ).length,
        rejectedRequests: requests.filter(
          (request) => request.status === LeaveRequestStatus.REJECTED,
        ).length,
        completedRequests: completedRequests.length,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getMySummary.name);
    }
  }

  private buildRequestWhere(
    organizationId: string,
    query: ListLeaveRequestQueryDto,
    reportIds: string[] | null = null,
  ): MongoFilter {
    const conditions: Record<string, unknown>[] = [{ organizationId }];

    // An MSS admin only sees their direct reports' requests.
    if (reportIds) {
      conditions.push({ employeeId: { $in: reportIds } });
    }

    if (query.status) {
      conditions.push({ status: query.status });
    }
    if (query.leaveCategoryId) {
      conditions.push({ leaveCategoryId: query.leaveCategoryId });
    }
    if (query.employeeId) {
      conditions.push({ employeeId: query.employeeId });
    }

    if (query.search?.trim()) {
      const search = this.escapeRegex(query.search.trim());
      conditions.push({
        $or: [
          { 'employee.employeeName': { $regex: search, $options: 'i' } },
          { 'employee.email': { $regex: search, $options: 'i' } },
          { 'employee.employeeUniqueId': { $regex: search, $options: 'i' } },
          { 'leaveCategory.label': { $regex: search, $options: 'i' } },
        ],
      });
    }

    const startDate = this.parseDate(query.startDate);
    const endDate = this.parseDate(query.endDate, true);
    if (startDate) {
      conditions.push({ endDate: { $gte: startDate } });
    }
    if (endDate) {
      conditions.push({ startDate: { $lte: endDate } });
    }

    return (
      conditions.length === 1 ? conditions[0] : { $and: conditions }
    ) as MongoFilter;
  }

  private async findRequestOrFail(
    organizationId: string,
    leaveRequestId: string,
  ): Promise<LeaveRequestDocument> {
    const request = await this.leaveRequestRepository.findById(
      organizationId,
      leaveRequestId,
    );

    if (!request) {
      AppResponse.error({
        message: 'Leave request not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    await MssContext.assertEmployee(
      (request as LeaveRequestDocument).employeeId,
    );

    return request as LeaveRequestDocument;
  }

  private buildMyRequestWhere(
    organizationId: string,
    employeeId: string,
    query: ListMyLeaveRequestsQueryDto,
  ): MongoFilter {
    const conditions: Record<string, unknown>[] = [
      { organizationId },
      { employeeId },
    ];

    if (query.status) {
      const mapped = this.mapViewStatus(query.status);
      conditions.push({ status: mapped.status });
      if (mapped.completed) {
        conditions.push({ endDate: { $lt: this.startOfToday() } });
      }
    }
    if (query.leaveCategoryId) {
      conditions.push({ leaveCategoryId: query.leaveCategoryId });
    }

    if (query.search?.trim()) {
      const search = this.escapeRegex(query.search.trim());
      conditions.push({
        $or: [
          { 'leaveCategory.label': { $regex: search, $options: 'i' } },
          { 'reliefEmployee.name': { $regex: search, $options: 'i' } },
          { note: { $regex: search, $options: 'i' } },
        ],
      });
    }

    const startDate = this.parseDate(query.startDate);
    const endDate = this.parseDate(query.endDate, true);
    if (startDate) {
      conditions.push({ endDate: { $gte: startDate } });
    }
    if (endDate) {
      conditions.push({ startDate: { $lte: endDate } });
    }

    return { $and: conditions } as MongoFilter;
  }

  private mapViewStatus(status: LeaveRequestViewStatus): {
    status: LeaveRequestStatus;
    completed: boolean;
  } {
    switch (status) {
      case LeaveRequestViewStatus.DENIED:
        return { status: LeaveRequestStatus.REJECTED, completed: false };
      case LeaveRequestViewStatus.COMPLETED:
        return { status: LeaveRequestStatus.APPROVED, completed: true };
      case LeaveRequestViewStatus.CANCELLED:
        return { status: LeaveRequestStatus.CANCELLED, completed: false };
      case LeaveRequestViewStatus.APPROVED:
        return { status: LeaveRequestStatus.APPROVED, completed: false };
      case LeaveRequestViewStatus.PENDING:
      default:
        return { status: LeaveRequestStatus.PENDING, completed: false };
    }
  }

  private async findMyRequestOrFail(
    organizationId: string,
    employeeId: string,
    leaveRequestId: string,
  ): Promise<LeaveRequestDocument> {
    const request = await this.findRequestOrFail(
      organizationId,
      leaveRequestId,
    );

    if (request.employeeId !== employeeId) {
      AppResponse.error({
        message: 'Leave request not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return request;
  }

  private async findEmployeeForUser(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<EmployeeDocument> {
    const employeeId = this.requireEmployeeId(user);
    const employee = await this.employeeRepository.findById(employeeId);

    if (!employee || String(employee.organizationId) !== organizationId) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return employee as EmployeeDocument;
  }

  private async getLeaveSettings(
    organizationId: string,
  ): Promise<LeaveSettings> {
    const organization = await this.organizationRepository.findOrg(
      { _id: organizationId },
      'leaveManagement leaveEntitlement',
    );

    return {
      categories: organization?.leaveManagement?.leaveCategories ?? [],
      holidaysCountAsLeave:
        organization?.leaveManagement?.holidaysCountAsLeave ?? false,
      autoApprovalEnabled:
        organization?.leaveManagement?.autoApprovalEnabled ?? false,
      autoApprovedLeaveTypes:
        organization?.leaveManagement?.autoApprovedLeaveTypes ?? [],
      employmentTypes: allowedLeaveEmploymentTypes(
        organization?.leaveEntitlement,
      ),
      restrictedPeriods:
        organization?.leaveEntitlement?.restrictedPeriods ?? [],
      leaveBalance:
        organization?.leaveEntitlement?.leaveBalance ?? DEFAULT_LEAVE_BALANCE,
    };
  }

  private findCategoryOrFail(
    settings: LeaveSettings,
    leaveCategoryId: string,
  ): LeaveCategory {
    const category = settings.categories.find(
      (item) => item.id === leaveCategoryId,
    );

    if (!category) {
      AppResponse.error({
        message: 'Leave category not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return category as LeaveCategory;
  }

  private assertDateRange(
    startDate: string,
    endDate: string,
  ): { start: Date; end: Date } {
    const start = this.parseDate(startDate);
    const end = this.parseDate(endDate, true);

    if (!start || !end || end < start) {
      AppResponse.error({
        message: 'End date must be on or after the start date',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return { start: start as Date, end: end as Date };
  }

  /**
   * @Responsibility: One employee's own balance across all categories for the
   * current year
   */
  async getEmployeeLeaveBalance(organizationId: string, employeeId: string) {
    const balances = await this.getCurrentLeaveBalances(organizationId, [
      employeeId,
    ]);

    return balances.get(employeeId);
  }

  /** Each employee's own balance across all categories for the current year */
  private async getCurrentLeaveBalances(
    organizationId: string,
    employeeIds: string[],
  ) {
    if (employeeIds.length === 0) {
      return new Map<string, LeaveSummaryEmployee['totals']>();
    }

    const year = new Date().getFullYear();
    const [{ categories, leaveBalance }, balances, requests] =
      await Promise.all([
        this.getLeaveSettings(organizationId),
        this.leaveBalanceRepository.findForEmployeesYear(
          organizationId,
          employeeIds,
          year,
        ),
        this.leaveRequestRepository.findForSummary(
          organizationId,
          employeeIds,
          new Date(year, 0, 1),
          new Date(year, 11, 31, 23, 59, 59, 999),
        ),
      ]);
    const balanceMap = new Map(
      balances.map((balance) => [
        leaveBalanceKey(balance.employeeId, balance.leaveCategoryId),
        balance,
      ]),
    );

    const carried = await this.carriedOverDays(
      organizationId,
      employeeIds,
      year,
      requests,
    );

    return new Map(
      employeeIds.map((employeeId) => [
        employeeId,
        buildEmployeeLeaveBalances(
          employeeId,
          categories,
          balanceMap,
          requests,
          leaveBalance,
          { year, carriedOverDays: carried.get(employeeId) },
        ).totals,
      ]),
    );
  }

  private assertEligible(
    employee: EmployeeDocument,
    settings: LeaveSettings,
  ): void {
    if (!isEligibleForLeave(employee, settings.employmentTypes)) {
      AppResponse.error({
        message: 'Your employment type is not eligible for leave',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /**
   * The days a request deducts, counted here from its dates and the
   * organization's weekend/holiday setting. The client's figure is only used
   * to ask for a half day less.
   */
  private async resolveDurationDays(
    organizationId: string,
    start: Date,
    end: Date,
    requestedDays: number,
    settings: LeaveSettings,
  ): Promise<number> {
    let holidays = new Set<string>();
    if (!settings.holidaysCountAsLeave) {
      // A day either side: events are stored as instants in their own offset.
      const events = await this.calendarEventRepository.findAll(
        {
          organizationId,
          category: CalendarEventCategory.HOLIDAY,
          startDateTime: { $lte: new Date(end.getTime() + 86_400_000) },
        },
        { startDateTime: 1 },
      );
      holidays = holidayDateKeys(events, start, end);
    }

    const days = countLeaveDays(
      start,
      end,
      settings.holidaysCountAsLeave,
      holidays,
    );
    if (days === 0) {
      AppResponse.error({
        message: 'The selected dates contain only weekends or public holidays',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return requestedDays === days - 0.5 ? requestedDays : days;
  }

  private async assertSufficientBalance(
    organizationId: string,
    employeeId: string,
    category: LeaveCategory,
    start: Date,
    requestedDays: number,
    settings: LeaveSettings,
    excludedRequestId?: string,
  ): Promise<void> {
    const year = start.getFullYear();
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);
    const { categories, leaveBalance } = settings;

    await this.leaveBalanceRepository.upsertDefaults(
      organizationId,
      year,
      this.buildBalanceDefaults([employeeId], [category], leaveBalance),
    );

    const [balances, found, carryovers] = await Promise.all([
      this.leaveBalanceRepository.findForEmployeesYear(
        organizationId,
        [employeeId],
        year,
      ),
      this.leaveRequestRepository.findForSummary(
        organizationId,
        [employeeId],
        yearStart,
        yearEnd,
      ),
      this.leaveCarryoverService.forEmployees(
        organizationId,
        [employeeId],
        year,
      ),
    ]);
    const requests = found.filter(
      (request) =>
        String(request._id) !== excludedRequestId &&
        new Date(request.startDate).getFullYear() === year,
    );
    // Carried days can only pay for leave taken before they expire, so they
    // are measured with this request included.
    const carryover = carryovers.get(employeeId) ?? NO_CARRYOVER;
    const carriedOverDays = carryover.expiresAt
      ? usableCarryover(
          carryover,
          [
            ...requests,
            {
              startDate: start,
              durationDays: requestedDays,
              status: LeaveRequestStatus.PENDING,
            },
          ] as LeaveRequestDocument[],
          new Date(carryover.expiresAt.getTime() + 1),
        )
      : carryover.days;

    const { totals } = buildEmployeeLeaveBalances(
      employeeId,
      categories,
      new Map(
        balances.map((balance) => [
          leaveBalanceKey(employeeId, balance.leaveCategoryId),
          balance,
        ]),
      ),
      requests,
      leaveBalance,
      { carriedOverDays },
    );

    if (requestedDays > totals.remainingDays) {
      AppResponse.error({
        message: `Insufficient ${category.label} balance`,
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  private assertEditable(request: LeaveRequestDocument): void {
    if (request.status !== LeaveRequestStatus.PENDING) {
      AppResponse.error({
        message: 'Only pending leave requests can be edited or cancelled',
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  private requireEmployeeId(user: ICurrentUser): string {
    if (!user.employeeId) {
      AppResponse.error({
        message: 'Employee id is required for leave requests',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return user.employeeId as string;
  }

  /** The colleague covering the leave, as they are now; null when none was chosen. */
  private async findReliefEmployee(
    organizationId: string,
    requesterId: string,
    reliefStaffId?: string | null,
  ): Promise<LeaveReliefSnapshot | null> {
    if (!reliefStaffId) return null;

    if (reliefStaffId.toLowerCase() === requesterId.toLowerCase()) {
      AppResponse.error({
        message: 'You cannot be your own relief staff.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const relief = await this.employeeRepository.findById(reliefStaffId);
    if (!relief || String(relief.organizationId) !== organizationId) {
      AppResponse.error({
        message: 'Relief staff not found.',
        status: HttpStatus.NOT_FOUND,
      });
    }

    const employee = relief as EmployeeDocument;
    // Someone on leave today is still employed and may be back in time.
    if (
      employee.status !== EmployeeStatus.ACTIVE &&
      employee.status !== EmployeeStatus.ON_LEAVE
    ) {
      AppResponse.error({
        message: 'Relief staff must be an active employee.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return {
      id: String(employee._id),
      name: this.getEmployeeName(employee),
      firstName: employee.firstName ?? null,
      lastName: employee.lastName ?? null,
      email: employee.email ?? null,
      avatarUrl: employee.avatarUrl ?? null,
      employeeId: employee.employeeId ?? null,
      departmentCode: employee.departmentCode ?? null,
      jobTitleCode: employee.jobTitleCode ?? null,
    };
  }

  private toReliefStaffView(relief?: LeaveReliefSnapshot | null) {
    return relief
      ? {
          _id: relief.id,
          firstName: relief.firstName ?? null,
          lastName: relief.lastName ?? null,
          email: relief.email ?? null,
          avatarUrl: relief.avatarUrl ?? null,
          employeeId: relief.employeeId ?? null,
          departmentCode: relief.departmentCode ?? null,
          jobTitleCode: relief.jobTitleCode ?? null,
        }
      : null;
  }

  private async buildEmployeeSnapshot(
    organizationId: string,
    employee: EmployeeDocument,
  ) {
    const [departments, jobTitles] = await Promise.all([
      this.organizationDepartmentRepository.findByOrganization(
        organizationId,
        'code name',
      ),
      this.jobTitleRepository.findByOrganization(organizationId, 'code name'),
    ]);
    const departmentMap = new Map(
      departments.map((department) => [department.code, department.name]),
    );
    const jobTitleMap = new Map(
      jobTitles.map((jobTitle) => [jobTitle.code, jobTitle.name]),
    );

    return {
      employeeId: String(employee._id),
      employeeUniqueId: employee.employeeId ?? null,
      employeeName: this.getEmployeeName(employee),
      email: employee.email,
      avatarUrl: employee.avatarUrl ?? null,
      jobTitle: employee.jobTitleCode
        ? (jobTitleMap.get(employee.jobTitleCode) ?? null)
        : null,
      departmentCode: employee.departmentCode ?? null,
      department: employee.departmentCode
        ? (departmentMap.get(employee.departmentCode) ?? null)
        : null,
    };
  }

  private toMyLeaveRequestView(request: LeaveRequestDocument) {
    const base = this.toLeaveRequestView(request);

    return {
      ...base,
      leaveRequestId: base.id,
      employeeId: request.employeeId,
      leaveType: request.leaveCategory?.label ?? null,
      status: this.toViewStatus(request),
      duration: this.formatDuration(request.durationDays),
      requestedOn: this.formatDate(request.requestedAt ?? request.createdAt),
      attachments: base.attachmentUrls,
    };
  }

  private toViewStatus(request: LeaveRequestDocument): LeaveRequestViewStatus {
    if (request.status === LeaveRequestStatus.REJECTED) {
      return LeaveRequestViewStatus.DENIED;
    }
    if (
      request.status === LeaveRequestStatus.APPROVED &&
      request.endDate < this.startOfToday()
    ) {
      return LeaveRequestViewStatus.COMPLETED;
    }
    if (request.status === LeaveRequestStatus.APPROVED) {
      return LeaveRequestViewStatus.APPROVED;
    }
    if (request.status === LeaveRequestStatus.CANCELLED) {
      return LeaveRequestViewStatus.CANCELLED;
    }
    return LeaveRequestViewStatus.PENDING;
  }

  private startOfToday(): Date {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), today.getDate());
  }

  private formatDuration(days: number): string {
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }

  private assertPending(request: LeaveRequestDocument): void {
    if (request.status !== LeaveRequestStatus.PENDING) {
      AppResponse.error({
        message: 'Only pending leave requests can be reviewed',
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  private async resolveReviewer(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<{ userId: string; email: string; name: string | null }> {
    let name: string | null = null;

    if (user.employeeId) {
      const employee = await this.employeeRepository.findById(user.employeeId);
      if (employee && employee.organizationId === organizationId) {
        name = this.getEmployeeName(employee);
      }
    }

    // An admin with no employee record is named from their user account.
    if (!name) {
      // A failed name lookup must never block the decision.
      const admin = await this.userRepository
        ?.findUser(
          { _id: user.adminUserId ?? user.userId },
          'firstName lastName',
        )
        .catch(() => null);
      name =
        [admin?.firstName, admin?.lastName].filter(Boolean).join(' ') ||
        user.email ||
        null;
    }

    return {
      userId: user.userId,
      email: user.email,
      name,
    };
  }

  private filterEmployees(
    employees: EmployeeDocument[],
    query: LeaveSummaryQueryDto,
  ): EmployeeDocument[] {
    const search = query.search?.trim().toLowerCase();
    const departmentCode = query.departmentCode?.trim();

    return employees
      .filter(
        (employee) =>
          employee.status !== EmployeeStatus.DRAFT &&
          employee.status !== EmployeeStatus.PENDING,
      )
      .filter(
        (employee) =>
          !departmentCode || employee.departmentCode === departmentCode,
      )
      .filter((employee) => {
        if (!search) return true;
        return [
          this.getEmployeeName(employee),
          employee.email,
          employee.employeeId,
          employee.employeeUniqueId,
          employee.departmentCode,
        ].some((value) => value?.toLowerCase().includes(search));
      })
      .sort((a, b) =>
        this.getEmployeeName(a).localeCompare(this.getEmployeeName(b)),
      );
  }

  private buildBalanceDefaults(
    employeeIds: string[],
    categories: LeaveCategory[],
    leaveBalance: number,
  ): LeaveBalanceDefault[] {
    const defaults: LeaveBalanceDefault[] = [];
    for (const employeeId of employeeIds) {
      for (const category of categories) {
        defaults.push({
          employeeId,
          leaveCategoryId: category.id,
          entitledDays: leaveBalance,
        });
      }
    }
    return defaults;
  }

  private buildCategoryTotals(
    categories: LeaveCategory[],
    employees: EmployeeDocument[],
    balanceMap: Map<string, LeaveBalanceDocument>,
    requests: LeaveRequestDocument[],
    leaveBalance: number,
    year: number,
    carried: Map<string, number>,
  ): LeaveCategoryTotals[] {
    const employeeRows = employees.map(
      (employee) =>
        buildEmployeeLeaveBalances(
          String(employee._id),
          categories,
          balanceMap,
          requests,
          leaveBalance,
          { year, carriedOverDays: carried.get(String(employee._id)) },
        ).leaveBalances,
    );

    return categories.map((category, index) => {
      const total = (pick: (row: LeaveTypeBalance) => number) =>
        roundDays(
          employeeRows.reduce((sum, rows) => sum + pick(rows[index]), 0),
        );

      return {
        leaveCategoryId: category.id,
        label: category.label,
        entitledDays: total(
          (row) => row.entitledDays + row.carriedOverDays + row.adjustmentDays,
        ),
        usedDays: total((row) => row.usedDays),
        pendingDays: total((row) => row.pendingDays),
        remainingDays: total((row) => row.remainingDays),
      };
    });
  }

  private sumUsageDays(usage: LeaveDayUsage[]): number {
    return usage.reduce((sum, item) => sum + item.days, 0);
  }

  /** A leave counts once in every bucket that any of its days fall in */
  private countLeaves(usage: LeaveDayUsage[]): number {
    return new Set(usage.map((item) => item.requestId)).size;
  }

  private narrowToCategory(
    employee: LeaveSummaryEmployee,
    leaveCategoryId: string,
  ): LeaveSummaryEmployee {
    const leaveBalances = employee.leaveBalances.filter(
      (row) => row.leaveCategoryId === leaveCategoryId,
    );
    const total = (pick: (row: LeaveTypeBalance) => number) =>
      roundDays(leaveBalances.reduce((sum, row) => sum + pick(row), 0));

    return {
      ...employee,
      leaveBalances,
      totals: {
        entitledDays: total(
          (row) => row.entitledDays + row.carriedOverDays + row.adjustmentDays,
        ),
        usedDays: total((row) => row.usedDays),
        pendingDays: total((row) => row.pendingDays),
        remainingDays: employee.totals.remainingDays,
      },
    };
  }

  private toUtilisationRate(usedDays: number, entitledDays: number): number {
    return entitledDays > 0 ? roundDays((usedDays / entitledDays) * 100) : 0;
  }

  private buildLeaveChart(
    period: LeaveUsagePeriod,
    categories: LeaveCategory[],
    usage: LeaveDayUsage[],
  ) {
    return period.buckets.map((bucket) => {
      const bucketUsage = usage.filter(
        (item) => item.date >= bucket.start && item.date <= bucket.end,
      );
      // Every configured category is present, plus any since removed
      const categoryIds = new Set([
        ...categories.map((category) => category.id),
        ...bucketUsage.map((item) => item.leaveCategoryId),
      ]);

      return {
        date: bucket.start.toISOString(),
        total: this.countLeaves(bucketUsage),
        leaveCategories: Object.fromEntries(
          [...categoryIds].map((id) => [
            id,
            this.countLeaves(
              bucketUsage.filter((item) => item.leaveCategoryId === id),
            ),
          ]),
        ),
      };
    });
  }

  private buildDepartmentUsage(
    employees: LeaveSummaryEmployee[],
    usage: LeaveDayUsage[],
  ) {
    const groups = new Map<string | null, LeaveSummaryEmployee[]>();
    for (const employee of employees) {
      const members = groups.get(employee.departmentCode) ?? [];
      members.push(employee);
      groups.set(employee.departmentCode, members);
    }

    return [...groups.entries()]
      .map(([departmentCode, members]) => {
        const memberIds = new Set(members.map((member) => member.employeeId));
        const departmentUsage = usage.filter((item) =>
          memberIds.has(item.employeeId),
        );
        const entitledDays = members.reduce(
          (sum, member) => sum + member.totals.entitledDays,
          0,
        );

        return {
          departmentCode,
          department: members[0].department ?? departmentCode ?? 'Unspecified',
          totalEmployees: members.length,
          // A count of leaves, like the chart; the rate is measured in days
          usedDays: this.countLeaves(departmentUsage),
          entitledDays: roundDays(entitledDays),
          utilisationRate: this.toUtilisationRate(
            this.sumUsageDays(departmentUsage),
            entitledDays,
          ),
        };
      })
      .sort((a, b) => b.usedDays - a.usedDays);
  }

  private toSummaryEmployee(
    employee: EmployeeDocument,
    categories: LeaveCategory[],
    balanceMap: Map<string, LeaveBalanceDocument>,
    requests: LeaveRequestDocument[],
    departmentMap: Map<string, string>,
    jobTitleMap: Map<string, string>,
    leaveBalance: number,
    year: number,
    carried: Map<string, number>,
  ): LeaveSummaryEmployee {
    const employeeId = String(employee._id);

    const { leaveBalances, totals } = buildEmployeeLeaveBalances(
      employeeId,
      categories,
      balanceMap,
      requests,
      leaveBalance,
      { year, carriedOverDays: carried.get(employeeId) },
    );

    return {
      employeeId,
      employeeUniqueId: employee.employeeId ?? null,
      employeeName: this.getEmployeeName(employee),
      email: employee.email,
      avatarUrl: employee.avatarUrl ?? null,
      jobTitle: employee.jobTitleCode
        ? (jobTitleMap.get(employee.jobTitleCode) ?? null)
        : null,
      departmentCode: employee.departmentCode ?? null,
      department: employee.departmentCode
        ? (departmentMap.get(employee.departmentCode) ?? null)
        : null,
      status: employee.status,
      leaveBalances,
      totals,
    };
  }

  private toLeaveRequestView(
    request: LeaveRequestDocument,
    avatars: Map<string, string | null> = new Map(),
  ) {
    return {
      id: String(request._id),
      status: request.status,
      employee: {
        employeeId: request.employeeId,
        employeeUniqueId: request.employee?.employeeUniqueId ?? null,
        employeeName: request.employee?.employeeName ?? null,
        email: request.employee?.email ?? null,
        avatarUrl: request.employee?.avatarUrl ?? null,
        jobTitle: request.employee?.jobTitle ?? null,
        departmentCode: request.employee?.departmentCode ?? null,
        department: request.employee?.department ?? null,
      },
      leaveCategory: {
        id: request.leaveCategoryId,
        label: request.leaveCategory?.label ?? null,
      },
      startDate: this.formatDate(request.startDate),
      endDate: this.formatDate(request.endDate),
      durationDays: request.durationDays,
      reliefStaff: this.toReliefStaffView(request.reliefEmployee),
      note: request.note ?? null,
      attachmentUrls: request.attachmentUrls ?? [],
      requestedAt: this.formatDateTime(
        request.requestedAt ?? request.createdAt,
      ),
      reviewedBy: request.reviewedBy
        ? {
            userId: request.reviewedBy.userId,
            email: request.reviewedBy.email,
            name: request.reviewedBy.name ?? null,
            avatarUrl: avatars.get(request.reviewedBy.userId) ?? null,
          }
        : null,
      reviewedAt: this.formatDateTime(request.reviewedAt),
      reviewComment: request.reviewComment ?? null,
      rejectionReason: request.rejectionReason ?? null,
      createdAt: this.formatDateTime(request.createdAt),
      updatedAt: this.formatDateTime(request.updatedAt),
    };
  }

  /**
   * @Responsibility: Notify the employee who requested leave about a leave
   * decision.
   *
   * @param organizationId - The organization id
   * @param request - The leave request
   * @param status - The resulting status
   * @param user - The acting user
   * @returns {Promise<void>}
   */
  private async notifyLeaveOutcome(
    organizationId: string,
    request: LeaveRequestDocument,
    status: LeaveRequestStatus,
    user?: ICurrentUser,
  ): Promise<void> {
    const employeeName = request.employee?.employeeName ?? request.employeeId;
    const label = request.leaveCategory?.label ?? 'leave';
    const isApproved = status === LeaveRequestStatus.APPROVED;

    await this.notificationService.dispatch({
      organizationId,
      type: isApproved
        ? NotificationType.LEAVE_REQUEST_APPROVED
        : NotificationType.LEAVE_REQUEST_REJECTED,
      subjectEmployeeId: request.employeeId,
      category: NotificationCategory.LEAVE,
      message: `${employeeName}'s ${label} leave request was ${isApproved ? 'approved' : 'rejected'}`,
      createdByUserId: user?.userId ?? request.employeeId,
      createdByEmail: user?.email ?? request.employee?.email ?? '',
      actor: {
        id: request.employeeId,
        name: request.employee?.employeeName ?? null,
        avatarUrl: request.employee?.avatarUrl ?? null,
      },
      entity: {
        type: NotificationEntityType.LEAVE_REQUEST,
        id: String(request._id),
      },
      action: {
        type: NotificationActionType.VIEW,
        resolution: NotificationResolution.RESOLVED,
      },
      metadata: {
        status,
        comment: request.reviewComment ?? null,
        rejectionReason: request.rejectionReason ?? null,
      },
      recipientEmails: request.employee?.email ? [request.employee.email] : [],
      // Only the employee who asked; the decision shows on the dashboard feed.
      includeAdmins: false,
      excludeUserIds: user ? [user.userId] : [],
    });
  }

  private getEmployeeName(employee: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  }): string {
    return (
      `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
      employee.email ||
      'Unknown employee'
    );
  }

  private normaliseOptionalString(value?: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private parseDate(value?: string, endOfDay = false): Date | null {
    if (!value) {
      return null;
    }

    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) {
      return null;
    }

    return endOfDay
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day);
  }

  private formatDate(value?: Date | null): string | null {
    if (!value) {
      return null;
    }

    const date = new Date(value);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private formatDateTime(value?: Date | null): string | null {
    return value ? new Date(value).toISOString() : null;
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private escapeCsv(value: string): string {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  private handleError(error: unknown, method: string): never {
    const err = error as Error & { location?: string };
    err.location = `LeaveService.${method}`;
    AppResponse.error(err);
    throw error;
  }
}
