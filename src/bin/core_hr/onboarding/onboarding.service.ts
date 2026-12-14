import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { MssContext } from '../../../common/mss/mss-context';
import { AppResponse } from '../../../common/response/app-response';
import {
  AddEmployeeOnboardingDto,
  CancelEmployeeOnboardingDto,
  ListEmployeeOnboardingQueryDto,
  NudgeEmployeeOnboardingDto,
  RetrieveEmployeeOnboardingDto,
  UpdateEmployeeOnboardingStepDto,
} from './dto/employee-onboarding.dto';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { EmployeeOnboardingStep } from '../employee/entity/employee.schema';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { DueDate } from '../../generic/setting/employee-profiles/enum/employee-profile.enum';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { OnboardingStatus } from './enum/onboarding-status.enum';
import { EmailService } from '../../../email/email.service';
import { onboardingNudgeTemplate } from '../../../email/template/onboarding-nudge.template';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { NotificationService } from '../../generic/notification/notification.service';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';

const ONBOARDING_WORKFLOW_NAME = 'Onboarding';

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(SettingsDomainOrganisationService)
    private readonly settingsDomainOrganisationService: SettingsDomainOrganisationService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * @Responsibility: Initialize onboarding tracking for a new employee.
   * Snapshots the organization's onboarding workflow, including the two
   * required system steps ("Adding and inviting new employee" and
   * "Self-enrolment") plus any custom steps. All completion requirements start
   * as incomplete, and the first step is marked as started.
   *
   * @param organizationId - The organization to scope the employee to
   * @param dto - The employee ID to initialize onboarding for
   *
   * @throws {404} Employee not found
   */
  async addEmployeeOnboarding(
    organizationId: string,
    dto: AddEmployeeOnboardingDto,
    user?: ICurrentUser,
  ) {
    try {
      await MssContext.assertEmployee(dto.employeeId);
      const employee =
        (await this.employeeRepository.findById(dto.employeeId)) ??
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });

      // if (employee!.organizationId !== organizationId) {
      //   AppResponse.error({
      //     message: 'Employee does not belong to this organization',
      //     status: HttpStatus.FORBIDDEN,
      //   });
      // }

      const workflow =
        await this.settingsDomainOrganisationService.getEmployeeWorkflow(
          organizationId,
        );
      const workflowSteps = workflow.onboarding ?? [];
      const startedAt = new Date();

      const onboardingSteps = workflowSteps.map((step, index) => ({
        stepId: step.id,
        stepName: step.stepName,
        responsibleParty: step.responsibleParty ?? null,
        taskType: step.taskType ?? null,
        dueDate: step.dueDate ?? null,
        instructions: step.instructions ?? null,
        attachmentUrls: step.attachmentUrls ?? [],
        isSystem: step.isSystem ?? false,
        isCompleted: false,
        startedAt: index === 0 ? startedAt : null,
        completedAt: null,
        completionRequirements: (step.completionRequirements ?? []).map(
          (req) => ({
            step: req.step,
            isCompleted: false,
            completedAt: null,
          }),
        ),
      }));

      employee!.employeeOnboardingSteps = onboardingSteps;

      await this.employeeRepository.updateById(dto.employeeId, {
        employeeOnboardingSteps: onboardingSteps,
      });

      this.logger.log(
        `Initialized onboarding for employee ${dto.employeeId} in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.ONBOARDING_CREATED,
        subjectEmployeeId: dto.employeeId,
        category: NotificationCategory.ONBOARDING,
        message: `${this.getEmployeeName(employee!)}'s onboarding was initialized`,
        createdByUserId: user?.userId ?? String(employee!._id),
        createdByEmail: user?.email ?? employee!.email ?? '',
        actor: {
          id: dto.employeeId,
          name: this.getEmployeeName(employee!),
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.ONBOARDING,
          id: dto.employeeId,
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.RESOLVED,
        },
        metadata: { stepCount: onboardingSteps.length },
        recipientEmails: employee!.email ? [employee!.email] : [],
        excludeUserIds: user?.userId ? [user.userId] : [],
      });

      return {
        employeeId: dto.employeeId,
        steps: onboardingSteps,
        overallProgress: 0,
      };
    } catch (error: any) {
      error.location = `OnboardingService.${this.addEmployeeOnboarding.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Cancel an employee's onboarding. Clears all onboarding
   * steps, effectively resetting the onboarding record so it can be
   * re-initialized later. The optional cancellation reason is accepted but
   * not persisted (no schema field exists for it).
   *
   * @param organizationId - The organization to scope the employee to
   * @param dto - The employee ID and optional cancellation reason
   *
   * @throws {404} Employee not found
   * @throws {403} Employee does not belong to this organization
   * @throws {400} No onboarding steps to cancel
   */
  async cancelEmployeeOnboarding(
    organizationId: string,
    dto: CancelEmployeeOnboardingDto,
    user?: ICurrentUser,
  ) {
    try {
      await MssContext.assertEmployee(dto.employeeId);
      const employee =
        (await this.employeeRepository.findById(dto.employeeId)) ??
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });

      if (employee!.organizationId !== organizationId) {
        AppResponse.error({
          message: 'Employee does not belong to this organization',
          status: HttpStatus.FORBIDDEN,
        });
      }

      const steps = employee!.employeeOnboardingSteps ?? [];

      if (steps.length === 0) {
        AppResponse.error({
          message: 'No onboarding steps to cancel',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      if (steps.every((step) => step.isCompleted)) {
        AppResponse.error({
          message: 'Employee onboarding is already complete',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const cancelledAt = new Date();

      await this.employeeRepository.deleteById(dto.employeeId);

      this.logger.log(
        `Cancelled onboarding for employee ${dto.employeeId} in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.ONBOARDING_CANCELLED,
        category: NotificationCategory.ONBOARDING,
        message: `${this.getEmployeeName(employee!)}'s onboarding was cancelled`,
        createdByUserId: user?.userId ?? String(employee!._id),
        createdByEmail: user?.email ?? employee!.email ?? '',
        actor: {
          id: dto.employeeId,
          name: this.getEmployeeName(employee!),
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.ONBOARDING,
          id: dto.employeeId,
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.RESOLVED,
        },
        metadata: { cancellationReason: dto.reason ?? null },
        excludeUserIds: user?.userId ? [user.userId] : [],
      });

      return {
        employeeId: dto.employeeId,
        steps: [],
        overallProgress: 0,
        cancelledAt,
      };
    } catch (error: any) {
      error.location = `OnboardingService.${this.cancelEmployeeOnboarding.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Nudge an employee about their onboarding completion.
   * Sends a reminder email listing outstanding steps. Skips employees whose
   * onboarding is already complete (100% progress) or not yet initialized.
   *
   * @param organizationId - The organization to scope the employee to
   * @param dto - The employee ID to nudge
   *
   * @throws {404} Employee not found
   * @throws {403} Employee does not belong to this organization
   * @throws {400} Employee has no email address
   * @throws {400} Onboarding is not initialized or already complete
   */
  async nudgeEmployeeOnboarding(
    organizationId: string,
    dto: NudgeEmployeeOnboardingDto,
    user?: ICurrentUser,
  ) {
    try {
      await MssContext.assertEmployee(dto.employeeId);
      const employee =
        (await this.employeeRepository.findById(dto.employeeId)) ??
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });

      if (employee!.organizationId !== organizationId) {
        AppResponse.error({
          message: 'Employee does not belong to this organization',
          status: HttpStatus.FORBIDDEN,
        });
      }

      if (!employee!.email) {
        AppResponse.error({
          message: 'Employee has no email address',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const steps = employee!.employeeOnboardingSteps ?? [];
      const totalSteps = steps.length;
      const completedSteps = steps.filter((s) => s.isCompleted).length;
      const overallProgress =
        totalSteps === 0 ? 0 : Math.round((completedSteps / totalSteps) * 100);

      if (totalSteps === 0) {
        AppResponse.error({
          message: 'Onboarding is not initialized for this employee',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      if (overallProgress === 100) {
        AppResponse.error({
          message: 'Employee onboarding is already complete',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const outstandingSteps =
        steps
          .filter((s) => !s.isCompleted)
          .map((s) => s.stepName)
          .join(', ') || 'remaining steps';

      const nudgedAt = new Date();

      // A reminder is an in-app notification, plus an email if the
      // organization sends them.
      if (
        (await this.notificationService.emailsEnabled(organizationId)) &&
        (
          await this.notificationService.emailAllowed(
            NotificationType.ONBOARDING_NUDGED,
            { employeeEmails: [employee!.email] },
          )
        ).employeeEmails.length > 0
      ) {
        await this.emailService.emailDispatcher({
          to: employee!.email,
          from: 'Foundation HR <no-reply@foundationhr.com>',
          subject: 'Reminder: Complete your onboarding',
          html: onboardingNudgeTemplate(
            employee!.firstName ?? 'there',
            outstandingSteps,
          ),
        });
      }

      this.logger.log(
        `Nudged employee ${dto.employeeId} (${employee!.email}) about onboarding in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.ONBOARDING_NUDGED,
        subjectEmployeeId: dto.employeeId,
        category: NotificationCategory.ONBOARDING,
        message: `Reminder: complete your onboarding. Outstanding steps: ${outstandingSteps}`,
        createdByUserId: user?.userId ?? String(employee!._id),
        createdByEmail: user?.email ?? employee!.email ?? '',
        actor: {
          id: dto.employeeId,
          name: this.getEmployeeName(employee!),
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.ONBOARDING,
          id: dto.employeeId,
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.PENDING,
        },
        metadata: { outstandingSteps },
        recipientEmails: employee!.email ? [employee!.email] : [],
        // Only the person it is waiting on.
        includeAdmins: false,
        excludeUserIds: user?.userId ? [user.userId] : [],
      });

      return {
        employeeId: dto.employeeId,
        email: employee!.email,
        nudgedAt,
      };
    } catch (error: any) {
      error.location = `OnboardingService.${this.nudgeEmployeeOnboarding.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Retrieve an employee's onboarding detail.
   * Returns the employee header, workflow snapshot metadata, current step,
   * overall and step progress, and every step with its owner, dates, lock
   * state, and completion requirements.
   *
   * @param organizationId - The organization to scope the employee to
   * @param dto - The employee ID to retrieve onboarding for
   *
   * @throws {404} Employee not found
   */
  async getEmployeeOnboarding(
    organizationId: string,
    dto: RetrieveEmployeeOnboardingDto,
  ) {
    try {
      await MssContext.assertEmployee(dto.employeeId);
      const employee =
        (await this.employeeRepository.findById(dto.employeeId)) ??
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });

      const rawSteps = employee!.employeeOnboardingSteps ?? [];
      const totalSteps = rawSteps.length;
      const completedSteps = rawSteps.filter((s) => s.isCompleted).length;
      const overallProgress =
        totalSteps === 0 ? 0 : Math.round((completedSteps / totalSteps) * 100);
      const firstIncompleteIndex = rawSteps.findIndex((s) => !s.isCompleted);
      const currentStepIndex =
        firstIncompleteIndex === -1
          ? totalSteps > 0
            ? totalSteps - 1
            : -1
          : firstIncompleteIndex;
      const currentStepNumber =
        currentStepIndex === -1 ? 0 : currentStepIndex + 1;
      const stepProgress =
        totalSteps === 0
          ? 0
          : Math.round((currentStepNumber / totalSteps) * 100);

      const steps = rawSteps.map((step, index) => {
        const previousIncompleteSteps = rawSteps
          .slice(0, index)
          .filter((previousStep) => !previousStep.isCompleted);
        const isLocked =
          !step.isCompleted && previousIncompleteSteps.length > 0;
        const blockingStep =
          previousIncompleteSteps[previousIncompleteSteps.length - 1];

        return this.toEmployeeOnboardingStepView(
          step,
          employee!.employmentDate,
          isLocked,
          isLocked ? `Locked until ${blockingStep.stepName} is approved` : null,
        );
      });

      const jobTitles = await this.jobTitleRepository.findByOrganization(
        organizationId,
        'code name',
      );
      const jobTitle = employee!.jobTitleCode
        ? jobTitles.find((title) => title.code === employee!.jobTitleCode)
        : null;
      const currentStep =
        currentStepIndex === -1
          ? null
          : {
              stepId: rawSteps[currentStepIndex].stepId,
              stepName: rawSteps[currentStepIndex].stepName,
              number: currentStepNumber,
              total: totalSteps,
            };

      return {
        employee: {
          _id: String(employee!._id),
          employeeUniqueId: String(employee.employeeUniqueId),
          employeeId: String(employee.employeeId),
          employeeName:
            `${employee!.firstName ?? ''} ${employee!.lastName ?? ''}`.trim() ||
            employee!.email,
          email: employee!.email,
          avatarUrl: employee!.avatarUrl ?? null,
          employmentId: employee!.employeeId ?? null,
          employmentDate: employee!.employmentDate ?? null,
          role: jobTitle?.name ?? null,
          startDate: employee!.employmentDate
            ? this.formatDate(employee!.employmentDate)
            : null,
        },
        workflow: {
          name: ONBOARDING_WORKFLOW_NAME,
          snapshotDate: this.getWorkflowSnapshotDate(
            rawSteps,
            employee!.employmentDate,
          ),
        },
        status: this.getOnboardingStatus(
          rawSteps,
          employee!.employmentDate,
          overallProgress,
        ),
        currentStep,
        overallProgress,
        stepProgress,
        completedSteps,
        totalSteps,
        steps,
      };
    } catch (error: any) {
      error.location = `OnboardingService.${this.getEmployeeOnboarding.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Update a specific onboarding step's completion status
   * for an employee. If all completion requirements for a step are marked
   * complete, the step itself is auto-completed.
   *
   * @param organizationId - The organization to scope the employee to
   * @param employeeId - The employee to update
   * @param stepId - The step ID to update
   * @param dto - The completion status, due date, and requirements
   *
   * @throws {404} Employee or step not found
   */
  async updateEmployeeOnboardingStep(
    organizationId: string,
    employeeId: string,
    stepId: string,
    dto: UpdateEmployeeOnboardingStepDto,
    user?: ICurrentUser,
  ) {
    try {
      await MssContext.assertEmployee(employeeId);
      const employee =
        (await this.employeeRepository.findById(employeeId)) ??
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });

      if (employee!.organizationId !== organizationId) {
        AppResponse.error({
          message: 'Employee does not belong to this organization',
          status: HttpStatus.FORBIDDEN,
        });
      }

      const steps = employee!.employeeOnboardingSteps ?? [];
      const stepIndex = steps.findIndex((s) => s.stepId === stepId);

      if (stepIndex === -1) {
        AppResponse.error({
          message: 'Onboarding step not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      // Auto-complete step if all requirements are complete
      const allRequirementsCompleted =
        dto.completionRequirements.length > 0 &&
        dto.completionRequirements.every((r) => r.isCompleted);
      const now = new Date();
      const currentStep = steps[stepIndex];
      const isCompleted = dto.isCompleted || allRequirementsCompleted;
      const existingRequirements = new Map(
        (currentStep.completionRequirements ?? []).map((requirement) => [
          requirement.step,
          requirement,
        ]),
      );
      const completionRequirements = dto.completionRequirements.map(
        (requirement) => {
          const existing = existingRequirements.get(requirement.step);
          const completedAt = requirement.isCompleted
            ? existing?.isCompleted
              ? (existing.completedAt ?? now)
              : now
            : null;

          return {
            step: requirement.step,
            isCompleted: requirement.isCompleted,
            completedAt,
          };
        },
      );

      steps[stepIndex] = {
        ...currentStep,
        isCompleted,
        dueDate: dto.dueDate ?? currentStep.dueDate ?? null,
        startedAt: currentStep.startedAt ?? now,
        completedAt: isCompleted ? (currentStep.completedAt ?? now) : null,
        completionRequirements,
      };

      if (isCompleted && !currentStep.isCompleted) {
        const nextStep = steps[stepIndex + 1];

        if (nextStep && !nextStep.startedAt) {
          nextStep.startedAt = now;
        }
      }

      await this.employeeRepository.updateById(employeeId, {
        employeeOnboardingSteps: steps,
      });

      this.logger.log(
        `Updated onboarding step ${stepId} for employee ${employeeId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.ONBOARDING_STEP_UPDATED,
        subjectEmployeeId: employeeId,
        category: NotificationCategory.ONBOARDING,
        message: `${this.getEmployeeName(employee!)}'s onboarding step "${steps[stepIndex].stepName}" was ${isCompleted ? 'completed' : 'updated'}`,
        createdByUserId: user?.userId ?? String(employee!._id),
        createdByEmail: user?.email ?? employee!.email ?? '',
        actor: {
          id: employeeId,
          name: this.getEmployeeName(employee!),
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.ONBOARDING,
          id: employeeId,
        },
        action: {
          type: isCompleted
            ? NotificationActionType.VIEW
            : NotificationActionType.APPROVE,
          resolution: isCompleted
            ? NotificationResolution.RESOLVED
            : NotificationResolution.PENDING,
        },
        metadata: {
          stepId,
          stepName: steps[stepIndex].stepName,
          isCompleted,
        },
        recipientEmails: employee!.email ? [employee!.email] : [],
        excludeUserIds: user?.userId ? [user.userId] : [],
      });

      return this.toEmployeeOnboardingStepView(
        steps[stepIndex],
        employee!.employmentDate,
      );
    } catch (error: any) {
      error.location = `OnboardingService.${this.updateEmployeeOnboardingStep.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: List employees in an organization with their onboarding
   * completion status, filterable by role, status, and due date and returned
   * in batches.
   *
   * @param organizationId - The organization to list employees for
   * @param query - Pagination and filter parameters
   *
   * @throws {404} Organization not found
   */
  async listEmployeeOnboarding(
    organizationId: string,
    query: ListEmployeeOnboardingQueryDto = {},
  ) {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? 10;

      // An MSS admin only sees their direct reports.
      const reportIds = await MssContext.employeeIds();

      const [allEmployees, jobTitles] = await Promise.all([
        this.employeeRepository.findByOrganization(organizationId),
        this.jobTitleRepository.findByOrganization(organizationId, 'code name'),
      ]);

      const employees = reportIds
        ? allEmployees.filter((employee) =>
            reportIds.includes(String(employee._id)),
          )
        : allEmployees;

      const jobTitleByCode = new Map(
        jobTitles.map((jobTitle) => [jobTitle.code, jobTitle]),
      );

      const records = employees.map((employee) => {
        const steps = employee.employeeOnboardingSteps ?? [];
        const totalSteps = steps.length;
        const completedSteps = steps.filter((s) => s.isCompleted).length;
        const overallProgress =
          totalSteps === 0
            ? 0
            : Math.round((completedSteps / totalSteps) * 100);

        const jobTitle = employee.jobTitleCode
          ? jobTitleByCode.get(employee.jobTitleCode)
          : null;

        const upcomingDueDates = steps
          .filter(
            (s): s is EmployeeOnboardingStep & { dueDate: DueDate } =>
              !s.isCompleted && s.dueDate != null,
          )
          .map((s) =>
            this.resolveStepDueDate(employee.employmentDate, s.dueDate),
          )
          .filter((date): date is Date => date !== null)
          .sort((a, b) => a.getTime() - b.getTime());
        const dueDate =
          upcomingDueDates.length > 0
            ? this.formatDate(upcomingDueDates[0])
            : null;

        return {
          employee,
          jobTitle,
          item: {
            _id: String(employee._id),
            employeeUniqueId: String(employee.employeeUniqueId),
            employeeName:
              `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
              employee.email,
            avatarUrl: employee!.avatarUrl ?? null,
            employmentDate: employee!.employmentDate ?? null,
            employeeType: employee!.employeeType ?? null,
            email: employee.email,
            jobTitle: jobTitle?.name ?? null,
            dueDate,
            status: this.getOnboardingStatus(
              steps,
              employee.employmentDate,
              overallProgress,
            ),
            overallProgress,
            completedSteps,
            totalSteps,
          },
        };
      });

      const role = query.role?.trim().toLowerCase();
      const filtered = records.filter(({ employee, jobTitle, item }) => {
        if (query.status && item.status !== query.status) {
          return false;
        }

        if (
          query.startDate &&
          (!item.dueDate || item.dueDate < query.startDate)
        ) {
          return false;
        }

        if (query.endDate && (!item.dueDate || item.dueDate > query.endDate)) {
          return false;
        }

        if (role) {
          const matchesCode = employee.jobTitleCode?.toLowerCase() === role;
          const matchesName = jobTitle?.name?.toLowerCase() === role;

          if (!matchesCode && !matchesName) {
            return false;
          }
        }

        return true;
      });

      const start = (batch - 1) * limit;
      const data = filtered
        .slice(start, start + limit)
        .map((record) => record.item);

      return {
        data,
        count: filtered.length,
        // page: batch,
        // limit,
      };
    } catch (error: any) {
      error.location = `OnboardingService.${this.listEmployeeOnboarding.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Derive the onboarding status for an employee.
   * A fully completed onboarding is "onboarded". Otherwise, any incomplete
   * step past its due date makes it "overdue", a 0% progress record with no
   * overdue steps is "draft", and everything else is "incomplete".
   */
  private getOnboardingStatus(
    steps: EmployeeOnboardingStep[],
    employmentDate: Date | null | undefined,
    overallProgress: number,
  ): OnboardingStatus {
    if (overallProgress === 100) {
      return OnboardingStatus.ONBOARDED;
    }

    const now = new Date();
    const hasOverdueStep = steps.some((step) =>
      this.isStepOverdue(step, employmentDate, now),
    );

    if (hasOverdueStep) {
      return OnboardingStatus.OVERDUE;
    }

    if (overallProgress === 0) {
      return OnboardingStatus.DRAFT;
    }

    return OnboardingStatus.INCOMPLETE;
  }

  /**
   * @Responsibility: Check whether an incomplete step has passed its due date.
   * Due dates are stored relative to the employee's employment date.
   */
  private isStepOverdue(
    step: EmployeeOnboardingStep,
    employmentDate: Date | null | undefined,
    now: Date,
  ): boolean {
    if (step.isCompleted || !step.dueDate || !employmentDate) {
      return false;
    }

    const dueDate = this.resolveStepDueDate(employmentDate, step.dueDate);

    if (!dueDate) {
      return false;
    }

    dueDate.setHours(23, 59, 59, 999);

    return dueDate.getTime() < now.getTime();
  }

  /**
   * @Responsibility: Resolve a relative due date enum into an actual date.
   */
  private resolveStepDueDate(
    employmentDate: Date | null | undefined,
    dueDate: DueDate,
  ): Date | null {
    if (!employmentDate) {
      return null;
    }

    const daysAfterJoining = Number.parseInt(dueDate, 10);

    if (Number.isNaN(daysAfterJoining)) {
      return null;
    }

    const resolved = new Date(employmentDate);
    resolved.setDate(resolved.getDate() + daysAfterJoining);

    return resolved;
  }

  /**
   * @Responsibility: Format a date as YYYY-MM-DD using the server's local time.
   */
  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  /**
   * @Responsibility: Derive the date the onboarding workflow was snapshotted
   * onto the employee. The first step is started at initialization, so its
   * start date is the snapshot date. Falls back to the employment date for
   * legacy records that have no step timestamps.
   */
  private getWorkflowSnapshotDate(
    steps: EmployeeOnboardingStep[],
    employmentDate: Date | null | undefined,
  ): string | null {
    const startedDates = steps
      .map((step) => step.startedAt)
      .filter((date): date is Date => date != null)
      .sort((a, b) => a.getTime() - b.getTime());
    const snapshotDate = startedDates[0] ?? employmentDate ?? null;

    return snapshotDate ? this.formatDate(snapshotDate) : null;
  }

  /**
   * @Responsibility: Convert a stored onboarding step into its API view.
   */
  /**
   * @Responsibility: Resolve a display name for an employee.
   *
   * @param employee - The employee record
   * @returns {string}
   */
  private getEmployeeName(employee: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  }): string {
    const name = [employee.firstName, employee.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();

    return name || employee.email || 'Employee';
  }

  private toEmployeeOnboardingStepView(
    step: EmployeeOnboardingStep,
    employmentDate: Date | null | undefined = null,
    isLocked = false,
    lockReason: string | null = null,
  ) {
    const resolvedDueDate = step.dueDate
      ? this.resolveStepDueDate(employmentDate, step.dueDate)
      : null;

    return {
      stepId: step.stepId,
      stepName: step.stepName,
      responsibleParty: step.responsibleParty ?? null,
      taskType: step.taskType ?? null,
      dueDate: step.dueDate ?? null,
      resolvedDueDate: resolvedDueDate
        ? this.formatDate(resolvedDueDate)
        : null,
      instructions: step.instructions ?? null,
      attachmentUrls: step.attachmentUrls ?? [],
      isSystem: step.isSystem ?? false,
      isCompleted: step.isCompleted,
      isLocked,
      lockReason,
      startedAt: step.startedAt ? this.formatDate(step.startedAt) : null,
      completedAt: step.completedAt ? this.formatDate(step.completedAt) : null,
      completionRequirements: (step.completionRequirements ?? []).map(
        (requirement) => ({
          step: requirement.step,
          isCompleted: requirement.isCompleted,
          completedAt: requirement.completedAt
            ? this.formatDate(requirement.completedAt)
            : null,
          status: requirement.isCompleted ? 'completed' : 'to_complete',
        }),
      ),
    };
  }
}
