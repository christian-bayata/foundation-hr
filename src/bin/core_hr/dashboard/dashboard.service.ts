import { Inject, Injectable } from '@nestjs/common';
import { MssContext } from '../../../common/mss/mss-context';
import { QueryFilter } from 'mongoose';
import { AppResponse } from '../../../common/response/app-response';
import {
  EmployeeDocument,
  EmployeeOnboardingStep,
} from '../employee/entity/employee.schema';
import { EmployeeStatus } from '../employee/enum/employee.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { OnboardingStatus } from '../onboarding/enum/onboarding-status.enum';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { EmployeeChangeRepository } from '../employee/repository/employee-change.repository';
import { toChangeActivity } from '../employee/employee-change.utility';
import { ActivityLogRepository } from '../../generic/activity-log/activity-log.repository';
import { RequestRecordRepository } from '../request/repository/request-record.repository';
import { toRequestActivities } from './request-activity.utility';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { avatarsByUserId, namesByUserId } from '../../generic/auth/avatar.utility';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';
import {
  DashboardEmployeeDistributionQueryDto,
  DashboardOnboardingProgressQueryDto,
  DashboardRecentActivitiesQueryDto,
  DashboardSummaryQueryDto,
} from './dto/dashboard.dto';
import {
  DashboardActivity,
  DashboardActivityEmployee,
  DashboardEmployeeDistribution,
  DashboardMetric,
  DashboardOnboardingItem,
  DashboardOnboardingProgress,
  DashboardRecentActivities,
  DashboardSummary,
} from './interface/dashboard.interface';
import {
  DashboardActivityType,
  DashboardDistributionDimension,
  DashboardInterval,
  DashboardMetricKey,
} from './enum/dashboard.enum';
import {
  addDays,
  buildDayBuckets,
  buildMonthBuckets,
  daysBetween,
  endOfDay,
  endOfMonth,
  formatDate,
  formatDateTime,
  getEmployeeName,
  getOnboardingStatus,
  humanize,
  percent,
  resolveStepDueDate,
  safeChange,
  startOfDay,
  startOfMonth,
  toDate,
} from './dashboard.utility';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import { RequestRepository } from '../request/repository/request.repository';
import { ExitTrackingRepository } from '../offboarding/repository/exit-tracking.repository';
import { LeaveRequestStatus } from '../leave/enum/leave.enum';
import { LeaveRequestDocument } from '../leave/entity/leave-request.schema';
import { EmployeeRequestDocument } from '../request/entity/request.schema';
import { ExitTrackingDocument } from '../offboarding/entity/exit-tracking.schema';
import { EmployeeRequestStatus } from '../request/enum/request.enum';

const DEFAULT_ONBOARDING_LIMIT = 5;
const DEFAULT_ACTIVITY_LIMIT = 10;
const DEFAULT_ACTIVITY_DAYS = 90;

type EmployeeWithTimestamps = EmployeeDocument & {
  createdAt?: Date;
  updatedAt?: Date;
};

interface OnboardingRecord extends DashboardOnboardingItem {
  status: OnboardingStatus;
  employmentDateValue: Date | null;
  dueDateValue: Date | null;
  sortPriority: number;
}

/** The Triggered by entry for activities nobody triggered. */
const SYSTEM_ACTOR_ID = 'system';

@Injectable()
export class DashboardService {
  constructor(
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(LeaveRequestRepository)
    private readonly leaveRequestRepository: LeaveRequestRepository,
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(ExitTrackingRepository)
    private readonly exitTrackingRepository: ExitTrackingRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(EmployeeChangeRepository)
    private readonly employeeChangeRepository: EmployeeChangeRepository,
    @Inject(ActivityLogRepository)
    private readonly activityLogRepository: ActivityLogRepository,
    @Inject(RequestRecordRepository)
    private readonly requestRecordRepository: RequestRecordRepository,
  ) {}

  async getSummary(
    organizationId: string,
    query: DashboardSummaryQueryDto = {},
  ): Promise<DashboardSummary> {
    try {
      const interval = query.interval ?? DashboardInterval.TWELVE_MONTHS;
      const now = new Date();
      const {
        currentStart,
        previousStart,
        previousEnd,
        bucketCount,
        isMonthly,
      } = this.getIntervalBounds(interval, now);

      const mssFilter = await MssContext.employeeFilter();
      const [employees, leaveRequests, exitRequests] = await Promise.all([
        this.employeeRepository
          .findByOrganization(
            organizationId,
            'firstName lastName email employeeId avatarUrl employmentDate status departmentCode jobTitleCode createdAt updatedAt',
          )
          .then((list) => MssContext.filterEmployees(list)),
        this.leaveRequestRepository.findAll(
          {
            organizationId,
            ...mssFilter,
            status: LeaveRequestStatus.APPROVED,
            startDate: { $lte: endOfMonth(now) },
            endDate: { $gte: currentStart },
          } as QueryFilter<LeaveRequestDocument>,
          { startDate: 1 },
        ),
        this.requestRepository.findAll(
          {
            organizationId,
            ...mssFilter,
            requestType: RequestType.EMPLOYEE_TERMINATION,
          } as QueryFilter<EmployeeRequestDocument>,
          { createdAt: -1 },
        ),
      ]);

      const requestIds = exitRequests.map((request) => String(request._id));
      const trackings = await this.exitTrackingRepository.findByRequestIds(
        organizationId,
        requestIds,
      );
      const trackingMap = new Map(
        trackings.map((tracking) => [tracking.requestId, tracking]),
      );
      const exitDateByEmployeeId = this.buildExitDateMap(
        exitRequests,
        trackingMap,
      );

      const currentHeadcount = this.countHeadcountAt(
        employees as EmployeeWithTimestamps[],
        exitDateByEmployeeId,
        now,
      );
      const previousHeadcount = this.countHeadcountAt(
        employees as EmployeeWithTimestamps[],
        exitDateByEmployeeId,
        previousEnd,
      );
      const currentLeave = this.countLeaveOn(leaveRequests, now);
      const previousLeave = this.countLeaveOn(leaveRequests, previousEnd);
      const currentNewHires = this.countNewHires(
        employees as EmployeeWithTimestamps[],
        currentStart,
        now,
      );
      const previousNewHires = this.countNewHires(
        employees as EmployeeWithTimestamps[],
        previousStart,
        previousEnd,
      );
      const currentExits = this.countExits(
        exitRequests,
        trackingMap,
        currentStart,
        now,
      );
      const previousExits = this.countExits(
        exitRequests,
        trackingMap,
        previousStart,
        previousEnd,
      );

      const metrics: DashboardMetric[] = [
        this.toMetric(
          DashboardMetricKey.TOTAL_EMPLOYEES,
          'Total employees',
          currentHeadcount,
          previousHeadcount,
        ),
        this.toMetric(
          DashboardMetricKey.LEAVE,
          'Leave',
          currentLeave,
          previousLeave,
        ),
        this.toMetric(
          DashboardMetricKey.NEW_HIRES,
          'New hires',
          currentNewHires,
          previousNewHires,
        ),
        this.toMetric(
          DashboardMetricKey.EXITS,
          'Exits',
          currentExits,
          previousExits,
        ),
      ];

      const trendBuckets = isMonthly
        ? buildMonthBuckets(currentStart, now)
        : buildDayBuckets(currentStart, now);

      const trend = trendBuckets.map((bucket) => {
        const [year, month, day] = bucket.key.split(/-|\//).map(Number);
        const bucketStart = isMonthly
          ? new Date(year, month - 1, 1)
          : new Date(year, month - 1, day);
        const bucketEnd = isMonthly
          ? year === now.getFullYear() && month - 1 === now.getMonth()
            ? now
            : endOfMonth(bucketStart)
          : bucketStart.getDate() === now.getDate() &&
              bucketStart.getMonth() === now.getMonth() &&
              bucketStart.getFullYear() === now.getFullYear()
            ? now
            : endOfDay(bucketStart);

        return {
          ...bucket,
          headcount: this.countHeadcountAt(
            employees as EmployeeWithTimestamps[],
            exitDateByEmployeeId,
            bucketEnd,
          ),
          newHires: this.countNewHires(
            employees as EmployeeWithTimestamps[],
            bucketStart,
            bucketEnd,
          ),
          exits: this.countExits(
            exitRequests,
            trackingMap,
            bucketStart,
            bucketEnd,
          ),
          approvedLeaveRequests: this.countLeaveRequestsInRange(
            leaveRequests,
            bucketStart,
            bucketEnd,
          ),
        };
      });

      return {
        generatedAt: new Date().toISOString(),
        period: {
          startDate: formatDate(currentStart) as string,
          endDate: formatDate(now) as string,
        },
        rangeMonths: bucketCount,
        hasData: employees.some(
          (employee) => employee.status !== EmployeeStatus.DRAFT,
        ),
        metrics,
        trend,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getSummary.name);
    }
  }

  async getOnboardingProgress(
    organizationId: string,
    query: DashboardOnboardingProgressQueryDto = {},
  ): Promise<DashboardOnboardingProgress> {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? DEFAULT_ONBOARDING_LIMIT;

      const [employees, jobTitles, departments] = await Promise.all([
        this.employeeRepository
          .findByOrganization(
            organizationId,
            'firstName lastName email employeeId avatarUrl employmentDate status departmentCode jobTitleCode employeeOnboardingSteps createdAt updatedAt',
          )
          .then((list) => MssContext.filterEmployees(list)),
        this.jobTitleRepository.findByOrganization(organizationId, 'code name'),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
      ]);

      const jobTitleByCode = new Map(
        jobTitles.map((jobTitle) => [jobTitle.code, jobTitle.name]),
      );
      const departmentMap = new Map(
        departments.map((department) => [department.code, department.name]),
      );

      const records = employees
        .map((employee) => {
          const steps = employee.employeeOnboardingSteps ?? [];

          if (steps.length === 0) {
            return null;
          }

          const totalSteps = steps.length;
          const completedSteps = steps.filter(
            (step) => step.isCompleted,
          ).length;
          const progress = Math.round((completedSteps / totalSteps) * 100);
          const status = getOnboardingStatus(
            steps,
            employee.employmentDate,
            progress,
          );
          const dueDateValue = this.resolveOnboardingDueDate(
            steps,
            employee.employmentDate,
          );

          return {
            employeeId: String(employee._id),
            employeeUniqueId: employee.employeeId ?? null,
            employeeName: getEmployeeName(employee),
            email: employee.email,
            avatarUrl: employee.avatarUrl ?? null,
            departmentCode: employee.departmentCode ?? null,
            department: employee.departmentCode
              ? (departmentMap.get(employee.departmentCode) ??
                employee.departmentCode)
              : null,
            jobTitle: employee.jobTitleCode
              ? (jobTitleByCode.get(employee.jobTitleCode) ??
                employee.jobTitleCode)
              : null,
            employmentDate: formatDate(employee.employmentDate),
            status,
            progress,
            completedSteps,
            totalSteps,
            dueDate: formatDate(dueDateValue),
            daysUntilDue: dueDateValue
              ? daysBetween(new Date(), dueDateValue)
              : null,
            isOverdue: status === OnboardingStatus.OVERDUE,
            employmentDateValue: employee.employmentDate ?? null,
            dueDateValue,
            sortPriority: this.onboardingSortPriority(status),
          } satisfies OnboardingRecord;
        })
        .filter((record): record is OnboardingRecord => record !== null);

      const summary = {
        total: records.length,
        draft: records.filter(
          (record) => record.status === OnboardingStatus.DRAFT,
        ).length,
        incomplete: records.filter(
          (record) => record.status === OnboardingStatus.INCOMPLETE,
        ).length,
        overdue: records.filter(
          (record) => record.status === OnboardingStatus.OVERDUE,
        ).length,
        onboarded: records.filter(
          (record) => record.status === OnboardingStatus.ONBOARDED,
        ).length,
        completionRate: percent(
          records.filter(
            (record) => record.status === OnboardingStatus.ONBOARDED,
          ).length,
          records.length,
        ),
      };

      const filtered = records
        .filter((record) =>
          query.status
            ? record.status === query.status
            : record.status !== OnboardingStatus.ONBOARDED,
        )
        .sort((a, b) => {
          if (a.sortPriority !== b.sortPriority) {
            return a.sortPriority - b.sortPriority;
          }

          const aTime = a.dueDateValue?.getTime() ?? Number.MAX_SAFE_INTEGER;
          const bTime = b.dueDateValue?.getTime() ?? Number.MAX_SAFE_INTEGER;
          return aTime - bTime;
        });
      const start = (batch - 1) * limit;

      return {
        generatedAt: new Date().toISOString(),
        hasData: records.length > 0,
        summary,
        data: filtered
          .slice(start, start + limit)
          .map(
            ({ employmentDateValue, dueDateValue, sortPriority, ...item }) => {
              void employmentDateValue;
              void dueDateValue;
              void sortPriority;
              return item;
            },
          ),
        count: filtered.length,
        page: batch,
        limit,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getOnboardingProgress.name);
    }
  }

  async getEmployeeDistribution(
    organizationId: string,
    query: DashboardEmployeeDistributionQueryDto = {},
  ): Promise<DashboardEmployeeDistribution> {
    try {
      const dimension =
        query.dimension ?? DashboardDistributionDimension.DEPARTMENT;
      const [employees, departments] = await Promise.all([
        this.employeeRepository
          .findByOrganization(
            organizationId,
            'firstName lastName email employeeId avatarUrl employmentDate status departmentCode jobTitleCode employeeType jobType workMode location createdAt updatedAt',
          )
          .then((list) => MssContext.filterEmployees(list)),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
      ]);
      const departmentMap = new Map(
        departments.map((department) => [department.code, department.name]),
      );
      const workforce = employees.filter((employee) =>
        this.isCurrentWorkforce(employee.status),
      );
      const counts = new Map<
        string,
        { key: string; label: string; count: number }
      >();

      // Seed every department so zero-count departments are still returned
      if (dimension === DashboardDistributionDimension.DEPARTMENT) {
        for (const department of departments) {
          counts.set(department.code, {
            key: department.code,
            label: department.name,
            count: 0,
          });
        }
      }

      for (const employee of workforce) {
        const item = this.getDistributionValue(
          employee,
          dimension,
          departmentMap,
        );
        const existing = counts.get(item.key);

        if (existing) {
          existing.count += 1;
        } else {
          counts.set(item.key, { ...item, count: 1 });
        }
      }

      const total = workforce.length;
      const data = Array.from(counts.values())
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .map((item) => ({
          ...item,
          percentage: percent(item.count, total),
        }));

      return {
        generatedAt: new Date().toISOString(),
        hasData: total > 0,
        dimension,
        total,
        data,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getEmployeeDistribution.name);
    }
  }

  async getRecentActivities(
    organizationId: string,
    query: DashboardRecentActivitiesQueryDto = {},
  ): Promise<DashboardRecentActivities> {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? DEFAULT_ACTIVITY_LIMIT;
      const days = query.days ?? DEFAULT_ACTIVITY_DAYS;
      const now = new Date();
      const windowStart = addDays(startOfDay(now), -(days - 1));

      const events = await this.collectActivities(organizationId, windowStart);
      const filtered = events
        .filter((event) => !query.type || event.type === query.type)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const start = (batch - 1) * limit;

      return {
        generatedAt: new Date().toISOString(),
        hasData: filtered.length > 0,
        data: filtered.slice(start, start + limit),
        count: filtered.length,
        page: batch,
        limit,
        hasMore: start + limit < filtered.length,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getRecentActivities.name);
    }
  }

  /**
   * Every activity of one employee, from the beginning. Filters combine:
   * `search` matches the title and description, `type` is an activity type,
   * `actorUserId` is who triggered it and `date` is a YYYY-MM-DD day (UTC).
   * `actors` lists everyone who triggered any of the employee's activities, so
   * the "Triggered by" options do not shrink as filters are picked.
   */
  async getEmployeeActivities(
    organizationId: string,
    employeeId: string,
    query: {
      batch?: number;
      limit?: number;
      search?: string;
      type?: string;
      actorUserId?: string;
      date?: string;
    } = {},
  ): Promise<DashboardRecentActivities> {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? DEFAULT_ACTIVITY_LIMIT;
      const events = await this.collectActivities(
        organizationId,
        new Date(0),
        employeeId,
      );

      const actors = new Map<string, string>();
      for (const event of events) {
        if (event.actor?.userId && !actors.has(event.actor.userId)) {
          actors.set(event.actor.userId, event.actor.name ?? 'Unknown user');
        }
      }
      const hasSystemEvents = events.some((event) => !event.actor);

      const term = query.search?.trim().toLowerCase();
      const filtered = events
        .filter((event) => !query.type || event.type === query.type)
        .filter((event) =>
          !query.actorUserId
            ? true
            : query.actorUserId === SYSTEM_ACTOR_ID
              ? !event.actor
              : event.actor?.userId === query.actorUserId,
        )
        .filter(
          (event) => !query.date || event.occurredAt.startsWith(query.date),
        )
        .filter(
          (event) =>
            !term ||
            event.title.toLowerCase().includes(term) ||
            event.description.toLowerCase().includes(term),
        )
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const start = (batch - 1) * limit;

      return {
        generatedAt: new Date().toISOString(),
        hasData: filtered.length > 0,
        data: filtered.slice(start, start + limit),
        // System first, when something happened without a person, then the people.
        actors: [
          ...(hasSystemEvents
            ? [{ userId: SYSTEM_ACTOR_ID, name: 'System' }]
            : []),
          ...[...actors.entries()]
            .map(([userId, name]) => ({ userId, name }))
            .sort((a, b) =>
              a.name.localeCompare(b.name, undefined, {
                sensitivity: 'base',
              }),
            ),
        ],
        count: filtered.length,
        page: batch,
        limit,
        hasMore: start + limit < filtered.length,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getEmployeeActivities.name);
    }
  }

  /** Every activity since a moment, unfiltered and unsorted; for one employee when given. */
  private async collectActivities(
    organizationId: string,
    windowStart: Date,
    employeeId?: string,
  ): Promise<DashboardActivity[]> {
    const now = new Date();
      const mssFilter = await MssContext.employeeFilter();
      const [
        employees,
        leaveRequests,
        exitRequests,
        departments,
        jobTitles,
        changes,
        logs,
        requestRecords,
      ] = await Promise.all([
          this.employeeRepository
            .findByOrganization(
              organizationId,
              'firstName lastName email employeeId avatarUrl employmentDate status departmentCode jobTitleCode employeeOnboardingSteps createdAt updatedAt',
            )
            .then((list) => MssContext.filterEmployees(list))
            .then((list) =>
              employeeId
                ? list.filter((item) => String(item._id) === employeeId)
                : list,
            ),
          this.leaveRequestRepository.findAll(
            {
              organizationId,
              ...mssFilter,
              ...(employeeId ? { employeeId } : {}),
              updatedAt: { $gte: windowStart },
            } as QueryFilter<LeaveRequestDocument>,
            { updatedAt: -1 },
          ),
          this.requestRepository.findAll(
            {
              organizationId,
              ...mssFilter,
              requestType: RequestType.EMPLOYEE_TERMINATION,
              ...(employeeId ? { employeeId } : {}),
              updatedAt: { $gte: windowStart },
            } as QueryFilter<EmployeeRequestDocument>,
            { updatedAt: -1 },
          ),
          this.organizationDepartmentRepository.findByOrganization(
            organizationId,
            'code name',
          ),
          this.jobTitleRepository.findByOrganization(
            organizationId,
            'code name',
          ),
          this.employeeChangeRepository.findSince(
            organizationId,
            windowStart,
            employeeId,
          ),
          this.activityLogRepository.findSince(
            organizationId,
            windowStart,
            employeeId,
          ),
          this.requestRecordRepository.findWithActivitySince(
            organizationId,
            windowStart,
            employeeId,
          ),
        ]);

      const requestIds = exitRequests.map((request) => String(request._id));
      const trackings = await this.exitTrackingRepository.findByRequestIds(
        organizationId,
        requestIds,
      );
      const trackingMap = new Map(
        trackings.map((tracking) => [tracking.requestId, tracking]),
      );
      const departmentMap = new Map(
        departments.map((department) => [department.code, department.name]),
      );
      const jobTitleByCode = new Map(
        jobTitles.map((jobTitle) => [jobTitle.code, jobTitle.name]),
      );
      const events: DashboardActivity[] = [];
      const actorAvatars = await avatarsByUserId(
        this.userRepository,
        this.employeeRepository,
        [
          ...leaveRequests.map((request) => request.reviewedBy?.userId),
          ...exitRequests.map((request) => request.createdBy?.userId),
          ...trackings.map((tracking) => tracking.completedByUserId),
          ...changes.map((change) => change.actor?.userId),
          ...logs.map((log) => log.actor?.userId),
          ...requestRecords.flatMap((record) =>
            (record.activity ?? []).map((entry) => entry.actor?.userId),
          ),
        ],
      );
      // An exit completed by "someone@company.com" shows the person's name.
      const actorNames = await namesByUserId(
        this.userRepository,
        trackings.map((tracking) => tracking.completedByUserId),
      );

      // Role, promotion and salary changes are logged as they happen, with the
      // names as they were then.
      const employeeViews = new Map(
        (employees as EmployeeWithTimestamps[]).map((employee) => [
          String(employee._id),
          this.toActivityEmployee(employee, departmentMap, jobTitleByCode),
        ]),
      );
      for (const change of changes) {
        const employeeView = employeeViews.get(change.employeeId);
        if (!employeeView) continue;
        events.push(
          toChangeActivity(
            change,
            employeeView,
            (userId) => actorAvatars.get(userId) ?? null,
          ) as DashboardActivity,
        );
      }

      for (const employee of employees as EmployeeWithTimestamps[]) {
        const createdAt = toDate(employee.createdAt);
        const employeeView = this.toActivityEmployee(
          employee,
          departmentMap,
          jobTitleByCode,
        );

        if (createdAt && this.isWithin(createdAt, windowStart, now)) {
          events.push({
            id: `employee:${String(employee._id)}:added`,
            type: DashboardActivityType.EMPLOYEE_ADDED,
            action: 'created',
            title: 'New employee added',
            description: `${employeeView.employeeName} was added to the organization`,
            occurredAt: formatDateTime(createdAt) as string,
            actor: null,
            employee: employeeView,
          });
        }

        for (const step of employee.employeeOnboardingSteps ?? []) {
          const completedAt = toDate(step.completedAt);

          if (!completedAt || !this.isWithin(completedAt, windowStart, now)) {
            continue;
          }

          events.push({
            id: `onboarding:${String(employee._id)}:${step.stepId}:completed`,
            type: DashboardActivityType.ONBOARDING_STEP_COMPLETED,
            action: 'completed',
            title: 'Onboarding step completed',
            description: `${step.stepName} completed for ${employeeView.employeeName}`,
            occurredAt: formatDateTime(completedAt) as string,
            actor: null,
            employee: employeeView,
          });
        }
      }

      for (const request of leaveRequests) {
        const employee = this.toActivityEmployeeFromSnapshot(
          request.employee,
          departmentMap,
        );
        const requestedAt = toDate(request.requestedAt ?? request.createdAt);

        if (requestedAt && this.isWithin(requestedAt, windowStart, now)) {
          events.push({
            id: `leave:${String(request._id)}:requested`,
            type: DashboardActivityType.LEAVE_REQUESTED,
            action: 'requested',
            title: 'Leave requested',
            description: `${employee?.employeeName ?? 'An employee'} requested ${request.leaveCategory?.label ?? 'leave'}`,
            occurredAt: formatDateTime(requestedAt) as string,
            actor: null,
            employee,
          });
        }

        const reviewedAt = toDate(request.reviewedAt);

        if (
          reviewedAt &&
          this.isWithin(reviewedAt, windowStart, now) &&
          (request.status === LeaveRequestStatus.APPROVED ||
            request.status === LeaveRequestStatus.REJECTED)
        ) {
          events.push({
            id: `leave:${String(request._id)}:${request.status}`,
            type: DashboardActivityType.LEAVE_REVIEWED,
            action: request.status,
            title:
              request.status === LeaveRequestStatus.APPROVED
                ? 'Leave approved'
                : 'Leave rejected',
            description: `${employee?.employeeName ?? 'An employee'}'s leave request was ${request.status}`,
            occurredAt: formatDateTime(reviewedAt) as string,
            actor: request.reviewedBy
              ? {
                  userId: request.reviewedBy.userId,
                  name: request.reviewedBy.name,
                  avatarUrl:
                    actorAvatars.get(request.reviewedBy.userId) ?? null,
                }
              : null,
            employee,
          });
        }
      }

      for (const request of exitRequests) {
        const employee = this.toActivityEmployeeFromSnapshot(
          request.employee,
          departmentMap,
        );
        const requestedAt = toDate(request.submittedAt ?? request.createdAt);

        if (requestedAt && this.isWithin(requestedAt, windowStart, now)) {
          events.push({
            id: `exit:${String(request._id)}:requested`,
            type: DashboardActivityType.EXIT_REQUESTED,
            action: 'requested',
            title: 'Exit requested',
            description: `${employee?.employeeName ?? 'An employee'} submitted an exit request`,
            occurredAt: formatDateTime(requestedAt) as string,
            actor: request.createdBy
              ? {
                  userId: request.createdBy.userId,
                  name: request.createdBy.name,
                  avatarUrl:
                    actorAvatars.get(request.createdBy.userId) ?? null,
                }
              : null,
            employee,
          });
        }

        const tracking = trackingMap.get(String(request._id));
        const completedAt = toDate(tracking?.completedAt);

        if (!completedAt || !this.isWithin(completedAt, windowStart, now)) {
          continue;
        }

        events.push({
          id: `exit:${String(request._id)}:completed`,
          type: DashboardActivityType.EXIT_COMPLETED,
          action: 'completed',
          title: 'Exit completed',
          description: `${employee?.employeeName ?? 'An employee'}'s exit process was completed`,
          occurredAt: formatDateTime(completedAt) as string,
          actor: tracking?.completedByName
            ? {
                userId: tracking.completedByUserId ?? '',
                name:
                  actorNames.get(tracking.completedByUserId ?? '') ??
                  (tracking.completedByName.includes('@')
                    ? null
                    : tracking.completedByName),
                avatarUrl:
                  actorAvatars.get(tracking.completedByUserId ?? '') ?? null,
              }
            : null,
          employee,
        });
      }

      for (const log of logs) {
        const live = employeeViews.get(log.employeeId);
        // A cancelled onboarding deletes the employee, so the log keeps a copy.
        const view =
          live ??
          ((await MssContext.scope()) || !log.employee
            ? null
            : this.toActivityEmployeeFromLog(
                log.employee,
                departmentMap,
                jobTitleByCode,
              ));
        if (!view) continue;
        events.push({
          id: `${log.type}:${String(log._id)}:${log.action}`,
          type: log.type,
          action: log.action,
          title: log.title,
          description: log.description,
          occurredAt: new Date(log.createdAt as Date).toISOString(),
          actor: log.actor
            ? {
                userId: log.actor.userId,
                name: log.actor.name ?? null,
                avatarUrl: actorAvatars.get(log.actor.userId) ?? null,
              }
            : null,
          employee: view,
        });
      }

      for (const record of requestRecords) {
        const view = record.employee
          ? employeeViews.get(record.employee.employeeId)
          : undefined;
        if (!view) continue;
        events.push(
          ...toRequestActivities(
            record,
            view,
            windowStart,
            now,
            (userId) => actorAvatars.get(userId) ?? null,
          ),
        );
      }

      // An actor is never shown without a name.
      const unnamed = events.filter(
        (event) => event.actor && !event.actor.name,
      );
      if (unnamed.length > 0) {
        const found = await namesByUserId(
          this.userRepository,
          unnamed.map((event) => event.actor?.userId),
        );
        for (const event of unnamed) {
          event.actor!.name =
            found.get(event.actor!.userId) ?? 'Unknown user';
        }
      }

      return events;
  }

  private getIntervalBounds(
    interval: DashboardInterval,
    now: Date,
  ): {
    currentStart: Date;
    previousStart: Date;
    previousEnd: Date;
    bucketCount: number;
    isMonthly: boolean;
  } {
    const isMonthly = interval === DashboardInterval.TWELVE_MONTHS;
    const bucketCount = isMonthly ? 12 : Number(interval.split('_')[0]);

    const currentStart = isMonthly
      ? startOfMonth(this.shiftMonthClamped(now, -(bucketCount - 1)))
      : startOfDay(addDays(now, -(bucketCount - 1)));

    let previousStart: Date;
    let previousEnd: Date;

    if (isMonthly) {
      const monthBeforeCurrent = this.shiftMonthClamped(currentStart, -1);
      previousEnd = endOfDay(monthBeforeCurrent);
      previousStart = startOfMonth(
        this.shiftMonthClamped(monthBeforeCurrent, -(bucketCount - 1)),
      );
    } else {
      previousEnd = endOfDay(addDays(startOfDay(currentStart), -1));
      previousStart = startOfDay(addDays(previousEnd, -(bucketCount - 1)));
    }

    return {
      currentStart,
      previousStart,
      previousEnd,
      bucketCount,
      isMonthly,
    };
  }

  private toMetric(
    key: DashboardMetricKey,
    label: string,
    value: number,
    previousValue: number,
  ): DashboardMetric {
    return {
      key,
      label,
      value,
      previousValue,
      ...safeChange(value, previousValue),
      comparisonLabel: 'vs last month',
    };
  }

  private shiftMonthClamped(value: Date, delta: number): Date {
    const date = new Date(value);
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + delta);
    const lastDay = new Date(
      date.getFullYear(),
      date.getMonth() + 1,
      0,
    ).getDate();
    date.setDate(Math.min(day, lastDay));
    return date;
  }

  private isCurrentWorkforce(status: EmployeeStatus): boolean {
    return (
      status !== EmployeeStatus.DRAFT && status !== EmployeeStatus.TERMINATED
    );
  }

  private countHeadcountAt(
    employees: EmployeeWithTimestamps[],
    exitDates: Map<string, Date>,
    date: Date,
  ): number {
    const cutoff = endOfDay(date);

    return employees.filter((employee) => {
      if (employee.status === EmployeeStatus.DRAFT) {
        return false;
      }

      // A pending employee has not started yet; they count from creation.
      const start = toDate(
        employee.status === EmployeeStatus.PENDING
          ? employee.createdAt
          : (employee.employmentDate ?? employee.createdAt),
      );

      if (!start || start.getTime() > cutoff.getTime()) {
        return false;
      }

      const exitDate =
        exitDates.get(String(employee._id)) ??
        (employee.status === EmployeeStatus.TERMINATED
          ? toDate(employee.updatedAt ?? employee.createdAt)
          : null);

      return !exitDate || exitDate.getTime() > cutoff.getTime();
    }).length;
  }

  private countNewHires(
    employees: EmployeeWithTimestamps[],
    start: Date,
    end: Date,
  ): number {
    const from = startOfDay(start).getTime();
    const to = endOfDay(end).getTime();

    return employees.filter((employee) => {
      if (employee.status === EmployeeStatus.DRAFT) {
        return false;
      }

      const employmentDate = toDate(
        employee.status === EmployeeStatus.PENDING
          ? employee.createdAt
          : employee.employmentDate,
      );
      return (
        employmentDate != null &&
        employmentDate.getTime() >= from &&
        employmentDate.getTime() <= to
      );
    }).length;
  }

  private countLeaveOn(requests: LeaveRequestDocument[], date: Date): number {
    const dayStart = startOfDay(date).getTime();
    const dayEnd = endOfDay(date).getTime();
    const employeeIds = new Set<string>();

    for (const request of requests) {
      if (request.status !== LeaveRequestStatus.APPROVED) {
        continue;
      }

      const start = toDate(request.startDate);
      const end = toDate(request.endDate);

      if (
        start &&
        end &&
        start.getTime() <= dayEnd &&
        end.getTime() >= dayStart
      ) {
        employeeIds.add(String(request.employeeId));
      }
    }

    return employeeIds.size;
  }

  private countLeaveRequestsInRange(
    requests: LeaveRequestDocument[],
    start: Date,
    end: Date,
  ): number {
    const from = startOfDay(start).getTime();
    const to = endOfDay(end).getTime();

    return requests.filter((request) => {
      const requestStart = toDate(request.startDate);
      return (
        request.status === LeaveRequestStatus.APPROVED &&
        requestStart != null &&
        requestStart.getTime() >= from &&
        requestStart.getTime() <= to
      );
    }).length;
  }

  private countExits(
    requests: EmployeeRequestDocument[],
    trackingMap: Map<string, ExitTrackingDocument>,
    start: Date,
    end: Date,
  ): number {
    const from = startOfDay(start).getTime();
    const to = endOfDay(end).getTime();

    return requests.filter((request) => {
      const exitDate = this.resolveExitDate(
        request,
        trackingMap.get(String(request._id)),
      );

      return (
        exitDate != null &&
        exitDate.getTime() >= from &&
        exitDate.getTime() <= to
      );
    }).length;
  }

  private buildExitDateMap(
    requests: EmployeeRequestDocument[],
    trackingMap: Map<string, ExitTrackingDocument>,
  ): Map<string, Date> {
    const map = new Map<string, Date>();

    for (const request of requests) {
      const exitDate = this.resolveExitDate(
        request,
        trackingMap.get(String(request._id)),
      );

      if (!exitDate) {
        continue;
      }

      const key = String(request.employeeId);
      const existing = map.get(key);

      if (!existing || exitDate.getTime() > existing.getTime()) {
        map.set(key, exitDate);
      }
    }

    return map;
  }

  private resolveExitDate(
    request: EmployeeRequestDocument,
    tracking?: ExitTrackingDocument | null,
  ): Date | null {
    if (
      request.status === EmployeeRequestStatus.CANCELLED ||
      request.status === EmployeeRequestStatus.REJECTED
    ) {
      return null;
    }

    const lastWorkingDay = this.getLastWorkingDay(request);

    return (
      this.parseDateValue(lastWorkingDay) ??
      toDate(tracking?.completedAt) ??
      null
    );
  }

  private getLastWorkingDay(request: EmployeeRequestDocument): string | null {
    const details = (request.details ?? {}) as Record<string, unknown>;
    const terminationDate = details.terminationDate;

    if (typeof terminationDate === 'string' && terminationDate.trim()) {
      return terminationDate.trim();
    }

    return formatDate(request.effectiveDate);
  }

  private parseDateValue(value?: string | null): Date | null {
    if (!value) {
      return null;
    }

    const [year, month, day] = value.split('-').map(Number);

    if (!year || !month || !day) {
      return null;
    }

    return new Date(year, month - 1, day, 0, 0, 0, 0);
  }

  private resolveOnboardingDueDate(
    steps: EmployeeOnboardingStep[],
    employmentDate?: Date | null,
  ): Date | null {
    const dueDates = steps
      .filter(
        (
          step,
        ): step is EmployeeOnboardingStep & {
          dueDate: NonNullable<EmployeeOnboardingStep['dueDate']>;
        } => !step.isCompleted && step.dueDate != null,
      )
      .map((step) => resolveStepDueDate(employmentDate, step.dueDate))
      .filter((date): date is Date => date !== null)
      .sort((a, b) => a.getTime() - b.getTime());

    return dueDates[0] ?? null;
  }

  private onboardingSortPriority(status: OnboardingStatus): number {
    switch (status) {
      case OnboardingStatus.OVERDUE:
        return 0;
      case OnboardingStatus.INCOMPLETE:
        return 1;
      case OnboardingStatus.DRAFT:
        return 2;
      case OnboardingStatus.ONBOARDED:
        return 3;
      default:
        return 4;
    }
  }

  private getDistributionValue(
    employee: EmployeeDocument,
    dimension: DashboardDistributionDimension,
    departmentMap: Map<string, string>,
  ): { key: string; label: string } {
    switch (dimension) {
      case DashboardDistributionDimension.STATUS:
        return {
          key: employee.status,
          label: humanize(employee.status),
        };
      case DashboardDistributionDimension.EMPLOYMENT_TYPE:
        return {
          key: employee.employeeType ?? 'unspecified',
          label: employee.employeeType
            ? humanize(employee.employeeType)
            : 'Unspecified',
        };
      case DashboardDistributionDimension.JOB_TYPE:
        return {
          key: employee.jobType ?? 'unspecified',
          label: employee.jobType ? humanize(employee.jobType) : 'Unspecified',
        };
      case DashboardDistributionDimension.WORK_MODE:
        return {
          key: employee.workMode ?? 'unspecified',
          label: employee.workMode
            ? humanize(employee.workMode)
            : 'Unspecified',
        };
      case DashboardDistributionDimension.LOCATION:
        return {
          key: employee.location?.trim() || 'unspecified',
          label: employee.location?.trim() || 'Unspecified',
        };
      case DashboardDistributionDimension.DEPARTMENT:
      default: {
        const code = employee.departmentCode?.trim();

        return {
          key: code || 'unassigned',
          label: code ? (departmentMap.get(code) ?? code) : 'Unassigned',
        };
      }
    }
  }

  private toActivityEmployee(
    employee: EmployeeDocument,
    departmentMap: Map<string, string>,
    jobTitleByCode: Map<string, string>,
  ): DashboardActivityEmployee {
    return {
      employeeId: String(employee._id),
      employeeUniqueId: employee.employeeId ?? null,
      employeeName: getEmployeeName(employee),
      avatarUrl: employee.avatarUrl ?? null,
      department: employee.departmentCode
        ? (departmentMap.get(employee.departmentCode) ??
          employee.departmentCode)
        : null,
      jobTitle: employee.jobTitleCode
        ? (jobTitleByCode.get(employee.jobTitleCode) ?? employee.jobTitleCode)
        : null,
    };
  }

  private toActivityEmployeeFromLog(
    employee: {
      employeeId: string;
      employeeName: string;
      employeeUniqueId: string | null;
      avatarUrl: string | null;
      departmentCode: string | null;
      jobTitleCode: string | null;
    },
    departmentMap: Map<string, string>,
    jobTitleByCode: Map<string, string>,
  ): DashboardActivityEmployee {
    return {
      employeeId: employee.employeeId,
      employeeUniqueId: employee.employeeUniqueId ?? null,
      employeeName: employee.employeeName,
      avatarUrl: employee.avatarUrl ?? null,
      department: employee.departmentCode
        ? (departmentMap.get(employee.departmentCode) ??
          employee.departmentCode)
        : null,
      jobTitle: employee.jobTitleCode
        ? (jobTitleByCode.get(employee.jobTitleCode) ?? employee.jobTitleCode)
        : null,
    };
  }

  private toActivityEmployeeFromSnapshot(
    employee:
      EmployeeRequestDocument['employee'] | LeaveRequestDocument['employee'],
    departmentMap: Map<string, string>,
  ): DashboardActivityEmployee | null {
    if (!employee) {
      return null;
    }

    const departmentCode = employee.departmentCode ?? null;
    const department =
      employee.department ??
      (departmentCode
        ? (departmentMap.get(departmentCode) ?? departmentCode)
        : null);

    return {
      employeeId: employee.employeeId,
      employeeUniqueId: employee.employeeUniqueId ?? null,
      employeeName:
        employee.employeeName ||
        ('email' in employee ? employee.email : null) ||
        'Unknown employee',
      avatarUrl: employee.avatarUrl ?? null,
      department,
      jobTitle: employee.jobTitle ?? null,
    };
  }

  private isWithin(value: Date, start: Date, end: Date): boolean {
    return (
      value.getTime() >= start.getTime() && value.getTime() <= end.getTime()
    );
  }

  private handleError(error: unknown, method: string): never {
    const err = error as Error & { location?: string };
    err.location = `DashboardService.${method}`;
    AppResponse.error(err);
    throw error;
  }
}
