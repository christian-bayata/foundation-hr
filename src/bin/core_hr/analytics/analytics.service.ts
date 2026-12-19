import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { MssContext } from '../../../common/mss/mss-context';
import { QueryFilter } from 'mongoose';
import { AppResponse } from '../../../common/response/app-response';
import {
  EmployeeDocument,
  EmployeeOnboardingStep,
} from '../employee/entity/employee.schema';
import { EmployeeStatus } from '../employee/enum/employee.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { LeaveRequestStatus } from '../leave/enum/leave.enum';
import { LeaveBalanceRepository } from '../leave/repository/leave-balance.repository';
import { LeaveCarryoverService } from '../leave/leave-carryover.service';
import {
  NO_CARRYOVER,
  usableCarryover,
} from '../leave/util/leave-carryover.util';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import {
  buildEmployeeLeaveBalances,
  DEFAULT_LEAVE_BALANCE,
  leaveBalanceKey,
  roundDays,
} from '../leave/util/leave-balance.util';
import { LeaveDayUsage, toLeaveDayUsage } from '../leave/util/leave-usage.util';
import { ExitTrackingDocument } from '../offboarding/entity/exit-tracking.schema';
import { ExitRequestStatus } from '../offboarding/enum/offboarding.enum';
import { ExitTrackingRepository } from '../offboarding/repository/exit-tracking.repository';
import { LeaveCategory } from '../organization/entity/organization.schema';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { EmployeeRequestDocument } from '../request/entity/request.schema';
import { EmployeeRequestStatus } from '../request/enum/request.enum';
import { RequestRepository } from '../request/repository/request.repository';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import {
  EmployeeAnalysisQueryDto,
  LeaveAnalysisQueryDto,
  OffboardingAnalysisQueryDto,
  OnboardingAnalysisQueryDto,
} from './dto/analytics.dto';
import {
  AnalyticsMonthBucket,
  AnalyticsOverview,
  AnalyticsOverviewSection,
  AnalyticsPeriod,
} from './interface/analytics.interface';
import {
  AGE_GROUPS,
  AnalyticsSection,
  ANALYTICS_SECTION_LABELS,
  GENDER_LABELS,
  JOB_TYPE_LABELS,
  RELIGION_LABELS,
} from './enum/analytics.enum';

const MAX_MONTH_BUCKETS = 36;
const TOP_LEAVE_UTILISERS = 6;
const TOP_EXIT_REASONS = 6;

interface DateRange extends AnalyticsPeriod {
  start: Date;
  end: Date;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(LeaveRequestRepository)
    private readonly leaveRequestRepository: LeaveRequestRepository,
    @Inject(LeaveBalanceRepository)
    private readonly leaveBalanceRepository: LeaveBalanceRepository,
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(ExitTrackingRepository)
    private readonly exitTrackingRepository: ExitTrackingRepository,
    @Inject(SettingsDomainOrganisationService)
    private readonly settingsDomainOrganisationService: SettingsDomainOrganisationService,
    @Inject(LeaveCarryoverService)
    private readonly leaveCarryoverService: LeaveCarryoverService,
  ) {}

  /**
   * @Responsibility: Build the Report & Analysis overview. Each section reports
   * whether it has data yet so the UI can render its empty state per section.
   */
  async getOverview(organizationId: string): Promise<AnalyticsOverview> {
    try {
      const year = new Date().getFullYear();
      const yearStart = new Date(year, 0, 1);
      const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

      const employees = await MssContext.filterEmployees(
        await this.employeeRepository.findByOrganization(
          organizationId,
          'employeeOnboardingSteps createdAt updatedAt',
        ),
      );
      const mssFilter = await MssContext.employeeFilter();

      const [leaveCount, exitCount, latestLeave, latestExit] =
        await Promise.all([
          this.leaveRequestRepository.count({
            organizationId,
            ...mssFilter,
            startDate: { $lte: yearEnd },
            endDate: { $gte: yearStart },
          }),
          this.requestRepository.count({
            organizationId,
            ...mssFilter,
            requestType: RequestType.EMPLOYEE_TERMINATION,
          }),
          this.leaveRequestRepository.findAll(
            { organizationId, ...mssFilter },
            { createdAt: -1 },
            1,
          ),
          this.requestRepository.findAll(
            {
              organizationId,
              ...mssFilter,
              requestType: RequestType.EMPLOYEE_TERMINATION,
            },
            { createdAt: -1 },
            1,
          ),
        ]);

      const onboardingCount = employees.filter(
        (employee) => (employee.employeeOnboardingSteps ?? []).length > 0,
      ).length;

      const employeeLastActivity = this.maxDate(
        employees
          .map((employee) => {
            const timestamps = employee as EmployeeDocument & {
              createdAt?: Date;
              updatedAt?: Date;
            };
            return timestamps.updatedAt ?? timestamps.createdAt;
          })
          .filter((value): value is Date => value != null),
      );

      const onboardingLastActivity = this.maxDate(
        employees.flatMap((employee) =>
          (employee.employeeOnboardingSteps ?? []).flatMap((step) =>
            [step.startedAt, step.completedAt].filter(
              (value): value is Date => value != null,
            ),
          ),
        ),
      );

      const sections: AnalyticsOverviewSection[] = [
        this.toOverviewSection(
          AnalyticsSection.EMPLOYEE,
          employees.length,
          employeeLastActivity,
        ),
        this.toOverviewSection(
          AnalyticsSection.ONBOARDING,
          onboardingCount,
          onboardingLastActivity,
        ),
        this.toOverviewSection(
          AnalyticsSection.LEAVE,
          leaveCount,
          latestLeave[0]?.createdAt ?? null,
        ),
        this.toOverviewSection(
          AnalyticsSection.OFFBOARDING,
          exitCount,
          latestExit[0]?.createdAt ?? null,
        ),
      ];

      return {
        generatedAt: new Date().toISOString(),
        hasData: sections.some((section) => section.available),
        sections,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getOverview.name);
    }
  }

  /**
   * @Responsibility: Chart data for the current (active or on leave) workforce:
   * gender, 12 month headcount, religion, job type and age group. Every filter
   * applies to every chart.
   */
  async getEmployeeAnalysis(
    organizationId: string,
    query: EmployeeAnalysisQueryDto,
  ) {
    try {
      const matching = this.filterEmployeeAnalysis(
        await MssContext.filterEmployees(
          await this.employeeRepository.findByOrganization(organizationId),
        ),
        query,
      );
      const { current, former } = this.splitWorkforce(matching);
      const exitDates = await this.findExitDates(organizationId, former);

      const range = this.resolveLastTwelveMonths();

      return {
        period: { startDate: range.startDate, endDate: range.endDate },
        totalEmployees: current.length,
        statusTotals: this.toStatusTotals(matching),
        genderDistribution: this.toDistribution(
          current,
          GENDER_LABELS,
          (employee) => employee.personalDetails?.sex,
        ).map(({ value, ...item }) => ({ gender: value, ...item })),
        employmentTrend: this.buildHeadcountTrend(
          this.buildMonthBuckets(range.start, range.end),
          current,
          former,
          exitDates,
        ),
        workforceDiversity: this.toDistribution(
          current,
          RELIGION_LABELS,
          (employee) => employee.personalDetails?.religion,
        ).map(({ value, ...item }) => ({ religion: value, ...item })),
        employmentType: this.toDistribution(
          current,
          JOB_TYPE_LABELS,
          (employee) => employee.jobType,
        ).map(({ value, ...item }) => ({ jobType: value, ...item })),
        ageGroups: this.toAgeGroups(current),
      };
    } catch (error: unknown) {
      this.handleError(error, this.getEmployeeAnalysis.name);
    }
  }

  /**
   * @Responsibility: Onboarding report built from the organisation's current
   * workflow: employees per current step, 12 months of step completions,
   * average time to complete each step and onboardings by department. Every
   * filter applies to every section.
   */
  async getOnboardingAnalysis(
    organizationId: string,
    query: OnboardingAnalysisQueryDto,
  ) {
    try {
      const [workflow, employees, departments] = await Promise.all([
        this.settingsDomainOrganisationService.getEmployeeWorkflow(
          organizationId,
        ),
        this.employeeRepository
          .findByOrganization(organizationId)
          .then((list) => MssContext.filterEmployees(list)),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
      ]);
      const workflowSteps = workflow.onboarding;

      const records = this.filterEmployeeAnalysis(employees, query)
        .filter(
          (employee) => (employee.employeeOnboardingSteps ?? []).length > 0,
        )
        .map((employee) => {
          const steps = employee.employeeOnboardingSteps;
          return {
            employee,
            startedAt: this.minDate(
              steps.flatMap((step) =>
                step.startedAt ? [new Date(step.startedAt)] : [],
              ),
            ),
            steps: steps.map((step) => ({
              workflowStepId: this.findWorkflowStepId(workflowSteps, step),
              isCompleted: step.isCompleted,
              completedAt:
                step.isCompleted && step.completedAt
                  ? new Date(step.completedAt)
                  : null,
            })),
          };
        });

      const currentStepIds = records
        .filter(
          (record) => record.employee.status !== EmployeeStatus.TERMINATED,
        )
        .map(
          (record) =>
            record.steps.find((step) => !step.isCompleted)?.workflowStepId,
        );
      const completions = records.flatMap(({ startedAt, steps }) =>
        steps.map((step) => ({ ...step, startedAt })),
      );

      const range = this.resolveLastTwelveMonths();

      return {
        period: { startDate: range.startDate, endDate: range.endDate },
        totalOnboarding: records.length,
        stageSummary: workflowSteps.map((step) => ({
          stepId: step.id,
          stepName: step.stepName,
          isSystem: step.isSystem,
          employees: currentStepIds.filter((id) => id === step.id).length,
        })),
        onboardingTrend: this.buildMonthBuckets(range.start, range.end).map(
          (bucket) => ({
            month: bucket.key,
            steps: workflowSteps.map((step) => ({
              stepId: step.id,
              stepName: step.stepName,
              completed: completions.filter(
                (completion) =>
                  completion.workflowStepId === step.id &&
                  this.isWithin(completion.completedAt, bucket),
              ).length,
            })),
          }),
        ),
        averageStageCompletionTime: workflowSteps.map((step) => {
          const minutes = completions.flatMap((completion) =>
            completion.workflowStepId === step.id &&
            completion.startedAt &&
            completion.completedAt &&
            this.isWithin(completion.completedAt, range)
              ? [
                  (completion.completedAt.getTime() -
                    completion.startedAt.getTime()) /
                    60_000,
                ]
              : [],
          );

          return {
            stepId: step.id,
            stepName: step.stepName,
            averageMinutes: minutes.length
              ? Math.round(this.average(minutes))
              : null,
            completions: minutes.length,
          };
        }),
        onboardingByDepartment: this.toOnboardingByDepartment(
          records
            .filter((record) => this.isWithin(record.startedAt, range))
            .map((record) => record.employee.departmentCode),
          new Map(
            departments.map((department) => [department.code, department.name]),
          ),
        ),
      };
    } catch (error: unknown) {
      this.handleError(error, this.getOnboardingAnalysis.name);
    }
  }

  /**
   * @Responsibility: Leave report: request counts by status and approved leave
   * per type over the last 12 months, current year utilisation and top
   * utilisers, and days used by department. Every filter applies to every
   * section.
   */
  async getLeaveAnalysis(organizationId: string, query: LeaveAnalysisQueryDto) {
    try {
      const [organization, allEmployees, departments] = await Promise.all([
        this.organizationRepository.findOrg(
          { _id: organizationId },
          'leaveManagement leaveEntitlement',
        ),
        this.employeeRepository
          .findByOrganization(organizationId)
          .then((list) => MssContext.filterEmployees(list)),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
      ]);
      const categories: LeaveCategory[] =
        organization?.leaveManagement?.leaveCategories ?? [];
      const leaveBalance =
        organization?.leaveEntitlement?.leaveBalance ?? DEFAULT_LEAVE_BALANCE;

      const employees = this.filterEmployeeAnalysis(allEmployees, query).filter(
        (employee) =>
          employee.status !== EmployeeStatus.DRAFT &&
          employee.status !== EmployeeStatus.PENDING,
      );
      const employeeIds = employees.map((employee) => String(employee._id));
      const year = new Date().getFullYear();
      const [balances, requests] = await Promise.all([
        this.leaveBalanceRepository.findForEmployeesYear(
          organizationId,
          employeeIds,
          year,
        ),
        this.leaveRequestRepository.findAll(
          {
            organizationId,
            employeeId: { $in: employeeIds },
            status: { $ne: LeaveRequestStatus.CANCELLED },
          },
          { startDate: 1 },
        ),
      ]);

      const range = this.resolveLastTwelveMonths();
      const submitted = requests.filter((request) =>
        this.isWithin(request.requestedAt ?? request.createdAt, range),
      );
      const countByStatus = (status: LeaveRequestStatus) =>
        submitted.filter((request) => request.status === status).length;
      const approvedLeaves = countByStatus(LeaveRequestStatus.APPROVED);
      const pendingLeaves = countByStatus(LeaveRequestStatus.PENDING);
      const deniedLeaves = countByStatus(LeaveRequestStatus.REJECTED);
      const approved = requests.filter(
        (request) => request.status === LeaveRequestStatus.APPROVED,
      );

      // Balances are annual: only leave that touches this year counts.
      const yearRequests = requests.filter(
        (request) =>
          new Date(request.startDate) <= new Date(year, 11, 31, 23, 59, 59) &&
          new Date(request.endDate) >= new Date(year, 0, 1),
      );
      const balanceMap = new Map(
        balances.map((balance) => [
          leaveBalanceKey(balance.employeeId, balance.leaveCategoryId),
          balance,
        ]),
      );
      const carryovers = await this.leaveCarryoverService.forEmployees(
        organizationId,
        employeeIds,
        year,
      );
      const utilisation = employees.map((employee) => {
        const id = String(employee._id);
        const carriedOverDays = usableCarryover(
          carryovers.get(id) ?? NO_CARRYOVER,
          yearRequests.filter(
            (request) =>
              request.employeeId === id &&
              new Date(request.startDate).getFullYear() === year,
          ),
          new Date(),
        );
        return {
          employee,
          ...buildEmployeeLeaveBalances(
            id,
            categories,
            balanceMap,
            yearRequests,
            leaveBalance,
            { year, carriedOverDays },
          ).totals,
        };
      });
      const totalDays = (pick: (row: (typeof utilisation)[number]) => number) =>
        utilisation.reduce((sum, row) => sum + pick(row), 0);

      return {
        period: { startDate: range.startDate, endDate: range.endDate },
        totalLeaveRequests: approvedLeaves + pendingLeaves + deniedLeaves,
        approvedLeaves,
        pendingLeaves,
        deniedLeaves,
        leaveUtilisationRate: Math.min(
          this.percent(
            totalDays((row) => row.usedDays),
            totalDays((row) => row.entitledDays),
          ),
          100,
        ),
        leaveTrend: this.buildMonthBuckets(range.start, range.end).map(
          (bucket) => ({
            month: bucket.key,
            leaveTypes: categories.map((category) => ({
              leaveCategoryId: category.id,
              label: category.label,
              count: approved.filter(
                (request) =>
                  request.leaveCategoryId === category.id &&
                  this.isWithin(request.startDate, bucket),
              ).length,
            })),
          }),
        ),
        topLeaveUtilisers: this.toTopLeaveUtilisers(utilisation),
        leaveUsageByDepartment: this.toLeaveUsageByDepartment(
          toLeaveDayUsage(approved, range.start, range.end),
          employees,
          new Map(
            departments.map((department) => [department.code, department.name]),
          ),
        ),
      };
    } catch (error: unknown) {
      this.handleError(error, this.getLeaveAnalysis.name);
    }
  }

  /**
   * @Responsibility: Offboarding report over the last 12 months: stat cards,
   * monthly exits per exit type, top exit reasons and exits by department. An
   * exit is a request that is not cancelled or rejected, dated by its last
   * working day. Every filter applies to every section.
   */
  async getOffboardingAnalysis(
    organizationId: string,
    query: OffboardingAnalysisQueryDto,
  ) {
    try {
      const [organization, employees, departments, requests] =
        await Promise.all([
          this.organizationRepository.findOrg(
            { _id: organizationId },
            'offboarding',
          ),
          this.employeeRepository
            .findByOrganization(organizationId)
            .then((list) => MssContext.filterEmployees(list)),
          this.organizationDepartmentRepository.findByOrganization(
            organizationId,
            'code name',
          ),
          this.requestRepository.findAll(
            {
              organizationId,
              ...(await MssContext.employeeFilter()),
              requestType: RequestType.EMPLOYEE_TERMINATION,
            },
            { createdAt: -1 },
          ),
        ]);
      const trackings = await this.exitTrackingRepository.findByRequestIds(
        organizationId,
        requests.map((request) => String(request._id)),
      );
      const trackingMap = new Map(
        trackings.map((tracking) => [tracking.requestId, tracking]),
      );
      const exitTypes = organization?.offboarding?.offboardingTypes ?? [];
      const exitReasons = organization?.offboarding?.exitReasons ?? [];

      // The department is the one recorded on the exit request, so it is
      // filtered here and the other filters on the employee record.
      const { departmentCode, ...employeeQuery } = query;
      const matching = this.filterEmployeeAnalysis(employees, employeeQuery);
      const matchingIds = new Set(
        matching.map((employee) => String(employee._id)),
      );
      const isFiltered = Object.values(employeeQuery).some(Boolean);
      const employeeDepartments = new Map(
        employees.map((employee) => [
          String(employee._id),
          employee.departmentCode,
        ]),
      );
      const departmentOf = (employeeId: string, recorded?: string | null) =>
        recorded ?? employeeDepartments.get(employeeId) ?? null;

      const records = requests
        .map((request) => {
          const tracking = trackingMap.get(String(request._id)) ?? null;
          return {
            status: this.toExitStatus(request.status, tracking),
            employeeId: request.employeeId,
            departmentCode: departmentOf(
              request.employeeId,
              request.employee?.departmentCode,
            ),
            departmentName: request.employee?.department ?? null,
            type: this.resolveExitType(request, tracking),
            reason: this.resolveExitReason(request, tracking),
            lastWorkingDay: this.getLastWorkingDay(request),
          };
        })
        .filter(
          (record) =>
            record.status !== ExitRequestStatus.CANCELLED &&
            record.status !== ExitRequestStatus.REJECTED &&
            (!isFiltered || matchingIds.has(record.employeeId)) &&
            (!departmentCode || record.departmentCode === departmentCode),
        );

      const range = this.resolveLastTwelveMonths();
      const exits = records.filter((record) =>
        this.isWithin(record.lastWorkingDay, range),
      );
      const buckets = this.buildMonthBuckets(range.start, range.end);

      // Exit types have no system key, so the two cards match on the label.
      const countByTypeLabel = (label: string) => {
        const type = exitTypes.find(
          (item) => item.label.trim().toLowerCase() === label,
        );
        return type
          ? exits.filter((exit) => exit.type?.id === type.id).length
          : 0;
      };

      const matchingForHeadcount = matching.filter(
        (employee) =>
          !departmentCode || employee.departmentCode === departmentCode,
      );

      return {
        period: { startDate: range.startDate, endDate: range.endDate },
        totalExits: exits.length,
        pendingRequests: records.filter(
          (record) => record.status === ExitRequestStatus.PENDING,
        ).length,
        totalResignations: countByTypeLabel('resignation'),
        totalTerminations: countByTypeLabel('termination'),
        attritionRate: await this.getAttritionRate(
          organizationId,
          matchingForHeadcount,
          buckets,
          exits.length,
        ),
        exitTrend: buckets.map((bucket) => ({
          month: bucket.key,
          exitTypes: exitTypes.map((type) => ({
            exitTypeId: type.id,
            label: type.label,
            count: exits.filter(
              (exit) =>
                exit.type?.id === type.id &&
                this.isWithin(exit.lastWorkingDay, bucket),
            ).length,
          })),
        })),
        topExitReasons: this.toTopExitReasons(
          exits.map((exit) => exit.reason),
          exitReasons,
        ),
        exitsByDepartment: this.toExitsByDepartment(
          exits,
          new Map(
            departments.map((department) => [department.code, department.name]),
          ),
        ),
      };
    } catch (error: unknown) {
      this.handleError(error, this.getOffboardingAnalysis.name);
    }
  }

  private toOverviewSection(
    key: AnalyticsSection,
    recordCount: number,
    lastActivityAt: Date | null,
  ): AnalyticsOverviewSection {
    return {
      key,
      label: ANALYTICS_SECTION_LABELS[key],
      available: recordCount > 0,
      recordCount,
      lastActivityAt: lastActivityAt
        ? new Date(lastActivityAt).toISOString()
        : null,
    };
  }

  private filterEmployeeAnalysis(
    employees: EmployeeDocument[],
    query: EmployeeAnalysisQueryDto,
  ): EmployeeDocument[] {
    const search = query.search?.trim().toLowerCase();
    const state = query.state?.trim().toLowerCase();

    return employees.filter(
      (employee) =>
        (!query.departmentCode ||
          employee.departmentCode === query.departmentCode) &&
        (!query.jobTitleCode || employee.jobTitleCode === query.jobTitleCode) &&
        (!query.employeeType || employee.employeeType === query.employeeType) &&
        (!query.religion ||
          employee.personalDetails?.religion === query.religion) &&
        (!state ||
          employee.homeAddress?.state?.trim().toLowerCase() === state) &&
        (!search ||
          [this.getEmployeeName(employee), employee.email].some((value) =>
            value?.toLowerCase().includes(search),
          )),
    );
  }

  /**
   * Percentages are out of the employees that have a value for the chart.
   */
  private toDistribution<T extends string>(
    employees: EmployeeDocument[],
    labels: Record<T, string>,
    pick: (employee: EmployeeDocument) => T | null | undefined,
  ) {
    const values = Object.keys(labels) as T[];
    const counts = values.map(
      (value) =>
        employees.filter((employee) => pick(employee) === value).length,
    );
    const total = counts.reduce((sum, count) => sum + count, 0);

    return values.map((value, index) => ({
      value,
      label: labels[value],
      count: counts[index],
      percentage: this.percent(counts[index], total),
    }));
  }

  private toAgeGroups(employees: EmployeeDocument[]) {
    const today = new Date();
    const ages = employees.flatMap((employee) => {
      const dateOfBirth = employee.personalDetails?.dateOfBirth;
      return dateOfBirth
        ? [this.yearsBetween(new Date(dateOfBirth), today)]
        : [];
    });

    return AGE_GROUPS.map(({ ageGroup, min, max }) => ({
      ageGroup,
      label: ageGroup,
      count: ages.filter((age) => age >= min && age <= max).length,
    }));
  }

  /**
   * Headcount on the last day of each month, or today for the current month.
   * Former employees count in past months up to their last working day.
   */
  private buildHeadcountTrend(
    buckets: AnalyticsMonthBucket[],
    current: EmployeeDocument[],
    former: EmployeeDocument[],
    exitDates: Map<string, Date>,
  ) {
    const now = new Date();

    return buckets.map((bucket) => {
      const isCurrentMonth = bucket.end >= now;
      const asOf = isCurrentMonth ? now : bucket.end;
      const employed = isCurrentMonth
        ? current
        : [
            ...current,
            ...former.filter((employee) => {
              const exitDate = exitDates.get(String(employee._id));
              return exitDate != null && exitDate >= this.startOfDay(asOf);
            }),
          ];

      return {
        month: bucket.key,
        headcount: employed.filter(
          (employee) =>
            (employee.status === EmployeeStatus.PENDING
              ? (employee as any).createdAt != null &&
                new Date((employee as any).createdAt) <= asOf
              : employee.employmentDate != null &&
                new Date(employee.employmentDate) <= asOf),
        ).length,
      };
    });
  }

  /**
   * Last working day per terminated employee, from their latest termination
   * request, falling back to when the employee record was last updated.
   */
  private async findExitDates(
    organizationId: string,
    employees: EmployeeDocument[],
  ): Promise<Map<string, Date>> {
    const exitDates = new Map<string, Date>();
    if (employees.length === 0) {
      return exitDates;
    }

    const requests = await this.requestRepository.findAll(
      {
        organizationId,
        requestType: RequestType.EMPLOYEE_TERMINATION,
        employeeId: { $in: employees.map((employee) => String(employee._id)) },
        status: {
          $nin: [
            EmployeeRequestStatus.CANCELLED,
            EmployeeRequestStatus.REJECTED,
          ],
        },
      } as QueryFilter<EmployeeRequestDocument>,
      { createdAt: -1 },
    );

    for (const request of requests) {
      const lastWorkingDay = this.getLastWorkingDay(request);
      if (lastWorkingDay && !exitDates.has(request.employeeId)) {
        exitDates.set(request.employeeId, lastWorkingDay);
      }
    }

    for (const employee of employees) {
      const id = String(employee._id);
      const { updatedAt } = employee as EmployeeDocument & { updatedAt?: Date };
      if (!exitDates.has(id) && updatedAt) {
        exitDates.set(id, new Date(updatedAt));
      }
    }

    return exitDates;
  }

  /**
   * Links a step copied onto an employee to the current workflow. Custom steps
   * keep their settings id. System step ids differ between copies but the
   * steps cannot be renamed, so they match on name, which is also the fallback.
   */
  private findWorkflowStepId(
    workflowSteps: { id: string; stepName: string; isSystem: boolean }[],
    copy: EmployeeOnboardingStep,
  ): string | null {
    const sameName = (value: string) => value.trim().toLowerCase();
    const match =
      workflowSteps.find((step) => step.id === copy.stepId) ??
      workflowSteps.find(
        (step) =>
          step.isSystem === (copy.isSystem ?? false) &&
          sameName(step.stepName) === sameName(copy.stepName),
      );

    return match?.id ?? null;
  }

  /** Percentages are out of the employees that have a department. */
  private toOnboardingByDepartment(
    departmentCodes: (string | null)[],
    departmentNames: Map<string, string>,
  ) {
    const known = departmentCodes.filter(
      (code): code is string => code != null && departmentNames.has(code),
    );

    return [...new Set(known)]
      .map((departmentCode) => {
        const count = known.filter((code) => code === departmentCode).length;
        return {
          departmentCode,
          department: departmentNames.get(departmentCode) as string,
          count,
          percentage: this.percent(count, known.length),
        };
      })
      .sort(
        (a, b) => b.count - a.count || a.department.localeCompare(b.department),
      );
  }

  private toTopLeaveUtilisers(
    rows: {
      employee: EmployeeDocument;
      usedDays: number;
      entitledDays: number;
    }[],
  ) {
    return rows
      .filter((row) => row.usedDays > 0 && row.entitledDays > 0)
      .map(({ employee, usedDays, entitledDays }) => ({
        employeeId: String(employee._id),
        employeeName: this.getEmployeeName(employee),
        avatarUrl: employee.avatarUrl ?? null,
        usedDays,
        entitledDays,
        percentage: Math.min(this.percent(usedDays, entitledDays), 100),
      }))
      .sort(
        (a, b) =>
          b.percentage - a.percentage ||
          b.usedDays - a.usedDays ||
          a.employeeName.localeCompare(b.employeeName),
      )
      .slice(0, TOP_LEAVE_UTILISERS);
  }

  /** Percentages are out of the days used by employees with a department. */
  private toLeaveUsageByDepartment(
    usage: LeaveDayUsage[],
    employees: EmployeeDocument[],
    departmentNames: Map<string, string>,
  ) {
    const departmentOf = new Map(
      employees.map((employee) => [
        String(employee._id),
        employee.departmentCode,
      ]),
    );
    const totals = new Map<string, number>();

    for (const { employeeId, days } of usage) {
      const code = departmentOf.get(employeeId);
      if (!code || !departmentNames.has(code)) continue;
      totals.set(code, (totals.get(code) ?? 0) + days);
    }

    const allDays = [...totals.values()].reduce((sum, days) => sum + days, 0);

    return [...totals.entries()]
      .map(([departmentCode, days]) => ({
        departmentCode,
        department: departmentNames.get(departmentCode) as string,
        usedDays: roundDays(days),
        percentage: this.percent(days, allDays),
      }))
      .sort(
        (a, b) =>
          b.usedDays - a.usedDays || a.department.localeCompare(b.department),
      );
  }

  private toExitStatus(
    requestStatus: EmployeeRequestStatus | string,
    tracking?: ExitTrackingDocument | null,
  ): ExitRequestStatus {
    if (requestStatus === EmployeeRequestStatus.CANCELLED) {
      return ExitRequestStatus.CANCELLED;
    }
    if (requestStatus === EmployeeRequestStatus.REJECTED) {
      return ExitRequestStatus.REJECTED;
    }
    if (tracking?.completedAt) {
      return ExitRequestStatus.COMPLETED;
    }
    if (requestStatus === EmployeeRequestStatus.PENDING) {
      return ExitRequestStatus.PENDING;
    }
    return ExitRequestStatus.IN_PROGRESS;
  }

  private resolveExitType(
    request: EmployeeRequestDocument,
    tracking?: ExitTrackingDocument | null,
  ) {
    if (tracking?.exitType) {
      return {
        id: tracking.exitType.id ?? null,
        label: tracking.exitType.label,
      };
    }

    const terminationType = this.detailString(
      (request.details ?? {}) as Record<string, unknown>,
      'terminationType',
    );

    return terminationType
      ? { id: terminationType, label: this.humanize(terminationType) }
      : null;
  }

  private resolveExitReason(
    request: EmployeeRequestDocument,
    tracking?: ExitTrackingDocument | null,
  ) {
    if (tracking?.exitReason) {
      return {
        id: tracking.exitReason.id ?? null,
        label: tracking.exitReason.label,
      };
    }

    const reason = this.detailString(
      (request.details ?? {}) as Record<string, unknown>,
      'reasonForTermination',
    );

    return reason ? { id: null, label: reason } : null;
  }

  /** Head count per status; drafts are not employees yet. */
  private toStatusTotals(employees: EmployeeDocument[]) {
    const totals = {
      total: 0,
      [EmployeeStatus.PENDING]: 0,
      [EmployeeStatus.ACTIVE]: 0,
      [EmployeeStatus.ON_LEAVE]: 0,
      [EmployeeStatus.SUSPENDED]: 0,
      [EmployeeStatus.TERMINATED]: 0,
    };
    for (const employee of employees) {
      if (employee.status === EmployeeStatus.DRAFT) continue;
      totals.total += 1;
      totals[employee.status as keyof typeof totals] += 1;
    }
    return totals;
  }

  private splitWorkforce(employees: EmployeeDocument[]) {
    return {
      current: employees.filter(
        (employee) =>
          employee.status === EmployeeStatus.ACTIVE ||
          employee.status === EmployeeStatus.PENDING ||
          employee.status === EmployeeStatus.ON_LEAVE,
      ),
      former: employees.filter(
        (employee) => employee.status === EmployeeStatus.TERMINATED,
      ),
    };
  }

  /**
   * Exits as a percentage of the average monthly headcount, capped at 100.
   */
  private async getAttritionRate(
    organizationId: string,
    employees: EmployeeDocument[],
    buckets: AnalyticsMonthBucket[],
    exits: number,
  ): Promise<number> {
    const { current, former } = this.splitWorkforce(employees);
    const trend = this.buildHeadcountTrend(
      buckets,
      current,
      former,
      await this.findExitDates(organizationId, former),
    );
    const averageHeadcount =
      trend.reduce((sum, month) => sum + month.headcount, 0) / trend.length;

    return Math.min(this.percent(exits, averageHeadcount), 100);
  }

  /**
   * Reasons recorded as free text only count when they match a configured one.
   */
  private toTopExitReasons(
    reasons: ({ id: string | null; label: string } | null)[],
    configured: { id: string; label: string }[],
  ) {
    const totals = new Map<string, { label: string; count: number }>();

    for (const reason of reasons) {
      if (!reason) continue;
      const setting = configured.find((item) =>
        reason.id
          ? item.id === reason.id
          : item.label.toLowerCase() === reason.label.toLowerCase(),
      );
      const id = reason.id ?? setting?.id;
      if (!id) continue;

      const entry = totals.get(id) ?? {
        label: setting?.label ?? reason.label,
        count: 0,
      };
      entry.count += 1;
      totals.set(id, entry);
    }

    return [...totals.entries()]
      .map(([exitReasonId, { label, count }]) => ({
        exitReasonId,
        label,
        count,
        percentage: this.percent(count, reasons.length),
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, TOP_EXIT_REASONS);
  }

  private toExitsByDepartment(
    exits: {
      departmentCode: string | null;
      departmentName: string | null;
    }[],
    departmentNames: Map<string, string>,
  ) {
    const totals = new Map<string, { department: string; count: number }>();

    for (const { departmentCode, departmentName } of exits) {
      if (!departmentCode) continue;
      const entry = totals.get(departmentCode) ?? {
        department:
          departmentNames.get(departmentCode) ??
          departmentName ??
          departmentCode,
        count: 0,
      };
      entry.count += 1;
      totals.set(departmentCode, entry);
    }

    return [...totals.entries()]
      .map(([departmentCode, { department, count }]) => ({
        departmentCode,
        department,
        count,
        percentage: this.percent(count, exits.length),
      }))
      .sort(
        (a, b) => b.count - a.count || a.department.localeCompare(b.department),
      );
  }

  private getLastWorkingDay(request: EmployeeRequestDocument): Date | null {
    return this.parseDate(
      this.detailString(
        (request.details ?? {}) as Record<string, unknown>,
        'terminationDate',
      ) ?? this.formatDate(request.effectiveDate),
    );
  }

  private resolveDateRange(startDate?: string, endDate?: string): DateRange {
    const today = new Date();
    const fallbackEnd = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      23,
      59,
      59,
      999,
    );
    const end = this.parseDate(endDate, true) ?? fallbackEnd;
    const fallbackStart = new Date(end.getFullYear(), end.getMonth() - 11, 1);
    const start = this.parseDate(startDate) ?? fallbackStart;

    if (start.getTime() > end.getTime()) {
      AppResponse.error({
        message: 'Start date must be before end date',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return {
      start,
      end,
      startDate: this.formatDate(start) as string,
      endDate: this.formatDate(end) as string,
    };
  }

  /** This month and the 11 before it, through the end of this month. */
  private resolveLastTwelveMonths(): DateRange {
    const today = new Date();
    return this.resolveDateRange(
      undefined,
      this.formatDate(
        new Date(today.getFullYear(), today.getMonth() + 1, 0),
      ) as string,
    );
  }

  private buildMonthBuckets(start: Date, end: Date): AnalyticsMonthBucket[] {
    const buckets: AnalyticsMonthBucket[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(end.getFullYear(), end.getMonth(), 1);

    while (
      cursor.getTime() <= last.getTime() &&
      buckets.length < MAX_MONTH_BUCKETS
    ) {
      const bucketStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      const bucketEnd = new Date(
        cursor.getFullYear(),
        cursor.getMonth() + 1,
        0,
        23,
        59,
        59,
        999,
      );
      const key = `${bucketStart.getFullYear()}-${String(
        bucketStart.getMonth() + 1,
      ).padStart(2, '0')}`;

      buckets.push({
        key,
        label: `${bucketStart.toLocaleString('en-US', {
          month: 'short',
        })} ${bucketStart.getFullYear()}`,
        start: bucketStart,
        end: bucketEnd,
      });

      cursor.setMonth(cursor.getMonth() + 1);
    }

    return buckets;
  }

  private isWithin(
    value: Date | string | null | undefined,
    range: { start: Date; end: Date },
  ): boolean {
    if (!value) return false;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return false;

    return date >= range.start && date <= range.end;
  }

  private yearsBetween(from: Date, to: Date): number {
    let years = to.getFullYear() - from.getFullYear();
    const monthDelta = to.getMonth() - from.getMonth();

    if (monthDelta < 0 || (monthDelta === 0 && to.getDate() < from.getDate())) {
      years -= 1;
    }

    return years;
  }

  private detailString(
    details: Record<string, unknown>,
    key: string,
  ): string | null {
    const value = details[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private parseDate(value?: string | null, endOfDay = false): Date | null {
    if (!value) {
      return null;
    }

    // Stored exit dates are ISO date-times; older ones are YYYY-MM-DD.
    if (value.includes('T')) {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }

    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) {
      return null;
    }

    return endOfDay
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day, 0, 0, 0, 0);
  }

  private formatDate(value?: Date | null): string | null {
    if (!value) {
      return null;
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private startOfDay(value: Date): Date {
    return new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      0,
      0,
      0,
      0,
    );
  }

  private minDate(values: Date[]): Date | null {
    if (values.length === 0) return null;
    return new Date(
      values.reduce(
        (minimum, value) => Math.min(minimum, value.getTime()),
        Number.MAX_SAFE_INTEGER,
      ),
    );
  }

  private maxDate(values: Date[]): Date | null {
    if (values.length === 0) return null;
    return new Date(
      values.reduce(
        (maximum, value) => Math.max(maximum, value.getTime()),
        Number.MIN_SAFE_INTEGER,
      ),
    );
  }

  private average(values: number[]): number {
    if (values.length === 0) return 0;
    return (
      Math.round(
        (values.reduce((total, value) => total + value, 0) / values.length) *
          10,
      ) / 10
    );
  }

  private percent(value: number, total: number): number {
    if (!total) return 0;
    return Math.round((value / total) * 1000) / 10;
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

  private humanize(value: string): string {
    return value
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  private handleError(error: unknown, method: string): never {
    const err = error as Error & { location?: string };
    err.location = `AnalyticsService.${method}`;
    AppResponse.error(err);
    throw error;
  }
}
