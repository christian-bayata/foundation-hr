import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ActivityLogService } from '../../generic/activity-log/activity-log.service';
import { MssContext } from '../../../common/mss/mss-context';
import { QueryFilter, Types } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import { EmployeeRequestDocument } from '../request/entity/request.schema';
import { EmailService } from '../../../email/email.service';
import { buildEmail, buildMessage } from '../../../email/email';
import {
  EmployeeRequestStatus,
  EmployeeRequestStepAction,
  EmployeeRequestStepStatus,
} from '../request/enum/request.enum';
import { RequestRepository } from '../request/repository/request.repository';
import { RequestService } from '../request/request.service';
import { AddEmployeeRequestDto } from '../request/dto/request.dto';
import { UpdateEmployeeRequestDto } from '../request/dto/request.dto';
import { TerminationType } from '../request/dto/forms/form-option.enums';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { EmployeeStatus } from '../employee/enum/employee.enum';
import {
  CancelExitRequestDto,
  CompleteExitRequestDto,
  ExitSummaryQueryDto,
  InitiateExitRequestDto,
  ListExitRequestQueryDto,
  ListYourExitRequestQueryDto,
  NudgeExitRequestDto,
  ResignExitRequestDto,
  RetrieveExitRequestDto,
  UpdateExitChecklistDto,
  UpdateExitDocumentDto,
  UpdateExitRequestDto,
  UpdateExitRequestStepDto,
  UpdateExitWorkflowStepDto,
} from './dto/offboarding.dto';
import {
  DueDate,
  ExitInitiatedBy,
  OFFBOARDING_DUE_DATE_OFFSETS,
} from '../../generic/setting/employee-profiles/enum/employee-profile.enum';
import {
  ExitChecklistKind,
  ExitRequestStatus,
  ExitSummaryDuration,
  EXIT_REQUEST_STATUSES,
} from './enum/offboarding.enum';
import { ExitTrackingDocument } from './entity/exit-tracking.schema';
import { ExitTrackingRepository } from './repository/exit-tracking.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { NotificationService } from '../../generic/notification/notification.service';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';

type MongoFilter = QueryFilter<EmployeeRequestDocument>;

/** Upcoming exits on the summary cover the next 30 days. */
const SUMMARY_UPCOMING_DAYS = 30;
const UNSPECIFIED_KEY = '__unspecified__';

/** Where each kind of checklist is kept on the exit's tracking record. */
const CHECKLIST_KEYS: Record<
  ExitChecklistKind,
  'exitChecklist' | 'complianceChecklist' | 'internalVerifications'
> = {
  [ExitChecklistKind.EXIT]: 'exitChecklist',
  [ExitChecklistKind.COMPLIANCE]: 'complianceChecklist',
  [ExitChecklistKind.INTERNAL_VERIFICATION]: 'internalVerifications',
};

/** Filters shared by the admin exit list and the employee's own list. */
type ExitRequestFilters = ListExitRequestQueryDto & {
  offboardingTypeId?: string;
};

interface OffboardingTypeView {
  id: string;
  label: string;
}

interface ExitReasonView {
  id: string;
  label: string;
}

interface ExitChecklistView {
  id: string;
  label: string;
  description: string | null;
  selected: boolean;
}

interface EmployerExitDocumentView {
  id: string;
  name: string;
  url: string | null;
  fileType: string | null;
  requiresSignature: boolean;
}

interface OffboardingSettingsView {
  offboardingTypes: OffboardingTypeView[];
  exitReasons: ExitReasonView[];
  exitChecklist: ExitChecklistView[];
}

interface OffboardingDocumentsSettingsView {
  employerExitDocuments: EmployerExitDocumentView[];
  complianceChecklist: ExitChecklistView[];
  internalVerifications: ExitChecklistView[];
  dataRetentionPeriod: string | null;
  dataRetentionPeriodLabel: string | null;
}

interface RequestWorkflowStepView {
  id: string;
  order: number;
  responsibleParty: string | null;
}

interface RequestWorkflowView {
  id: string;
  requestType: RequestType;
  name: string;
  isDefault: boolean;
  steps: RequestWorkflowStepView[];
}

interface ExitFormInput {
  offboardingTypeId: string;
  exitReasonId: string;
  lastWorkingDay: string;
  terminationType?: TerminationType;
  reasonForTermination?: string;
  exitInterviewDate?: string;
  workflowId?: string;
  checklistItemIds?: string[];
  complianceChecklistItemIds?: string[];
  attachmentUrls?: string[];
}

interface ExitWorkflowStepData {
  stepId: string;
  stepName: string;
  responsibleParty: string | null;
  taskType: string | null;
  dueDate: string | null;
  instructions: string | null;
  attachmentUrls: string[];
  isSystem: boolean;
  isCompleted: boolean;
  startedAt: Date | null;
  completedAt: Date | null;
  completedByUserId: string | null;
  completionRequirements: {
    step: string;
    isCompleted: boolean;
    completedAt: Date | null;
  }[];
}

interface RequestTypeWorkflowsView {
  type: RequestType;
  label: string;
  workflows: RequestWorkflowView[];
}

@Injectable()
export class OffboardingService {
  private readonly logger = new Logger(OffboardingService.name);

  constructor(
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(RequestService)
    private readonly requestService: RequestService,
    @Inject(ExitTrackingRepository)
    private readonly exitTrackingRepository: ExitTrackingRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(SettingsDomainOrganisationService)
    private readonly settingsDomainOrganisationService: SettingsDomainOrganisationService,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(ActivityLogService)
    private readonly activityLogService: ActivityLogService,
  ) {}

  async getFormOptions(organizationId: string) {
    try {
      const [settings, documents, workflowResponse] = await Promise.all([
        this.getOffboardingSettings(organizationId),
        this.getOffboardingDocumentsSettings(organizationId),
        this.settingsDomainOrganisationService.getRequestWorkflows(
          organizationId,
          RequestType.EMPLOYEE_TERMINATION,
        ),
      ]);

      const workflows =
        (workflowResponse as { requestTypes: RequestTypeWorkflowsView[] })
          .requestTypes[0]?.workflows ?? [];
      const defaultWorkflow =
        workflows.find((workflow) => workflow.isDefault) ??
        workflows[0] ??
        null;

      return {
        offboardingTypes: settings.offboardingTypes,
        exitReasons: settings.exitReasons,
        exitChecklist: settings.exitChecklist,
        employerExitDocuments: documents.employerExitDocuments,
        complianceChecklist: documents.complianceChecklist,
        dataRetentionPeriod: documents.dataRetentionPeriod,
        dataRetentionPeriodLabel: documents.dataRetentionPeriodLabel,
        terminationTypes: Object.values(TerminationType),
        form: this.requestService.getRequestForm(
          RequestType.EMPLOYEE_TERMINATION,
        ),
        workflows: workflows.map((workflow) => ({
          id: workflow.id,
          name: workflow.name,
          isDefault: workflow.isDefault,
          stepCount: workflow.steps.length,
        })),
        defaultWorkflowId: defaultWorkflow?.id ?? null,
        defaultWorkflowName: defaultWorkflow?.name ?? null,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getFormOptions.name);
    }
  }

  /**
   * @Responsibility: Off-boarding configuration an employee may see. Admin-only
   * settings such as data retention are left out.
   */
  async getMyOffboardingSettings(organizationId: string) {
    try {
      const [settings, documents] = await Promise.all([
        this.getOffboardingSettings(organizationId),
        this.getOffboardingDocumentsSettings(organizationId),
      ]);

      return {
        offboardingTypes: settings.offboardingTypes,
        exitReasons: settings.exitReasons,
        exitChecklist: settings.exitChecklist,
        employerExitDocuments: documents.employerExitDocuments,
        complianceChecklist: documents.complianceChecklist,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getMyOffboardingSettings.name);
    }
  }

  async listRequests(
    organizationId: string,
    query: ExitRequestFilters,
  ) {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? 10;
      const where = await this.buildRequestWhere(organizationId, query);

      const { items, total } = await this.requestRepository.paginatedQuery(
        where,
        { createdAt: -1 },
        batch,
        limit,
      );

      const requestIds = items.map((request) => String(request._id));
      const [trackings, documents] = await Promise.all([
        this.exitTrackingRepository.findByRequestIds(
          organizationId,
          requestIds,
        ),
        this.getOffboardingDocumentsSettings(organizationId),
      ]);
      // Open exits that predate internal verifications show the ones from
      // settings, as the exit details do.
      const defaultInternalVerifications = (
        documents?.internalVerifications ?? []
      )
        .filter((item) => item.selected !== false)
        .map((item) => this.toNewChecklistProgress(item));
      const trackingMap = new Map(
        trackings.map((tracking) => [tracking.requestId, tracking]),
      );

      return {
        data: items.map((request) =>
          this.toExitListItem(
            request,
            trackingMap.get(String(request._id)),
            defaultInternalVerifications,
          ),
        ),
        count: total,
      };
    } catch (error: unknown) {
      this.handleError(error, this.listRequests.name);
    }
  }

  async retrieveRequest(organizationId: string, dto: RetrieveExitRequestDto) {
    try {
      const request = (await this.requestService.getRequest(
        organizationId,
        dto.requestId,
      )) as Record<string, any>;

      const tracking = await this.loadTracking(
        organizationId,
        dto.requestId,
        request.employee?.employeeId ?? request.employeeId,
      );

      return this.toExitDetailView(request, tracking);
    } catch (error: unknown) {
      this.handleError(error, this.retrieveRequest.name);
    }
  }

  /**
   * @Responsibility: The signed-in employee's own exit requests, newest first.
   *
   * @throws {400} The signed-in user has no employee record
   */
  async listYourRequests(
    organizationId: string,
    user: ICurrentUser,
    query: ListYourExitRequestQueryDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);

      const requestedFrom = this.parseDate(query.requestedFrom);
      const requestedTo = this.parseDate(query.requestedTo);
      if (requestedFrom && requestedTo && requestedFrom > requestedTo) {
        AppResponse.error({
          message: 'Requested from must be on or before requested to',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      // Pick the allowed filters only: the query is not whitelisted, so an
      // employeeId sent by the caller must never reach the filter.
      return await this.listRequests(organizationId, {
        batch: query.batch,
        limit: query.limit,
        status: query.status,
        search: query.search,
        offboardingTypeId: query.offboardingTypeId,
        requestedFrom: query.requestedFrom,
        requestedTo: query.requestedTo,
        employeeId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.listYourRequests.name);
    }
  }

  /**
   * @Responsibility: Details of one of the signed-in employee's own exit
   * requests. Another employee's exit is reported as not found.
   *
   * @throws {400} The signed-in user has no employee record
   * @throws {404} Exit request not found, or not the employee's own
   */
  async retrieveYourRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveExitRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      if (request.employeeId !== employeeId) {
        AppResponse.error({
          message: 'Exit request not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      return await this.retrieveRequest(organizationId, dto);
    } catch (error: unknown) {
      this.handleError(error, this.retrieveYourRequest.name);
    }
  }

  /**
   * @Responsibility: An admin starts an exit for an employee.
   */
  async initiateRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: InitiateExitRequestDto,
  ) {
    try {
      return await this.startExit(
        organizationId,
        user,
        dto.employeeId,
        dto,
        ExitInitiatedBy.ADMIN,
      );
    } catch (error: unknown) {
      this.handleError(error, this.initiateRequest.name);
    }
  }

  /**
   * @Responsibility: An employee starts their own exit by resigning. They fill
   * in the same form as an admin: last working day, exit type and reason.
   *
   * @throws {400} The signed-in user has no employee record
   */
  async resign(
    organizationId: string,
    user: ICurrentUser,
    dto: ResignExitRequestDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(
        user,
        'Only employees can resign',
      );

      return await this.startExit(
        organizationId,
        user,
        employeeId,
        dto,
        ExitInitiatedBy.EMPLOYEE,
      );
    } catch (error: unknown) {
      this.handleError(error, this.resign.name);
    }
  }

  /**
   * @Responsibility: Mark one step of an exit's off-boarding workflow (and its
   * tasks) as done or not done. Exit initiation is completed when the exit is
   * started, so it cannot be changed here, and custom steps cannot be worked
   * on before it is complete.
   *
   * @throws {404} Exit request, workflow step or task not found
   * @throws {400} Exit is closed, or Exit initiation is not complete
   * @throws {403} The step is a built-in step
   */
  async updateWorkflowStep(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateExitWorkflowStepDto,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      if (
        request.status === EmployeeRequestStatus.CANCELLED ||
        request.status === EmployeeRequestStatus.REJECTED
      ) {
        AppResponse.error({
          message: 'The workflow of a cancelled or rejected exit cannot be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const tracking = await this.exitTrackingRepository.findByRequestId(
        organizationId,
        dto.requestId,
      );

      if (tracking?.completedAt) {
        AppResponse.error({
          message: 'The workflow of a completed exit cannot be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const steps = this.toWorkflowStepData(tracking?.workflowSteps ?? []);
      const stepIndex = steps.findIndex(
        (step) => step.stepId === dto.workflowStepId,
      );

      if (stepIndex === -1) {
        AppResponse.error({
          message: 'Exit workflow step not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const currentStep = steps[stepIndex];

      if (currentStep.isSystem) {
        AppResponse.error({
          message:
            'Exit initiation is completed when the exit is started and cannot be changed',
          status: HttpStatus.FORBIDDEN,
        });
      }

      const pendingSystemStep = steps.find(
        (step) => step.isSystem && !step.isCompleted,
      );
      if (pendingSystemStep) {
        AppResponse.error({
          message: `Custom steps start once ${pendingSystemStep.stepName} is complete`,
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const now = new Date();
      const existingRequirements = new Map(
        currentStep.completionRequirements.map((requirement) => [
          requirement.step,
          requirement,
        ]),
      );

      let completionRequirements = currentStep.completionRequirements;
      if (dto.completionRequirements !== undefined) {
        completionRequirements = dto.completionRequirements.map(
          (requirement) => {
            const existing = existingRequirements.get(requirement.step);
            if (!existing) {
              AppResponse.error({
                message: `Task "${requirement.step}" is not part of this step`,
                status: HttpStatus.NOT_FOUND,
              });
            }

            return {
              step: requirement.step,
              isCompleted: requirement.isCompleted,
              completedAt: requirement.isCompleted
                ? existing!.isCompleted
                  ? (existing!.completedAt ?? now)
                  : now
                : null,
            };
          },
        );

        // Tasks left out of the request keep their current state.
        const sent = new Set(dto.completionRequirements.map((r) => r.step));
        completionRequirements = [
          ...completionRequirements,
          ...currentStep.completionRequirements.filter(
            (requirement) => !sent.has(requirement.step),
          ),
        ];
        const order = currentStep.completionRequirements.map((r) => r.step);
        completionRequirements.sort(
          (a, b) => order.indexOf(a.step) - order.indexOf(b.step),
        );
      }

      const allRequirementsCompleted =
        completionRequirements.length > 0 &&
        completionRequirements.every((requirement) => requirement.isCompleted);
      const isCompleted =
        dto.isCompleted !== undefined
          ? dto.isCompleted
          : allRequirementsCompleted;

      // Marking a step complete completes all of its tasks.
      if (isCompleted && dto.isCompleted === true) {
        completionRequirements = completionRequirements.map((requirement) => ({
          ...requirement,
          isCompleted: true,
          completedAt: requirement.completedAt ?? now,
        }));
      }

      steps[stepIndex] = {
        ...currentStep,
        isCompleted,
        startedAt: currentStep.startedAt ?? now,
        completedAt: isCompleted ? (currentStep.completedAt ?? now) : null,
        completedByUserId: isCompleted
          ? (currentStep.completedByUserId ?? user.userId)
          : null,
        completionRequirements,
      };

      if (isCompleted && !currentStep.isCompleted) {
        const nextStep = steps[stepIndex + 1];
        if (nextStep && !nextStep.startedAt) {
          nextStep.startedAt = now;
        }
      }

      await this.exitTrackingRepository.upsertByRequestId(
        organizationId,
        dto.requestId,
        { workflowSteps: steps },
      );

      this.logger.log(
        `Updated exit workflow step ${dto.workflowStepId} on exit ${dto.requestId} in org ${organizationId}`,
      );

      return this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.updateWorkflowStep.name);
    }
  }

  /**
   * @Responsibility: Start an exit, whether an admin or the employee started
   * it. Creates the exit request, copies the org's off-boarding workflow onto
   * it with Exit initiation already complete, and records who started it.
   *
   * @throws {404} Employee, exit type or exit reason not found
   * @throws {403} Employee is not in this organization
   * @throws {409} The employee already has an exit in progress
   */
  private async startExit(
    organizationId: string,
    user: ICurrentUser,
    employeeId: string,
    form: ExitFormInput,
    initiatedBy: ExitInitiatedBy,
  ) {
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

    await this.assertNoExitInProgress(organizationId, employeeId);

    const [settings, documents, workflow] = await Promise.all([
      this.getOffboardingSettings(organizationId),
      this.getOffboardingDocumentsSettings(organizationId),
      this.settingsDomainOrganisationService.getEmployeeWorkflow(
        organizationId,
      ),
    ]);

    const offboardingType = this.findOffboardingType(
      settings.offboardingTypes,
      form.offboardingTypeId,
    );
    const exitReason = this.findExitReason(
      settings.exitReasons,
      form.exitReasonId,
    );
    const terminationType = this.deriveTerminationType(
      offboardingType.label,
      form.terminationType,
    );
    const reasonForTermination =
      this.normaliseOptionalString(form.reasonForTermination) ??
      exitReason.label;
    const lastWorkingDay = this.toIsoDateTime(form.lastWorkingDay)!;
    const exitInterviewDate = this.toIsoDateTime(form.exitInterviewDate);

    // Approval is optional: with no approval workflow set up for employee
    // termination, the exit is approved straight away and its off-boarding
    // workflow does the tracking.
    const request = (await this.requestService.addRequest(
      organizationId,
      user,
      {
        requestType: RequestType.EMPLOYEE_TERMINATION,
        employeeId,
        workflowId: form.workflowId,
        effectiveDate: lastWorkingDay,
        endDate: lastWorkingDay,
        reason: reasonForTermination,
        terminationDate: lastWorkingDay,
        terminationType,
        reasonForTermination,
        exitInterviewDate: exitInterviewDate ?? undefined,
        attachmentUrls: form.attachmentUrls ?? [],
      } as AddEmployeeRequestDto,
      { approvalOptional: true },
    )) as Record<string, any>;

    const requestId = String(request.id);
    const initiatedAt = new Date();
    const initiator =
      initiatedBy === ExitInitiatedBy.EMPLOYEE
        ? {
            id: employeeId,
            name: this.getEmployeeName(employee!),
          }
        : {
            id: user.adminUserId ?? user.userId,
            name: request.createdBy?.name ?? user.email ?? null,
          };

    const trackingData = {
      ...this.buildTrackingSnapshot({
        organizationId,
        requestId,
        employeeId,
        settings,
        documents,
        exitType: offboardingType,
        exitReason,
        checklistItemIds: form.checklistItemIds,
        complianceChecklistItemIds: form.complianceChecklistItemIds,
      }),
      initiatedBy,
      initiator,
      initiatedAt,
      workflowSteps: this.buildWorkflowSnapshot(
        workflow.offboarding ?? [],
        initiatedAt,
        user.userId,
      ),
    };

    const tracking = await this.exitTrackingRepository.create(trackingData);

    this.logger.log(
      `Exit request ${requestId} for employee ${employeeId} started by ${initiatedBy} in org ${organizationId}`,
    );

    return this.toExitDetailView(request, tracking);
  }

  /**
   * @Responsibility: Stop a second exit being started for an employee whose
   * exit is still pending or approved but not yet completed.
   *
   * @throws {409} The employee already has an exit in progress
   */
  private async assertNoExitInProgress(
    organizationId: string,
    employeeId: string,
  ) {
    const openRequests =
      (await this.requestRepository.findAll(
        {
          organizationId,
          requestType: RequestType.EMPLOYEE_TERMINATION,
          employeeId,
          status: {
            $in: [EmployeeRequestStatus.PENDING, EmployeeRequestStatus.APPROVED],
          },
        },
        { createdAt: -1 },
      )) ?? [];

    if (openRequests.length === 0) {
      return;
    }

    const completedIds = new Set(
      (
        (await this.exitTrackingRepository.findByRequestIds(
          organizationId,
          openRequests.map((request) => String(request._id)),
        )) ?? []
      )
        .filter((tracking) => tracking.completedAt)
        .map((tracking) => tracking.requestId),
    );

    if (openRequests.some((request) => !completedIds.has(String(request._id)))) {
      AppResponse.error({
        message: 'This employee already has an exit in progress',
        status: HttpStatus.CONFLICT,
      });
    }
  }

  /**
   * @Responsibility: Copy the org's off-boarding workflow onto a new exit, the
   * same way onboarding is copied onto a new hire. Built-in steps (Exit
   * initiation) are complete as soon as the exit form is submitted; the first
   * custom step starts at that moment.
   */
  private buildWorkflowSnapshot(
    workflowSteps: {
      id: string;
      stepName: string;
      responsibleParty: string | null;
      taskType: string | null;
      dueDate: string | null;
      instructions: string | null;
      attachmentUrls: string[];
      completionRequirements: { step: string }[];
      isSystem: boolean;
    }[],
    initiatedAt: Date,
    initiatedByUserId: string,
  ): ExitWorkflowStepData[] {
    const steps: ExitWorkflowStepData[] = workflowSteps.map((step) => {
      const done = step.isSystem ?? false;
      return {
        stepId: step.id,
        stepName: step.stepName,
        responsibleParty: step.responsibleParty ?? null,
        taskType: step.taskType ?? null,
        dueDate: step.dueDate ?? null,
        instructions: step.instructions ?? null,
        attachmentUrls: [...(step.attachmentUrls ?? [])],
        isSystem: done,
        isCompleted: done,
        startedAt: done ? initiatedAt : null,
        completedAt: done ? initiatedAt : null,
        completedByUserId: done ? initiatedByUserId : null,
        completionRequirements: (step.completionRequirements ?? []).map(
          (requirement) => ({
            step: requirement.step,
            isCompleted: done,
            completedAt: done ? initiatedAt : null,
          }),
        ),
      };
    });

    const firstOpenStep = steps.find((step) => !step.isCompleted);
    if (firstOpenStep) {
      firstOpenStep.startedAt = initiatedAt;
    }

    return steps;
  }

  async updateRequest(organizationId: string, dto: UpdateExitRequestDto) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      // Exits approved on creation (no approval workflow) stay editable until
      // they are completed.
      const approvedWithoutWorkflow =
        request.status === EmployeeRequestStatus.APPROVED &&
        (request.steps ?? []).length === 0;

      if (
        request.status !== EmployeeRequestStatus.PENDING &&
        !approvedWithoutWorkflow
      ) {
        AppResponse.error({
          message: 'Only pending exit requests can be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      if (approvedWithoutWorkflow) {
        const existing = await this.exitTrackingRepository.findByRequestId(
          organizationId,
          dto.requestId,
        );
        if (existing?.completedAt) {
          AppResponse.error({
            message: 'A completed exit cannot be updated',
            status: HttpStatus.BAD_REQUEST,
          });
        }
      }

      const changes: UpdateEmployeeRequestDto = {};
      const details: Record<string, unknown> = {};
      const [settings, documents] = await Promise.all([
        this.getOffboardingSettings(organizationId),
        this.getOffboardingDocumentsSettings(organizationId),
      ]);

      let exitType: OffboardingTypeView | null = null;
      let exitReason: ExitReasonView | null = null;

      if (dto.offboardingTypeId !== undefined) {
        exitType = this.findOffboardingType(
          settings.offboardingTypes,
          dto.offboardingTypeId,
        );
        const derivedType = this.deriveTerminationType(
          exitType.label,
          dto.terminationType,
        );
        details.terminationType = derivedType;
      } else if (dto.terminationType !== undefined) {
        details.terminationType = dto.terminationType;
      }

      if (dto.exitReasonId !== undefined) {
        exitReason = this.findExitReason(
          settings.exitReasons,
          dto.exitReasonId,
        );
      }

      if (dto.lastWorkingDay !== undefined) {
        const lastWorkingDay = this.toIsoDateTime(dto.lastWorkingDay)!;
        details.terminationDate = lastWorkingDay;
        changes.effectiveDate = lastWorkingDay;
        changes.endDate = lastWorkingDay;
      }
      if (dto.reasonForTermination !== undefined) {
        const reason = this.normaliseOptionalString(dto.reasonForTermination);
        if (!reason) {
          AppResponse.error({
            message: 'Reason for termination is required',
            status: HttpStatus.BAD_REQUEST,
          });
        }
        details.reasonForTermination = reason;
        changes.reason = reason!;
      }
      if (dto.exitInterviewDate !== undefined) {
        details.exitInterviewDate = this.toIsoDateTime(dto.exitInterviewDate);
      }
      if (Object.keys(details).length > 0) {
        changes.details = details;
      }
      if (dto.workflowId !== undefined) {
        changes.workflowId = dto.workflowId;
      }
      if (dto.attachmentUrls !== undefined) {
        changes.attachmentUrls = dto.attachmentUrls;
      }

      if (Object.keys(changes).length > 0) {
        await this.requestService.updateRequest(
          organizationId,
          dto.requestId,
          changes,
          { allowWithoutApproval: true },
        );
      }

      const needsTrackingUpdate =
        dto.offboardingTypeId !== undefined ||
        dto.exitReasonId !== undefined ||
        dto.checklistItemIds !== undefined ||
        dto.complianceChecklistItemIds !== undefined;

      if (needsTrackingUpdate) {
        const currentTracking =
          (await this.exitTrackingRepository.findByRequestId(
            organizationId,
            dto.requestId,
          )) ??
          this.buildTrackingSnapshot({
            organizationId,
            requestId: dto.requestId,
            employeeId: request.employeeId,
            settings,
            documents,
            exitType: null,
            exitReason: null,
          });

        const data = this.toTrackingUpdateData(currentTracking);

        if (exitType) {
          data.exitType = { id: exitType.id, label: exitType.label };
        }
        if (exitReason) {
          data.exitReason = { id: exitReason.id, label: exitReason.label };
        }
        if (dto.checklistItemIds !== undefined) {
          data.exitChecklist = this.mergeChecklistSelection(
            settings.exitChecklist,
            dto.checklistItemIds,
            data.exitChecklist,
            'Exit checklist item',
          );
        }
        if (dto.complianceChecklistItemIds !== undefined) {
          data.complianceChecklist = this.mergeChecklistSelection(
            documents.complianceChecklist,
            dto.complianceChecklistItemIds,
            data.complianceChecklist,
            'Compliance checklist item',
          );
        }

        await this.exitTrackingRepository.upsertByRequestId(
          organizationId,
          dto.requestId,
          data,
        );
      }

      return this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.updateRequest.name);
    }
  }

  async updateRequestStep(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateExitRequestStepDto,
  ) {
    try {
      await this.findRequestOrFail(organizationId, dto.requestId);
      await this.requestService.updateRequestStep(
        organizationId,
        user,
        dto.requestId,
        {
          stepId: dto.stepId,
          action: dto.action as EmployeeRequestStepAction,
          comment: dto.comment,
        },
      );

      return this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.updateRequestStep.name);
    }
  }

  /** Names the next open step of the exit, and lists the ones after it. */
  private async nudgeEmail(
    organizationId: string,
    requestId: string,
    employeeName?: string | null,
  ) {
    const [tracking, company] = await Promise.all([
      this.exitTrackingRepository.findByRequestId(organizationId, requestId),
      this.notificationService.companyName(organizationId),
    ]);
    const options = {
      firstName: employeeName?.split(' ')[0],
      company,
      canTurnOff: true,
    };
    const steps = tracking?.workflowSteps ?? [];
    const [next, ...later] = steps.filter((step) => !step.isCompleted);
    if (!next)
      return buildMessage(
        {
          group: 'EX',
          subject: 'Before you leave: finish your exit',
          heading: 'Your exit is not finished yet',
          blocks: ['Some of it is still open. Log in to see what is left.'],
          button: 'See my steps',
        },
        options,
      );
    return buildEmail(
      'EX-04',
      {
        step: next.stepName,
        step_text: next.instructions,
        due_date: null,
        steps_done: `${steps.length - later.length - 1} of ${steps.length}`,
      },
      {
        ...options,
        extra: later.length
          ? ['After that:', { steps: later.map((step) => step.stepName) }]
          : [],
      },
    );
  }

  async nudgeExitRequest(
    organizationId: string,
    dto: NudgeExitRequestDto,
    user?: ICurrentUser,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      const isTerminal =
        request.status === EmployeeRequestStatus.APPROVED ||
        request.status === EmployeeRequestStatus.REJECTED ||
        request.status === EmployeeRequestStatus.CANCELLED;

      if (isTerminal) {
        AppResponse.error({
          message: 'Completed exits can no longer be nudged',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const employee = request.employee;
      if (!employee?.email) {
        AppResponse.error({
          message: 'Employee has no email address',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const steps = [...(request.steps ?? [])].sort(
        (a, b) => a.order - b.order,
      );
      const outstandingSteps = steps
        .filter(
          (step) =>
            step.status !== EmployeeRequestStepStatus.APPROVED &&
            step.status !== EmployeeRequestStepStatus.CLOSED,
        )
        .map((step) => step.stepId ?? 'Step')
        .join(', ') || 'remaining steps';

      const nudgedAt = new Date();

      // A reminder is an in-app notification, plus an email if the
      // organization sends them.
      if (
        (await this.notificationService.emailsEnabled(organizationId)) &&
        (
          await this.notificationService.emailAllowed(
            NotificationType.EXIT_REQUEST_NUDGED,
            { employeeEmails: [employee!.email] },
          )
        ).employeeEmails.length > 0
      ) {
        await this.emailService.emailDispatcher({
          to: employee!.email,
          from: 'Foundation HR <no-reply@foundationhr.com>',
          ...(await this.nudgeEmail(
            organizationId,
            dto.requestId,
            employee!.employeeName,
          )),
        });
      }

      this.logger.log(
        `Nudged exit request ${dto.requestId} (${employee!.email}) in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.EXIT_REQUEST_NUDGED,
        subjectEmployeeId: request.employeeId,
        category: NotificationCategory.REQUEST,
        message: `Reminder: complete your exit process. Outstanding steps: ${outstandingSteps}`,
        createdByUserId: user?.userId ?? String(request.employeeId),
        createdByEmail: user?.email ?? employee!.email ?? '',
        actor: {
          id: dto.requestId,
          name: employee!.employeeName ?? null,
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.REQUEST,
          id: dto.requestId,
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.PENDING,
        },
        metadata: { requestId: dto.requestId, outstandingSteps },
        recipientEmails: employee!.email ? [employee!.email] : [],
        // Only the person it is waiting on.
        includeAdmins: false,
        excludeUserIds: user?.userId ? [user.userId] : [],
      });

      await this.activityLogService.record({
        organizationId,
        type: 'exit_nudged',
        action: 'nudged',
        title: 'Exit reminder sent',
        description: `${employee!.employeeName ?? 'The employee'} was reminded to complete their exit process`,
        employee: this.exitEmployee(request),
        actor: await this.activityLogService.actorOf(user),
      });

      await this.exitTrackingRepository.upsertByRequestId(
        organizationId,
        dto.requestId,
        { nudgedAt },
      );

      return {
        requestId: dto.requestId,
        email: employee!.email,
        nudgedAt,
      };
    } catch (error: any) {
      error.location = `OffboardingService.${this.nudgeExitRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: An admin cancels an exit at any stage of its approval,
   * workflow or checklists, until the exit is completed.
   *
   * @throws {404} Exit request not found
   * @throws {400} Exit is already cancelled, rejected or completed
   */
  async cancelRequest(organizationId: string, dto: CancelExitRequestDto) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );
      const tracking = await this.exitTrackingRepository.findByRequestId(
        organizationId,
        dto.requestId,
      );

      if (request.status === EmployeeRequestStatus.CANCELLED) {
        AppResponse.error({
          message: 'This exit is already cancelled',
          status: HttpStatus.BAD_REQUEST,
        });
      }
      if (request.status === EmployeeRequestStatus.REJECTED) {
        AppResponse.error({
          message: 'This exit was rejected and can no longer be cancelled',
          status: HttpStatus.BAD_REQUEST,
        });
      }
      if (tracking?.completedAt) {
        AppResponse.error({
          message:
            'This exit is completed and the employee has left, so it can no longer be cancelled',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      await this.requestService.cancelRequest(
        organizationId,
        dto.requestId,
        { reason: dto.reason },
        { allowApproved: true },
      );

      return this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.cancelRequest.name);
    }
  }

  async updateChecklist(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateExitChecklistDto,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );
      const tracking = await this.resolveTracking(organizationId, request);

      if (tracking.completedAt) {
        AppResponse.error({
          message: 'Completed exits can no longer be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const key = CHECKLIST_KEYS[dto.kind];
      const checklist = this.toChecklistProgress(tracking[key] ?? []);
      const index = checklist.findIndex((item) => item.id === dto.itemId);
      if (index === -1) {
        AppResponse.error({
          message: 'Checklist item not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const now = new Date();
      const itemLabel = checklist[index].label;
      checklist[index] = {
        ...checklist[index],
        completed: dto.completed,
        completedAt: dto.completed ? now : null,
        completedByUserId: dto.completed ? user.userId : null,
        completedByName: dto.completed
          ? ((await this.activityLogService.nameOf(user.userId)) ?? user.email)
          : null,
      };

      const updated = await this.exitTrackingRepository.upsertByRequestId(
        organizationId,
        dto.requestId,
        { [key]: checklist },
      );

      await this.activityLogService.record({
        organizationId,
        type: 'exit_updated',
        action: 'checklist_updated',
        title: dto.completed
          ? 'Exit checklist item completed'
          : 'Exit checklist item reopened',
        description: `${request.employee?.employeeName ?? request.employeeId}'s exit checklist item "${itemLabel}" was ${dto.completed ? 'completed' : 'reopened'}`,
        employee: this.exitEmployee(request),
        actor: await this.activityLogService.actorOf(user),
      });

      return this.toExitDetailView(
        await this.requestService.getRequest(organizationId, dto.requestId),
        updated,
      );
    } catch (error: unknown) {
      this.handleError(error, this.updateChecklist.name);
    }
  }

  /**
   * @Responsibility: The signed-in employee updates a document on their own
   * exit: uploads the signed copy (attachmentUrl), marks it signed or done.
   *
   * @throws {400} No employee record, or the exit is cancelled or rejected
   * @throws {404} Exit request or document not found, or not the employee's own
   */
  async updateYourDocument(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateExitDocumentDto,
  ) {
    try {
      const employeeId = this.requireEmployeeId(user);
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      if (request.employeeId !== employeeId) {
        AppResponse.error({
          message: 'Exit request not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      if (
        request.status === EmployeeRequestStatus.CANCELLED ||
        request.status === EmployeeRequestStatus.REJECTED
      ) {
        AppResponse.error({
          message: 'Documents on a cancelled or rejected exit cannot be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      await this.updateDocument(organizationId, dto);

      return await this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.updateYourDocument.name);
    }
  }

  async updateDocument(
    organizationId: string,
    dto: UpdateExitDocumentDto,
    user?: ICurrentUser,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );
      const tracking = await this.resolveTracking(organizationId, request);

      if (tracking.completedAt) {
        AppResponse.error({
          message: 'Completed exits can no longer be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const documents = this.toDocumentProgress(
        tracking.employerDocuments ?? [],
      );
      const index = documents.findIndex(
        (document) => document.id === dto.documentId,
      );
      if (index === -1) {
        AppResponse.error({
          message: 'Exit document not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const document = documents[index];
      const completed =
        dto.completed !== undefined ? dto.completed : document.completed;
      const updatedDocument = {
        ...document,
        completed,
        completedAt:
          completed && !document.completed ? new Date() : document.completedAt,
        attachmentUrl:
          dto.attachmentUrl !== undefined
            ? dto.attachmentUrl
            : document.attachmentUrl,
        signed: dto.signed !== undefined ? dto.signed : document.signed,
      };

      if (!completed) {
        updatedDocument.completedAt = null;
      }

      documents[index] = updatedDocument;

      const updated = await this.exitTrackingRepository.upsertByRequestId(
        organizationId,
        dto.requestId,
        { employerDocuments: documents },
      );

      if (completed !== document.completed) {
        await this.activityLogService.record({
          organizationId,
          type: 'exit_updated',
          action: 'document_updated',
          title: completed
            ? 'Exit document completed'
            : 'Exit document reopened',
          description: `${request.employee?.employeeName ?? request.employeeId}'s exit document "${document.name}" was ${completed ? 'completed' : 'reopened'}`,
          employee: this.exitEmployee(request),
          actor: await this.activityLogService.actorOf(user),
        });
      }

      return this.toExitDetailView(
        await this.requestService.getRequest(organizationId, dto.requestId),
        updated,
      );
    } catch (error: unknown) {
      this.handleError(error, this.updateDocument.name);
    }
  }

  async completeRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: CompleteExitRequestDto,
  ) {
    try {
      const request = await this.findRequestOrFail(
        organizationId,
        dto.requestId,
      );

      if (request.status !== EmployeeRequestStatus.APPROVED) {
        AppResponse.error({
          message: 'Only approved exit requests can be completed',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const tracking = await this.resolveTracking(organizationId, request);
      if (!tracking.completedAt) {
        this.assertExitReadyToComplete(tracking);

        const completedAt = new Date();
        tracking.completedAt = completedAt;
        tracking.completedByUserId = user.userId;
        tracking.completedByName =
          (await this.activityLogService.nameOf(user.userId)) ?? user.email;

        await this.exitTrackingRepository.upsertByRequestId(
          organizationId,
          dto.requestId,
          this.toTrackingUpdateData(tracking),
        );
      }

      await this.terminateEmployee(organizationId, request.employeeId);

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.OFFBOARDING_COMPLETED,
        subjectEmployeeId: request.employeeId,
        category: NotificationCategory.OFFBOARDING,
        message: `${request.employee?.employeeName ?? request.employeeId}'s offboarding was completed`,
        createdByUserId: user.userId,
        createdByEmail: user.email,
        actor: {
          id: request.employeeId,
          name: request.employee?.employeeName ?? null,
          avatarUrl: request.employee?.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.OFFBOARDING,
          id: dto.requestId,
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.RESOLVED,
        },
        metadata: {
          status: EmployeeRequestStatus.APPROVED,
        },
        recipientEmails: request.employee?.email
          ? [request.employee.email]
          : [],
        excludeUserIds: [user.userId],
      });

      this.logger.log(
        `Completed exit request ${dto.requestId} in org ${organizationId}`,
      );

      return this.retrieveRequest(organizationId, {
        requestId: dto.requestId,
      });
    } catch (error: unknown) {
      this.handleError(error, this.completeRequest.name);
    }
  }

  async getSummary(organizationId: string, query: ExitSummaryQueryDto) {
    try {
      const duration = query.duration ?? ExitSummaryDuration.TWELVE_MONTHS;
      const exitTypeId = query.exitTypeId?.trim() || null;
      const exitReasonId = query.exitReasonId?.trim() || null;
      const departmentCode = query.departmentCode?.trim() || null;

      // An MSS admin's figures only cover their direct reports.
      const reportIds = await MssContext.employeeIds();

      const [requests, allEmployees, departments, settings] = await Promise.all([
        this.requestRepository.findAll(
          {
            organizationId,
            requestType: RequestType.EMPLOYEE_TERMINATION,
            ...(reportIds && { employeeId: { $in: reportIds } }),
            ...(departmentCode && {
              'employee.departmentCode': departmentCode,
            }),
          },
          { createdAt: -1 },
        ),
        this.employeeRepository.findByOrganization(
          organizationId,
          'status departmentCode',
        ),
        this.organizationDepartmentRepository.findByOrganization(
          organizationId,
          'code name',
        ),
        this.getOffboardingSettings(organizationId),
      ]);
      const employees = reportIds
        ? allEmployees.filter((employee) =>
            reportIds.includes(String(employee._id)),
          )
        : allEmployees;
      const requestIds = requests.map((request) => String(request._id));
      const trackings = await this.exitTrackingRepository.findByRequestIds(
        organizationId,
        requestIds,
      );
      const trackingMap = new Map(
        trackings.map((tracking) => [tracking.requestId, tracking]),
      );
      const departmentNames = new Map(
        departments.map((department) => [department.code, department.name]),
      );

      const today = this.startOfDay(new Date());
      const { windowStart, windowEnd, buckets } = this.buildSummaryBuckets(
        duration,
        today,
      );
      const upcomingEnd = this.addDays(today, SUMMARY_UPCOMING_DAYS);

      const counts = EXIT_REQUEST_STATUSES.reduce(
        (acc, status) => {
          acc[status] = 0;
          return acc;
        },
        {} as Record<ExitRequestStatus, number>,
      );

      // Every configured exit type is listed, even with no exits.
      const typeTotals = new Map<string, { label: string; count: number }>(
        (settings?.offboardingTypes ?? []).map((type) => [
          type.id,
          { label: type.label, count: 0 },
        ]),
      );
      const reasonTotals = new Map<string, { label: string; count: number }>();
      const departmentCounts = new Map<string, number>();
      const chartCounts = buckets.map(() => new Map<string, number>());
      const upcoming: Record<string, any>[] = [];
      let total = 0;
      let exitsInPeriod = 0;

      for (const request of requests) {
        const tracking = trackingMap.get(String(request._id));
        const type = this.resolveExitType(request, tracking);
        const reason = this.resolveExitReason(request, tracking);
        if (exitTypeId && type?.id !== exitTypeId) continue;
        if (exitReasonId && reason?.id !== exitReasonId) continue;

        const status = this.toExitStatus(request.status, tracking);

        // Attrition counts the people who actually left during the period.
        const completedAt = tracking?.completedAt
          ? new Date(tracking.completedAt)
          : null;
        if (
          status === ExitRequestStatus.COMPLETED &&
          completedAt &&
          completedAt >= windowStart &&
          completedAt <= windowEnd
        ) {
          exitsInPeriod += 1;
        }

        const lastWorkingDay = this.getLastWorkingDay(request);
        const lastWorkingDate = this.parseDate(lastWorkingDay ?? undefined);
        if (
          lastWorkingDay &&
          lastWorkingDate &&
          (status === ExitRequestStatus.PENDING ||
            status === ExitRequestStatus.IN_PROGRESS) &&
          lastWorkingDate >= today &&
          lastWorkingDate <= upcomingEnd
        ) {
          upcoming.push({
            id: String(request._id),
            employee: this.toEmployeeView(request.employee, request.employeeId),
            exitType: type,
            exitReason: reason,
            lastWorkingDay,
            daysUntil: this.daysBetween(today, lastWorkingDate),
            status,
          });
        }

        // Everything else covers exits requested during the period.
        const createdAt = request.createdAt ? new Date(request.createdAt) : null;
        if (!createdAt || createdAt < windowStart || createdAt > windowEnd) {
          continue;
        }

        counts[status] += 1;

        // Cancelled and rejected requests never became exits, so total and
        // every breakdown leave them out; they only show in their own counts.
        if (
          status === ExitRequestStatus.CANCELLED ||
          status === ExitRequestStatus.REJECTED
        ) {
          continue;
        }

        total += 1;

        const typeKey = type?.id ?? UNSPECIFIED_KEY;
        const typeEntry = typeTotals.get(typeKey) ?? {
          label: type?.label ?? 'Unspecified',
          count: 0,
        };
        typeEntry.count += 1;
        typeTotals.set(typeKey, typeEntry);

        const reasonKey = reason?.id ?? reason?.label ?? UNSPECIFIED_KEY;
        const reasonEntry = reasonTotals.get(reasonKey) ?? {
          label: reason?.label ?? 'Unspecified',
          count: 0,
        };
        reasonEntry.count += 1;
        reasonTotals.set(reasonKey, reasonEntry);

        this.increment(
          departmentCounts,
          request.employee?.departmentCode ?? UNSPECIFIED_KEY,
        );

        const bucketIndex = buckets.findIndex(
          (bucket) => createdAt >= bucket.start && createdAt <= bucket.end,
        );
        if (bucketIndex >= 0) {
          this.increment(chartCounts[bucketIndex], typeKey);
        }
      }

      upcoming.sort((a, b) =>
        String(a.lastWorkingDay).localeCompare(String(b.lastWorkingDay)),
      );

      const headcount = employees.filter(
        (employee) =>
          employee.status !== EmployeeStatus.DRAFT &&
          (!departmentCode || employee.departmentCode === departmentCode),
      ).length;

      const toId = (key: string) => (key === UNSPECIFIED_KEY ? null : key);
      const typeKeys = [...typeTotals.keys()];
      const chart = buckets.map((bucket, index) => {
        const bucketCounts = chartCounts[index];
        return {
          date: bucket.start.toISOString(),
          total: [...bucketCounts.values()].reduce((sum, n) => sum + n, 0),
          exitTypes: Object.fromEntries(
            typeKeys.map((key) => [key, bucketCounts.get(key) ?? 0]),
          ),
        };
      });

      const exitTypeTotals = [...typeTotals.entries()].map(
        ([key, entry]) => ({
          exitTypeId: toId(key),
          label: entry.label,
          count: entry.count,
        }),
      );
      const exitReasonTotals = [...reasonTotals.entries()]
        .map(([key, entry]) => ({
          exitReasonId: toId(key),
          label: entry.label,
          count: entry.count,
        }))
        .sort((a, b) => b.count - a.count);
      const departmentExits = [...departmentCounts.entries()]
        .map(([code, count]) => ({
          departmentCode: toId(code),
          department:
            code === UNSPECIFIED_KEY
              ? 'Unspecified'
              : (departmentNames.get(code) ?? code),
          count,
        }))
        .sort((a, b) => b.count - a.count);

      return {
        duration,
        period: {
          startDate: windowStart.toISOString(),
          endDate: windowEnd.toISOString(),
          groupBy: this.summaryGroupBy(duration),
        },
        total,
        pending: counts[ExitRequestStatus.PENDING],
        inProgress: counts[ExitRequestStatus.IN_PROGRESS],
        completed: counts[ExitRequestStatus.COMPLETED],
        cancelled: counts[ExitRequestStatus.CANCELLED],
        rejected: counts[ExitRequestStatus.REJECTED],
        onExit:
          counts[ExitRequestStatus.PENDING] +
          counts[ExitRequestStatus.IN_PROGRESS],
        attritionRate: headcount
          ? Math.round((exitsInPeriod / headcount) * 1000) / 10
          : 0,
        upcomingExits: upcoming,
        chart,
        exitTypeTotals,
        exitReasonTotals,
        departmentExits,
      };
    } catch (error: unknown) {
      this.handleError(error, this.getSummary.name);
    }
  }

  private summaryGroupBy(duration: ExitSummaryDuration) {
    switch (duration) {
      case ExitSummaryDuration.SEVEN_DAYS:
        return 'day';
      case ExitSummaryDuration.THIRTY_DAYS:
        return 'week';
      default:
        return 'month';
    }
  }

  /**
   * The summary window ends today. 12 months is split by calendar month,
   * 30 days into weeks counted back from today, and 7 days by day.
   */
  private buildSummaryBuckets(duration: ExitSummaryDuration, today: Date) {
    const endOfDay = (date: Date) =>
      new Date(this.addDays(date, 1).getTime() - 1);
    const buckets: { start: Date; end: Date }[] = [];

    if (duration === ExitSummaryDuration.TWELVE_MONTHS) {
      for (let offset = 11; offset >= 0; offset -= 1) {
        const start = new Date(today.getFullYear(), today.getMonth() - offset, 1);
        const end = new Date(
          new Date(start.getFullYear(), start.getMonth() + 1, 1).getTime() - 1,
        );
        buckets.push({ start, end });
      }
    } else {
      const days = duration === ExitSummaryDuration.SEVEN_DAYS ? 7 : 30;
      const step = duration === ExitSummaryDuration.SEVEN_DAYS ? 1 : 7;
      const first = this.addDays(today, -(days - 1));
      for (let offset = 0; offset < days; offset += step) {
        const start = this.addDays(first, offset);
        const last = this.addDays(start, Math.min(step, days - offset) - 1);
        buckets.push({ start, end: endOfDay(last) });
      }
    }

    return {
      windowStart: buckets[0].start,
      windowEnd: buckets[buckets.length - 1].end,
      buckets,
    };
  }

  private increment(counts: Map<string, number>, key: string) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  private async buildRequestWhere(
    organizationId: string,
    query: ExitRequestFilters,
  ): Promise<MongoFilter> {
    const conditions: Record<string, unknown>[] = [
      { organizationId },
      { requestType: RequestType.EMPLOYEE_TERMINATION },
    ];

    // An MSS admin only sees their direct reports' exits.
    const reportIds = await MssContext.employeeIds();
    if (reportIds) {
      conditions.push({ employeeId: { $in: reportIds } });
    }

    if (query.employeeId) {
      conditions.push({ employeeId: query.employeeId });
    }

    if (query.offboardingTypeId?.trim()) {
      // The off-boarding type is kept on the exit's tracking record.
      const requestIds = await this.exitTrackingRepository.findRequestIds(
        organizationId,
        { 'exitType.id': query.offboardingTypeId.trim() },
      );
      conditions.push({ _id: { $in: requestIds } });
    }

    if (query.search?.trim()) {
      const search = this.escapeRegex(query.search.trim());
      const regex = { $regex: search, $options: 'i' };
      // Exit type and reason labels are kept on the tracking record.
      const trackingMatches = await this.exitTrackingRepository.findRequestIds(
        organizationId,
        {
          $or: [{ 'exitType.label': regex }, { 'exitReason.label': regex }],
        },
      );
      conditions.push({
        $or: [
          { 'employee.employeeName': regex },
          { 'employee.email': regex },
          { 'employee.employeeUniqueId': regex },
          { workflowName: regex },
          { reason: regex },
          { 'details.reasonForTermination': regex },
          ...(trackingMatches.length > 0
            ? [{ _id: { $in: trackingMatches } }]
            : []),
        ],
      });
    }

    if (query.status) {
      const completedIds =
        await this.exitTrackingRepository.findCompletedRequestIds(
          organizationId,
        );

      switch (query.status) {
        case ExitRequestStatus.PENDING:
          conditions.push({ status: EmployeeRequestStatus.PENDING });
          break;
        case ExitRequestStatus.IN_PROGRESS: {
          conditions.push({
            status: {
              $in: [
                EmployeeRequestStatus.IN_PROGRESS,
                EmployeeRequestStatus.APPROVED,
              ],
            },
          });
          if (completedIds.length > 0) {
            conditions.push({ _id: { $nin: completedIds } });
          }
          break;
        }
        case ExitRequestStatus.COMPLETED:
          conditions.push({ _id: { $in: completedIds } });
          break;
        case ExitRequestStatus.CANCELLED:
          conditions.push({ status: EmployeeRequestStatus.CANCELLED });
          break;
        case ExitRequestStatus.REJECTED:
          conditions.push({ status: EmployeeRequestStatus.REJECTED });
          break;
      }
    }

    const lastWorkingDay: Record<string, string> = {};
    if (query.lastWorkingDayFrom) {
      lastWorkingDay.$gte = query.lastWorkingDayFrom;
    }
    if (query.lastWorkingDayTo) {
      // Stored values are ISO date-times (older ones YYYY-MM-DD), so include
      // the whole of the "to" day.
      lastWorkingDay.$lte = `${query.lastWorkingDayTo}T23:59:59.999Z`;
    }
    if (Object.keys(lastWorkingDay).length > 0) {
      conditions.push({ 'details.terminationDate': lastWorkingDay });
    }

    const createdAt: Record<string, Date> = {};
    const requestedFrom = this.parseDate(query.requestedFrom);
    const requestedTo = this.parseDate(query.requestedTo, true);
    if (requestedFrom) createdAt.$gte = requestedFrom;
    if (requestedTo) createdAt.$lte = requestedTo;
    if (Object.keys(createdAt).length > 0) {
      conditions.push({ createdAt });
    }

    const exitStartDate: Record<string, Date> = {};
    const exitStartDateFrom = this.parseDate(query.exitStartDateFrom);
    const exitStartDateTo = this.parseDate(query.exitStartDateTo, true);
    if (exitStartDateFrom) exitStartDate.$gte = exitStartDateFrom;
    if (exitStartDateTo) exitStartDate.$lte = exitStartDateTo;
    if (Object.keys(exitStartDate).length > 0) {
      conditions.push({ effectiveDate: exitStartDate });
    }

    if (query.role?.trim()) {
      conditions.push({ 'employee.jobTitle': query.role.trim() });
    }

    if (query.department?.trim()) {
      const department = query.department.trim();
      conditions.push({
        $or: [
          { 'employee.department': department },
          { 'employee.departmentCode': department },
        ],
      });
    }

    return { $and: conditions } as MongoFilter;
  }

  private toExitListItem(
    request: EmployeeRequestDocument,
    tracking?: ExitTrackingDocument,
    defaultInternalVerifications: { completed: boolean }[] = [],
  ) {
    const internalVerifications =
      tracking &&
      !tracking.completedAt &&
      (tracking.internalVerifications ?? []).length === 0
        ? defaultInternalVerifications
        : (tracking?.internalVerifications ?? []);
    const details = (request.details ?? {}) as Record<string, unknown>;
    const steps = [...(request.steps ?? [])].sort((a, b) => a.order - b.order);
    const approvedSteps = steps.filter(
      (step) => step.status === EmployeeRequestStepStatus.APPROVED,
    ).length;
    const activeIndex = this.findActiveStepIndex(steps);
    const activeStep = activeIndex === -1 ? null : steps[activeIndex];
    const isTerminal =
      request.status === EmployeeRequestStatus.APPROVED ||
      request.status === EmployeeRequestStatus.REJECTED ||
      request.status === EmployeeRequestStatus.CANCELLED;

    return {
      id: String(request._id),
      employee: this.toEmployeeView(request.employee, request.employeeId),
      exitType: this.resolveExitType(request, tracking),
      exitReason: this.resolveExitReason(request, tracking),
      lastWorkingDay:
        this.detailString(details, 'terminationDate') ??
        this.formatDateTime(request.effectiveDate),
      terminationType: this.detailString(details, 'terminationType'),
      exitInterviewDate: this.detailString(details, 'exitInterviewDate'),
      status: this.toExitStatus(request.status, tracking),
      requestStatus: request.status,
      workflow: {
        id: request.workflowId,
        name: request.workflowName,
      },
      currentStep:
        activeStep && !isTerminal
          ? {
              stepId: activeStep.stepId,
              responsibleParty: activeStep.responsibleParty ?? null,
              number: activeIndex + 1,
              order: activeStep.order,
              total: steps.length,
            }
          : null,
      progress:
        steps.length === 0
          ? 0
          : Math.round((approvedSteps / steps.length) * 100),
      initiatedBy: tracking?.initiatedBy ?? null,
      initiatedAt: this.formatDateTime(tracking?.initiatedAt),
      workflowProgress: tracking
        ? this.workflowProgressPercent(tracking.workflowSteps ?? [])
        : null,
      checklistProgress: tracking
        ? this.progressPercent(tracking.exitChecklist)
        : null,
      complianceProgress: tracking
        ? this.progressPercent(tracking.complianceChecklist)
        : null,
      internalVerificationProgress: tracking
        ? this.progressPercent(tracking.internalVerifications ?? [])
        : null,
      documentsProgress: tracking
        ? this.progressPercent(tracking.employerDocuments)
        : null,
      canCancel: this.canCancelExit(request.status, tracking),
      checklistSummary: this.toChecklistSummary(
        tracking?.exitChecklist ?? [],
        tracking?.complianceChecklist ?? [],
        internalVerifications,
      ),
      documentsSummary: this.countCompleted(tracking?.employerDocuments ?? []),
      requestedAt: this.formatDateTime(request.createdAt),
      submittedAt: this.formatDateTime(request.submittedAt),
      completedAt: this.formatDateTime(tracking?.completedAt),
      updatedAt: this.formatDateTime(request.updatedAt),
    };
  }

  /**
   * @Responsibility: Completed and total counts for each checklist of an exit,
   * and for the three combined. An item counts as completed when its
   * completed flag is true.
   */
  private toChecklistSummary(
    exitChecklist: { completed?: boolean }[],
    complianceChecklist: { completed?: boolean }[],
    internalVerifications: { completed?: boolean }[],
  ) {
    return {
      ...this.countCompleted([
        ...exitChecklist,
        ...complianceChecklist,
        ...internalVerifications,
      ]),
      exitChecklist: this.countCompleted(exitChecklist),
      complianceChecklist: this.countCompleted(complianceChecklist),
      internalVerifications: this.countCompleted(internalVerifications),
    };
  }

  private countCompleted(items: { completed?: boolean }[]) {
    return {
      completed: items.filter((item) => item.completed === true).length,
      total: items.length,
    };
  }

  private toExitDetailView(
    request: Record<string, any>,
    tracking?: ExitTrackingDocument | Record<string, any>,
  ) {
    const details = (request.details ?? {}) as Record<string, unknown>;
    const exitType =
      tracking?.exitType ?? this.resolveExitTypeFromDetails(details);
    const exitReason =
      tracking?.exitReason ?? this.resolveExitReasonFromDetails(details);
    const exitChecklist = this.toChecklistProgress(
      tracking?.exitChecklist ?? [],
    );
    const complianceChecklist = this.toChecklistProgress(
      tracking?.complianceChecklist ?? [],
    );
    const internalVerifications = this.toChecklistProgress(
      tracking?.internalVerifications ?? [],
    );
    const employerDocuments = this.toDocumentProgress(
      tracking?.employerDocuments ?? [],
    );

    return {
      ...request,
      status: this.toExitStatus(request.status, tracking),
      requestStatus: request.status,
      requestCompletedAt: request.completedAt ?? null,
      exitType,
      exitReason,
      lastWorkingDay:
        this.detailString(details, 'terminationDate') ??
        request.effectiveDate ??
        null,
      terminationType: this.detailString(details, 'terminationType'),
      reasonForTermination:
        this.detailString(details, 'reasonForTermination') ??
        request.reason ??
        null,
      exitInterviewDate: this.detailString(details, 'exitInterviewDate'),
      initiatedBy: tracking?.initiatedBy ?? null,
      initiator: tracking?.initiator
        ? {
            id: tracking.initiator.id,
            name: tracking.initiator.name ?? null,
          }
        : null,
      initiatedAt: this.formatDateTime(tracking?.initiatedAt),
      workflow: this.toExitWorkflowView(
        tracking,
        this.detailString(details, 'terminationDate') ??
          this.formatDateTime(request.effectiveDate),
      ),
      exitChecklist,
      complianceChecklist,
      internalVerifications,
      employerDocuments,
      checklistProgress: this.progressPercent(exitChecklist),
      complianceProgress: this.progressPercent(complianceChecklist),
      internalVerificationProgress: this.progressPercent(internalVerifications),
      documentsProgress: this.progressPercent(employerDocuments),
      completedAt: this.formatDateTime(tracking?.completedAt),
      completedByUserId: tracking?.completedByUserId ?? null,
      completedByName: tracking?.completedByName ?? null,
      canComplete:
        request.status === EmployeeRequestStatus.APPROVED &&
        !tracking?.completedAt,
      canCancel: this.canCancelExit(request.status, tracking),
    };
  }

  private async buildDefaultTracking(
    organizationId: string,
    requestId: string,
    employeeId: string,
  ) {
    const [settings, documents] = await Promise.all([
      this.getOffboardingSettings(organizationId),
      this.getOffboardingDocumentsSettings(organizationId),
    ]);

    return this.buildTrackingSnapshot({
      organizationId,
      requestId,
      employeeId,
      settings,
      documents,
      exitType: null,
      exitReason: null,
    });
  }

  private buildTrackingSnapshot(input: {
    organizationId: string;
    requestId: string;
    employeeId: string;
    settings: OffboardingSettingsView;
    documents: OffboardingDocumentsSettingsView;
    exitType: OffboardingTypeView | null;
    exitReason: ExitReasonView | null;
    checklistItemIds?: string[];
    complianceChecklistItemIds?: string[];
  }): Record<string, any> {
    const exitChecklist = this.selectChecklistItems(
      input.settings.exitChecklist,
      input.checklistItemIds,
      'Exit checklist item',
    );
    const complianceChecklist = this.selectChecklistItems(
      input.documents.complianceChecklist,
      input.complianceChecklistItemIds,
      'Compliance checklist item',
    );
    const internalVerifications = (
      input.documents.internalVerifications ?? []
    ).filter((item) => item.selected !== false);

    return {
      organizationId: input.organizationId,
      requestId: input.requestId,
      employeeId: input.employeeId,
      exitType: input.exitType
        ? { id: input.exitType.id, label: input.exitType.label }
        : null,
      exitReason: input.exitReason
        ? { id: input.exitReason.id, label: input.exitReason.label }
        : null,
      exitChecklist: exitChecklist.map((item) => ({
        id: item.id,
        label: item.label,
        description: item.description ?? null,
        completed: false,
        completedAt: null,
        completedByUserId: null,
        completedByName: null,
      })),
      complianceChecklist: complianceChecklist.map((item) => ({
        id: item.id,
        label: item.label,
        description: item.description ?? null,
        completed: false,
        completedAt: null,
        completedByUserId: null,
        completedByName: null,
      })),
      internalVerifications: internalVerifications.map((item) =>
        this.toNewChecklistProgress(item),
      ),
      employerDocuments: input.documents.employerExitDocuments.map(
        (document) => ({
          id: document.id,
          name: document.name,
          url: document.url ?? null,
          fileType: document.fileType ?? null,
          requiresSignature: document.requiresSignature ?? false,
          completed: false,
          attachmentUrl: null,
          signed: false,
          completedAt: null,
        }),
      ),
      completedAt: null,
      completedByUserId: null,
      completedByName: null,
    };
  }

  private async resolveTracking(
    organizationId: string,
    request: EmployeeRequestDocument,
  ) {
    return this.loadTracking(
      organizationId,
      String(request._id),
      request.employeeId,
    );
  }

  /**
   * @Responsibility: An exit's tracking record, built from settings when it
   * has none, and filled in from the current document settings:
   * - an employer document with no file takes the file the admin uploaded in
   *   settings, which may have been uploaded after the exit started;
   * - an open exit that predates internal verifications gets them.
   */
  private async loadTracking(
    organizationId: string,
    requestId: string,
    employeeId: string,
  ): Promise<Record<string, any>> {
    const stored = await this.exitTrackingRepository.findByRequestId(
      organizationId,
      requestId,
    );
    const tracking: Record<string, any> = stored
      ? typeof (stored as any).toObject === 'function'
        ? (stored as any).toObject()
        : { ...stored }
      : await this.buildDefaultTracking(organizationId, requestId, employeeId);

    const documents = await this.getOffboardingDocumentsSettings(
      organizationId,
    );
    const settingsDocuments = new Map(
      (documents.employerExitDocuments ?? []).map((document) => [
        document.id,
        document,
      ]),
    );

    tracking.employerDocuments = (tracking.employerDocuments ?? []).map(
      (document: any) => {
        const fromSettings = settingsDocuments.get(document.id);
        return {
          ...document,
          url: document.url ?? fromSettings?.url ?? null,
          fileType: document.fileType ?? fromSettings?.fileType ?? null,
        };
      },
    );

    if (
      !tracking.completedAt &&
      (tracking.internalVerifications ?? []).length === 0
    ) {
      tracking.internalVerifications = (documents.internalVerifications ?? [])
        .filter((item) => item.selected !== false)
        .map((item) => this.toNewChecklistProgress(item));
    }

    return tracking;
  }

  private toNewChecklistProgress(item: ExitChecklistView) {
    return {
      id: item.id,
      label: item.label,
      description: item.description ?? null,
      completed: false,
      completedAt: null,
      completedByUserId: null,
      completedByName: null,
    };
  }

  private toTrackingUpdateData(tracking: Record<string, any>) {
    return {
      initiatedBy: tracking.initiatedBy ?? null,
      initiator: tracking.initiator
        ? { id: tracking.initiator.id, name: tracking.initiator.name ?? null }
        : null,
      initiatedAt: tracking.initiatedAt ?? null,
      workflowSteps: this.toWorkflowStepData(tracking.workflowSteps ?? []),
      exitType: tracking.exitType ?? null,
      exitReason: tracking.exitReason ?? null,
      exitChecklist: this.toChecklistProgress(tracking.exitChecklist ?? []),
      complianceChecklist: this.toChecklistProgress(
        tracking.complianceChecklist ?? [],
      ),
      internalVerifications: this.toChecklistProgress(
        tracking.internalVerifications ?? [],
      ),
      employerDocuments: this.toDocumentProgress(
        tracking.employerDocuments ?? [],
      ),
      completedAt: tracking.completedAt ?? null,
      completedByUserId: tracking.completedByUserId ?? null,
      completedByName: tracking.completedByName ?? null,
    };
  }

  private toWorkflowStepData(items: any[]): ExitWorkflowStepData[] {
    return (items ?? []).map((item) => ({
      stepId: item.stepId,
      stepName: item.stepName,
      responsibleParty: item.responsibleParty ?? null,
      taskType: item.taskType ?? null,
      dueDate: item.dueDate ?? null,
      instructions: item.instructions ?? null,
      attachmentUrls: [...(item.attachmentUrls ?? [])],
      isSystem: item.isSystem ?? false,
      isCompleted: item.isCompleted ?? false,
      startedAt: item.startedAt ?? null,
      completedAt: item.completedAt ?? null,
      completedByUserId: item.completedByUserId ?? null,
      completionRequirements: (item.completionRequirements ?? []).map(
        (requirement: any) => ({
          step: requirement.step,
          isCompleted: requirement.isCompleted ?? false,
          completedAt: requirement.completedAt ?? null,
        }),
      ),
    }));
  }

  private workflowProgressPercent(items: any[]): number {
    if (!items || items.length === 0) {
      return 0;
    }

    const completed = items.filter((item) => item.isCompleted).length;
    return Math.round((completed / items.length) * 100);
  }

  /**
   * @Responsibility: Present an exit's copy of the off-boarding workflow,
   * with each step's due date worked out from the last working day (or from
   * when the exit was started, for `on_exit_initiation`). Like onboarding, a
   * step is locked while an earlier step is still open.
   */
  private toExitWorkflowView(
    tracking: ExitTrackingDocument | Record<string, any> | undefined,
    lastWorkingDay: string | null,
  ) {
    const steps = this.toWorkflowStepData(tracking?.workflowSteps ?? []);
    const initiatedAt: Date | null = tracking?.initiatedAt
      ? new Date(tracking.initiatedAt)
      : null;
    const lastDay = this.parseDate(lastWorkingDay ?? undefined);
    const now = new Date();
    const firstOpenIndex = steps.findIndex((step) => !step.isCompleted);
    const completedSteps = steps.filter((step) => step.isCompleted).length;

    return {
      progress: this.workflowProgressPercent(steps),
      completedSteps,
      totalSteps: steps.length,
      currentStepId: firstOpenIndex === -1 ? null : steps[firstOpenIndex].stepId,
      steps: steps.map((step, index) => {
        const blockingStep = steps
          .slice(0, index)
          .reverse()
          .find((previous) => !previous.isCompleted);
        const isLocked = !step.isCompleted && Boolean(blockingStep);
        const resolvedDueDate = this.resolveWorkflowDueDate(
          step.dueDate,
          initiatedAt,
          lastDay,
        );

        return {
          id: step.stepId,
          stepName: step.stepName,
          responsibleParty: step.responsibleParty,
          taskType: step.taskType,
          dueDate: step.dueDate,
          resolvedDueDate: this.formatDateTime(resolvedDueDate),
          isOverdue: Boolean(
            resolvedDueDate && !step.isCompleted && resolvedDueDate < now,
          ),
          instructions: step.instructions,
          attachmentUrls: step.attachmentUrls,
          completionRequirements: step.completionRequirements.map(
            (requirement) => ({
              step: requirement.step,
              isCompleted: requirement.isCompleted,
              completedAt: this.formatDateTime(requirement.completedAt),
            }),
          ),
          isSystem: step.isSystem,
          isCompleted: step.isCompleted,
          isLocked,
          lockReason: isLocked
            ? `Locked until ${blockingStep!.stepName} is complete`
            : null,
          startedAt: this.formatDateTime(step.startedAt),
          completedAt: this.formatDateTime(step.completedAt),
        };
      }),
    };
  }

  /**
   * @Responsibility: Turn an off-boarding due date into an exact moment. Due
   * dates count whole days from the last working day (same time of day), except
   * `on_exit_initiation`, which is when the exit was started.
   */
  private resolveWorkflowDueDate(
    dueDate: string | null,
    initiatedAt: Date | null,
    lastWorkingDay: Date | null,
  ): Date | null {
    if (!dueDate) {
      return null;
    }

    if (dueDate === DueDate.ON_EXIT_INITIATION) {
      return initiatedAt;
    }

    const offset = OFFBOARDING_DUE_DATE_OFFSETS[dueDate as DueDate];
    if (offset === undefined || !lastWorkingDay) {
      return null;
    }

    return this.addDays(lastWorkingDay, offset);
  }

  private getEmployeeName(employee: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  }): string | null {
    const name = [employee.firstName, employee.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    return name || employee.email || null;
  }

  private toChecklistProgress(items: any[]) {
    return (items ?? []).map((item) => ({
      id: item.id,
      label: item.label,
      description: item.description ?? null,
      completed: item.completed ?? false,
      completedAt: item.completedAt ?? null,
      completedByUserId: item.completedByUserId ?? null,
      completedByName: item.completedByName ?? null,
    }));
  }

  private toDocumentProgress(items: any[]) {
    return (items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      url: item.url ?? null,
      fileType: item.fileType ?? null,
      requiresSignature: item.requiresSignature ?? false,
      completed: item.completed ?? false,
      attachmentUrl: item.attachmentUrl ?? null,
      signed: item.signed ?? false,
      completedAt: item.completedAt ?? null,
    }));
  }

  private mergeChecklistSelection(
    items: ExitChecklistView[],
    ids: string[] | undefined,
    existing: any[],
    label: string,
  ) {
    const previous = new Map((existing ?? []).map((item) => [item.id, item]));
    return this.selectChecklistItems(items, ids, label).map((item) => {
      const previousItem = previous.get(item.id);
      return {
        id: item.id,
        label: item.label,
        description: item.description ?? null,
        completed: previousItem?.completed ?? false,
        completedAt: previousItem?.completedAt ?? null,
        completedByUserId: previousItem?.completedByUserId ?? null,
        completedByName: previousItem?.completedByName ?? null,
      };
    });
  }

  private selectChecklistItems(
    items: ExitChecklistView[],
    ids: string[] | undefined,
    label: string,
  ): ExitChecklistView[] {
    if (!ids || ids.length === 0) {
      return (items ?? []).filter((item) => item.selected !== false);
    }

    const itemMap = new Map((items ?? []).map((item) => [item.id, item]));
    return ids.map((id) => {
      const item = itemMap.get(id);
      if (!item) {
        AppResponse.error({
          message: `${label} not found`,
          status: HttpStatus.NOT_FOUND,
        });
      }
      return item!;
    });
  }

  private assertExitReadyToComplete(tracking: Record<string, any>) {
    const checklistItems = [
      ...(tracking.exitChecklist ?? []),
      ...(tracking.complianceChecklist ?? []),
      ...(tracking.internalVerifications ?? []),
    ];
    const incompleteChecklist = checklistItems.some((item) => !item.completed);
    const incompleteDocuments = (tracking.employerDocuments ?? []).some(
      (document: any) =>
        !document.completed || (document.requiresSignature && !document.signed),
    );

    if (incompleteChecklist || incompleteDocuments) {
      AppResponse.error({
        message:
          'Complete all exit checklist items, compliance checks, internal verifications and required documents before completing this exit',
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  private async terminateEmployee(organizationId: string, employeeId: string) {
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

    // Clearing the refresh tokens ends every session the employee has.
    await this.employeeRepository.updateById(employeeId, {
      status: EmployeeStatus.TERMINATED,
      refreshTokens: [],
    });
  }

  private canCancelExit(
    requestStatus: EmployeeRequestStatus | string,
    tracking?: ExitTrackingDocument | Record<string, any> | null,
  ): boolean {
    return (
      requestStatus !== EmployeeRequestStatus.CANCELLED &&
      requestStatus !== EmployeeRequestStatus.REJECTED &&
      !tracking?.completedAt
    );
  }

  private toExitStatus(
    requestStatus: EmployeeRequestStatus | string,
    tracking?: ExitTrackingDocument | Record<string, any> | null,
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
    tracking?: ExitTrackingDocument,
  ) {
    if (tracking?.exitType) {
      return {
        id: tracking.exitType.id ?? null,
        label: tracking.exitType.label,
      };
    }

    return this.resolveExitTypeFromDetails(
      (request.details ?? {}) as Record<string, unknown>,
    );
  }

  private resolveExitReason(
    request: EmployeeRequestDocument,
    tracking?: ExitTrackingDocument,
  ) {
    if (tracking?.exitReason) {
      return {
        id: tracking.exitReason.id ?? null,
        label: tracking.exitReason.label,
      };
    }

    return this.resolveExitReasonFromDetails(
      (request.details ?? {}) as Record<string, unknown>,
    );
  }

  private resolveExitTypeFromDetails(details: Record<string, unknown>) {
    const terminationType = this.detailString(details, 'terminationType');
    if (!terminationType) {
      return null;
    }

    return {
      id: terminationType,
      label: this.humanize(terminationType),
    };
  }

  private resolveExitReasonFromDetails(details: Record<string, unknown>) {
    const reason = this.detailString(details, 'reasonForTermination');
    if (!reason) {
      return null;
    }

    return { id: null, label: reason };
  }

  private getLastWorkingDay(request: EmployeeRequestDocument) {
    return (
      this.detailString(
        (request.details ?? {}) as Record<string, unknown>,
        'terminationDate',
      ) ?? this.formatDateTime(request.effectiveDate)
    );
  }

  private toEmployeeView(employee: any, employeeId: string) {
    return {
      employeeId: employee?.employeeId ?? employeeId,
      employeeUniqueId: employee?.employeeUniqueId ?? null,
      employeeName: employee?.employeeName ?? null,
      email: employee?.email ?? null,
      avatarUrl: employee?.avatarUrl ?? null,
      jobTitle: employee?.jobTitle ?? null,
      departmentCode: employee?.departmentCode ?? null,
      department: employee?.department ?? null,
      lineManagerId: employee?.lineManagerId ?? null,
      lineManager: employee?.lineManager ?? null,
      employmentDate: this.formatDate(employee?.employmentDate),
    };
  }

  private findActiveStepIndex(steps: any[]): number {
    const inProgressIndex = steps.findIndex(
      (step) => step.status === EmployeeRequestStepStatus.IN_PROGRESS,
    );
    if (inProgressIndex !== -1) {
      return inProgressIndex;
    }

    return steps.findIndex(
      (step) => step.status === EmployeeRequestStepStatus.PENDING,
    );
  }

  private progressPercent(items: any[]): number {
    if (!items || items.length === 0) {
      return 0;
    }

    const completed = items.filter((item) => item.completed).length;
    return Math.round((completed / items.length) * 100);
  }

  private requireEmployeeId(
    user: ICurrentUser,
    message = 'Only employees can view their exit requests',
  ): string {
    if (!user.employeeId) {
      AppResponse.error({ message, status: HttpStatus.BAD_REQUEST });
    }
    return user.employeeId!;
  }

  private async findRequestOrFail(
    organizationId: string,
    requestId: string,
  ): Promise<EmployeeRequestDocument> {
    if (!Types.ObjectId.isValid(requestId)) {
      AppResponse.error({
        message: 'Exit request not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    const request =
      (await this.requestRepository.findById(requestId)) ??
      AppResponse.error({
        message: 'Exit request not found',
        status: HttpStatus.NOT_FOUND,
      });

    if (request!.organizationId !== organizationId) {
      AppResponse.error({
        message: 'Exit request does not belong to this organization',
        status: HttpStatus.FORBIDDEN,
      });
    }

    if (request!.requestType !== RequestType.EMPLOYEE_TERMINATION) {
      AppResponse.error({
        message: 'Request is not an exit request',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    await MssContext.assertEmployee(request!.employeeId);

    return request!;
  }

  private async getOffboardingSettings(
    organizationId: string,
  ): Promise<OffboardingSettingsView> {
    return (await this.settingsDomainOrganisationService.getOffboardingSettings(
      organizationId,
    )) as unknown as OffboardingSettingsView;
  }

  private async getOffboardingDocumentsSettings(
    organizationId: string,
  ): Promise<OffboardingDocumentsSettingsView> {
    return (await this.settingsDomainOrganisationService.getOffboardingDocumentsSettings(
      organizationId,
    )) as unknown as OffboardingDocumentsSettingsView;
  }

  private findOffboardingType(
    types: OffboardingTypeView[],
    id: string,
  ): OffboardingTypeView {
    const type = (types ?? []).find((item) => item.id === id);
    if (!type) {
      AppResponse.error({
        message: 'Off-boarding type not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return type!;
  }

  private findExitReason(
    reasons: ExitReasonView[],
    id: string,
  ): ExitReasonView {
    const reason = (reasons ?? []).find((item) => item.id === id);
    if (!reason) {
      AppResponse.error({
        message: 'Exit reason not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return reason!;
  }

  private deriveTerminationType(
    offboardingTypeLabel: string,
    provided?: TerminationType,
  ): TerminationType {
    if (provided) {
      return provided;
    }

    const normalized = this.normaliseKey(offboardingTypeLabel);
    const match = (Object.values(TerminationType) as TerminationType[]).find(
      (type) => this.normaliseKey(type) === normalized,
    );

    if (!match) {
      AppResponse.error({
        message: 'Termination type is required for this off-boarding type',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return match!;
  }

  private normaliseKey(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private humanize(value: string): string {
    const text = value.replace(/_/g, ' ').trim();
    return text
      ? `${text.charAt(0).toUpperCase()}${text.slice(1)}`
      : 'Unspecified';
  }

  private toCountList(counts: Map<string, number>) {
    return [...counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }

  private startOfDay(value: Date): Date {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  private addDays(value: Date, days: number): Date {
    const date = new Date(value);
    date.setDate(date.getDate() + days);
    return date;
  }

  private daysBetween(from: Date, to: Date): number {
    return Math.round(
      (this.startOfDay(to).getTime() - this.startOfDay(from).getTime()) /
        86400000,
    );
  }

  private detailString(
    details: Record<string, unknown>,
    key: string,
  ): string | null {
    const value = details?.[key];
    return typeof value === 'string' && value.trim() ? value : null;
  }

  private normaliseOptionalString(value?: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  /**
   * @Responsibility: Store dates as full ISO strings (UTC) so the moment is
   * the same in every timezone.
   */
  private toIsoDateTime(value?: string | null): string | null {
    if (!value) {
      return null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  private parseDate(value?: string, endOfDay = false): Date | null {
    if (!value) {
      return null;
    }

    // A full ISO date-time is an exact moment; older values are YYYY-MM-DD.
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
      : new Date(year, month - 1, day);
  }

  private formatDate(value?: Date | string | null): string | null {
    if (!value) {
      return null;
    }

    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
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

  private formatDateTime(value?: Date | string | null): string | null {
    return value ? new Date(value).toISOString() : null;
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** The exiting employee, as an activity shows them. */
  private exitEmployee(request: {
    employeeId: string;
    employee?: {
      employeeName?: string | null;
      employeeUniqueId?: string | null;
      avatarUrl?: string | null;
      departmentCode?: string | null;
    } | null;
  }) {
    return {
      employeeId: request.employeeId,
      employeeName: request.employee?.employeeName ?? request.employeeId,
      employeeUniqueId: request.employee?.employeeUniqueId ?? null,
      avatarUrl: request.employee?.avatarUrl ?? null,
      departmentCode: request.employee?.departmentCode ?? null,
      jobTitleCode: null,
    };
  }

  private handleError(error: unknown, method: string): never {
    const err = error as Error & { location?: string };
    err.location = `OffboardingService.${method}`;
    AppResponse.error(err);
    throw error;
  }
}
