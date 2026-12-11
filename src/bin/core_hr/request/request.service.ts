import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { MssContext } from '../../../common/mss/mss-context';
import { QueryFilter, Types } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import {
  AddEmployeeRequestDto,
  CancelEmployeeRequestDto,
  ListEmployeeRequestQueryDto,
  UpdateEmployeeRequestDto,
  UpdateEmployeeRequestStepDto,
} from './dto/request.dto';
import {
  EmployeeRequest,
  EmployeeRequestDocument,
  RequestStepSnapshot,
} from './entity/request.schema';
import {
  LEGACY_FORM_TYPES,
  getRequestFormDefinition,
} from './form/request-form.registry';
import { defaultFieldsFor } from './form/request-fields';
import { RequestFormDefinition } from './form/request-form.types';
import { RequestFormValidatorService } from './form/request-form-validator.service';
import {
  LEGACY_EMPLOYEE_REQUEST_STATUSES,
  EmployeeRequestStatus,
  EmployeeRequestStepAction,
  EmployeeRequestStepStatus,
} from './enum/request.enum';
import { RequestStepActionKind } from './enum/request-flow.enum';
import { RequestRepository } from './repository/request.repository';
import {
  REQUEST_TYPE_LABELS,
  RequestType,
} from '../../generic/setting/request-management/enum/request-management.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { NotificationService } from '../../generic/notification/notification.service';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { AppResponse } from '../../../common/response/app-response';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';

type RequestScope = 'your' | 'employee';
type MongoFilter = QueryFilter<EmployeeRequestDocument>;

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

interface RequestTypeWorkflowsView {
  type: RequestType;
  label: string;
  workflows: RequestWorkflowView[];
}

import { RequestLetterService } from './request-letter.service';
import { RequestApprovalService } from './request-approval.service';
import { RequestDefaultsService } from './request-defaults.service';
import {
  RequestSettingsRepository,
  RequestTypeConfigRepository,
} from './repository/request-flow.repository';

@Injectable()
export class RequestService {
  private readonly logger = new Logger(RequestService.name);

  constructor(
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(SettingsDomainOrganisationService)
    private readonly settingsDomainOrganisationService: SettingsDomainOrganisationService,
    @Inject(RequestFormValidatorService)
    private readonly requestFormValidator: RequestFormValidatorService,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(RequestLetterService)
    private readonly letterService: RequestLetterService,
    @Inject(RequestApprovalService)
    private readonly approval: RequestApprovalService,
    @Inject(RequestDefaultsService)
    private readonly defaults: RequestDefaultsService,
    @Inject(RequestTypeConfigRepository)
    private readonly typeConfigRepository: RequestTypeConfigRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
  ) {}

  /**
   * @param options.approvalOptional - When the request type has no approval
   * workflow set up, create the request already approved instead of failing.
   * Used by off-boarding, where the exit's own workflow does the tracking.
   */
  async addRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: AddEmployeeRequestDto,
    options: { approvalOptional?: boolean } = {},
  ) {
    try {
      const details = this.extractRequestDetails(dto);
      const employeeId = dto.employeeId?.trim() || user.employeeId;
      if (!employeeId) {
        AppResponse.error({
          message: 'Employee ID is required.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const resolvedEmployeeId = employeeId!;
      await MssContext.assertEmployee(resolvedEmployeeId);
      const employee =
        (await this.employeeRepository.findById(resolvedEmployeeId)) ??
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

      await this.defaults.ensure(organizationId);
      const config = await this.typeConfigRepository.findByType(
        organizationId,
        dto.requestType,
      );
      // Off-boarding (`approvalOptional`) has its own permissions.
      if (!options.approvalOptional) {
        if (!config) {
          AppResponse.error({
            message: 'Request type not found',
            status: HttpStatus.NOT_FOUND,
          });
        }
        this.approval.assertCanRaise(
          config!,
          await this.approval.actor(organizationId, user),
          resolvedEmployeeId,
        );
      }

      const [
        jobTitles,
        workflowResponse,
        creatorEmployee,
        department,
        manager,
      ] = await Promise.all([
        this.jobTitleRepository.findByOrganization(organizationId, 'code name'),
        this.settingsDomainOrganisationService.getRequestWorkflows(
          organizationId,
          dto.requestType,
        ),
        // The creator is the signed-in user, not the employee the request is
        // about: an admin with no employee record has no creator employee.
        !user.employeeId
          ? Promise.resolve(null)
          : user.employeeId === employeeId
            ? Promise.resolve(employee)
            : this.employeeRepository.findById(user.employeeId),
        employee!.departmentCode
          ? this.organizationDepartmentRepository.findByCode(
              organizationId,
              employee!.departmentCode,
            )
          : Promise.resolve(null),
        employee!.lineManagerId
          ? this.employeeRepository.findById(employee!.lineManagerId)
          : Promise.resolve(null),
      ]);

      const workflows =
        (workflowResponse as { requestTypes: RequestTypeWorkflowsView[] })
          .requestTypes[0]?.workflows ?? [];
      const now = new Date();
      const settings = await this.settingsRepository.ensure(organizationId);
      const route =
        config && (!dto.workflowId || dto.workflowId === config.routeId)
          ? await this.approval.buildRouteSteps(
              config,
              resolvedEmployeeId,
              now,
              settings.reminderPolicy?.slaWorkingDays ?? 3,
            )
          : null;
      const skipApproval =
        !route &&
        options.approvalOptional === true &&
        !dto.workflowId &&
        workflows.length === 0;
      const workflow =
        route ??
        (skipApproval ? null : this.selectWorkflow(workflows, dto.workflowId));
      const steps = route
        ? route.steps
        : workflow
          ? this.buildRequestSteps(
              workflow.steps as RequestWorkflowStepView[],
              now,
            )
          : [];
      const typeSnapshot = {
        typeDirection: config?.direction ?? null,
        visibility: {
          restricted: config?.restricted ?? false,
          logViews: settings.visibilityPolicy?.logViews ?? true,
          retentionUntil: null,
        },
      };
      const jobTitle = employee!.jobTitleCode
        ? jobTitles.find((title) => title.code === employee!.jobTitleCode)
        : null;
      const employeeName = this.getEmployeeName(employee!);
      const creatorName = creatorEmployee
        ? this.getEmployeeName(creatorEmployee)
        : ((await this.getAdminUserName(user)) ?? user.email);
      const lineManager =
        manager && manager.organizationId === organizationId ? manager : null;
      const createdBy = {
        userId: user.userId,
        email: user.email,
        employeeId: user.employeeId ?? null,
        name: creatorName,
      };
      const { active, automatic } = await this.approval.advance(
        {
          organizationId,
          employeeId: resolvedEmployeeId,
          createdBy,
          ...typeSnapshot,
        },
        steps,
        now,
      );
      // Nothing left for anyone to do: approved on creation.
      const complete = !active;

      const created = await this.requestRepository.create({
        organizationId,
        requestType: dto.requestType,
        workflowId: workflow?.id ?? null,
        workflowName: workflow?.name ?? null,
        employeeId: resolvedEmployeeId,
        employee: {
          employeeId: resolvedEmployeeId,
          employeeUniqueId: employee!.employeeId ?? null,
          employeeName,
          email: employee!.email,
          avatarUrl: employee!.avatarUrl ?? null,
          jobTitle: jobTitle?.name ?? null,
          departmentCode: employee!.departmentCode ?? null,
          department: department?.name ?? null,
          lineManagerId: lineManager ? String(lineManager._id) : null,
          lineManager: lineManager ? this.getEmployeeName(lineManager) : null,
          employmentDate: employee!.employmentDate ?? null,
        },
        createdBy,
        ...typeSnapshot,
        automaticSteps: automatic,
        waitingOn: this.approval.waitingOn({ createdBy }, active),
        reason: this.normaliseOptionalString(dto.reason),
        effectiveDate: this.parseDate(dto.effectiveDate),
        endDate: this.parseDate(dto.endDate),
        details,
        attachmentUrls: dto.attachmentUrls ?? [],
        status: complete
          ? EmployeeRequestStatus.APPROVED
          : EmployeeRequestStatus.PENDING,
        currentStepOrder: active?.order ?? steps.length,
        steps,
        submittedAt: now,
        completedAt: complete ? now : null,
        cancelledAt: null,
        cancellationReason: null,
      });

      const request = await this.letterService.onCreated(created);

      this.logger.log(
        `Created ${dto.requestType} request ${String(request._id)} for employee ${resolvedEmployeeId} in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.REQUEST_SUBMITTED,
        subjectEmployeeId: resolvedEmployeeId,
        category: NotificationCategory.REQUEST,
        message: `${employeeName} submitted a ${REQUEST_TYPE_LABELS[dto.requestType]} request`,
        createdByUserId: user.userId,
        createdByEmail: user.email,
        actor: {
          id: resolvedEmployeeId,
          name: employeeName,
          avatarUrl: employee!.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.REQUEST,
          id: String(request._id),
        },
        action: complete
          ? {
              type: NotificationActionType.VIEW,
              resolution: NotificationResolution.RESOLVED,
            }
          : {
              type: NotificationActionType.APPROVE,
              resolution: NotificationResolution.PENDING,
            },
        metadata: {
          requestType: request.requestType,
          status: request.status,
        },
        excludeUserIds: [
          user.userId,
          ...(await this.approval.hiddenRecipientIds(request)),
        ],
      });

      return this.toRequestView(request);
    } catch (error: any) {
      error.location = `RequestService.${this.addRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  private extractRequestDetails(
    dto: AddEmployeeRequestDto,
  ): Record<string, unknown> {
    const definition = getRequestFormDefinition(dto.requestType);
    const values = dto as unknown as Record<string, unknown>;
    const details: Record<string, unknown> = {};
    const fields = [...definition.fields, ...(definition.extendedFields ?? [])];

    for (const field of fields) {
      const value = values[field.key];
      if (value === undefined || value === null || value === '') {
        continue;
      }

      details[field.key] = typeof value === 'string' ? value.trim() : value;
    }

    return details;
  }

  async getRequest(
    organizationId: string,
    requestId: string,
    user?: ICurrentUser,
  ) {
    try {
      const request = await this.findRequestOrFail(organizationId, requestId);
      if (
        user &&
        !(await this.approval.canView(
          request,
          await this.approval.actor(organizationId, user),
        ))
      ) {
        AppResponse.error({
          message: 'You do not have access to this request',
          status: HttpStatus.FORBIDDEN,
        });
      }
      return this.toRequestView(request);
    } catch (error: any) {
      error.location = `RequestService.${this.getRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getYourRequests(
    organizationId: string,
    user: ICurrentUser,
    query: ListEmployeeRequestQueryDto = {},
  ) {
    return this.listRequests(organizationId, user, query, 'your');
  }

  async getEmployeeRequests(
    organizationId: string,
    user: ICurrentUser,
    query: ListEmployeeRequestQueryDto = {},
  ) {
    return this.listRequests(organizationId, user, query, 'employee');
  }

  async getSummary(organizationId: string, user: ICurrentUser) {
    try {
      const reportIds = await MssContext.employeeIds();
      const [your, employee] = await Promise.all([
        this.countSummary(
          await this.onlyVisible(
            organizationId,
            user,
            this.buildWhere(organizationId, user, {}, 'your'),
          ),
        ),
        this.countSummary(
          await this.onlyVisible(
            organizationId,
            user,
            this.buildWhere(organizationId, user, {}, 'employee', reportIds),
          ),
        ),
      ]);

      return { your, employee };
    } catch (error: any) {
      error.location = `RequestService.${this.getSummary.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getRequestTypes(organizationId: string, user: ICurrentUser) {
    try {
      await this.defaults.ensure(organizationId);
      const actor = await this.approval.actor(organizationId, user);
      const held = new Set(actor.roles.map((role) => role.id));
      const configs = new Map(
        (await this.typeConfigRepository.findByOrganization(organizationId))
          .filter(
            (config) =>
              config.enabled && config.raiserRoleIds.some((id) => held.has(id)),
          )
          .map((config) => [config.type, config]),
      );
      const response =
        (await this.settingsDomainOrganisationService.getRequestWorkflows(
          organizationId,
        )) as { requestTypes: RequestTypeWorkflowsView[] };

      return {
        requestTypes: await Promise.all(
          response.requestTypes
            .filter((entry) => configs.has(entry.type))
            .map(async (entry) => {
              const route = await this.approval.buildRouteSteps(
                configs.get(entry.type)!,
                null,
                new Date(),
                0,
              );
              if (route) {
                return {
                  type: entry.type,
                  label: configs.get(entry.type)!.label,
                  hasWorkflow: true,
                  defaultWorkflowId: null,
                  defaultWorkflowName: route.name,
                  workflows: [
                    {
                      id: route.id,
                      name: route.name,
                      isDefault: true,
                      stepCount: route.steps.length,
                    },
                  ],
                };
              }
              const defaultWorkflow =
                entry.workflows.find((workflow) => workflow.isDefault) ??
                entry.workflows[0] ??
                null;

              return {
                type: entry.type,
                label: entry.label,
                hasWorkflow: entry.workflows.length > 0,
                defaultWorkflowId: defaultWorkflow?.id ?? null,
                defaultWorkflowName: defaultWorkflow?.name ?? null,
                workflows: entry.workflows.map((workflow) => ({
                  id: workflow.id,
                  name: workflow.name,
                  isDefault: workflow.isDefault,
                  stepCount: workflow.steps.length,
                })),
              };
            }),
        ),
      };
    } catch (error: any) {
      error.location = `RequestService.${this.getRequestTypes.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** The built-in form, as offboarding raises it. */
  getRequestForm(requestType: RequestType): RequestFormDefinition {
    const definition = getRequestFormDefinition(requestType);
    if (!definition) {
      AppResponse.error({
        message: 'Request form not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return definition!;
  }

  /** The form as the organization has set it up. */
  async getOrganizationRequestForm(
    organizationId: string,
    requestType: RequestType,
  ): Promise<RequestFormDefinition> {
    await this.defaults.ensure(organizationId);
    const definition = getRequestFormDefinition(requestType);
    const config = await this.typeConfigRepository.findByType(
      organizationId,
      requestType,
    );
    if (!definition || !config) {
      AppResponse.error({
        message: 'Request form not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return {
      ...definition,
      label: config!.label ?? definition.label,
      fields: config!.fields ?? defaultFieldsFor(requestType),
      extendedFields: undefined,
    };
  }

  /**
   * @param options.allowWithoutApproval - Also allow updating a request that
   * was approved on creation because it had no approval workflow.
   */
  async updateRequest(
    organizationId: string,
    requestId: string,
    dto: UpdateEmployeeRequestDto,
    options: { allowWithoutApproval?: boolean } = {},
  ) {
    try {
      const request = await this.findRequestOrFail(organizationId, requestId);
      const approvedWithoutWorkflow =
        options.allowWithoutApproval === true &&
        request.status === EmployeeRequestStatus.APPROVED &&
        (request.steps ?? []).every((step) => step.autoReason);

      if (
        request.status !== EmployeeRequestStatus.PENDING &&
        !approvedWithoutWorkflow
      ) {
        AppResponse.error({
          message: 'Only pending requests can be updated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const changes: Partial<EmployeeRequest> = {};

      if (dto.workflowId !== undefined) {
        const workflowResponse =
          await this.settingsDomainOrganisationService.getRequestWorkflows(
            organizationId,
            request.requestType,
          );
        const workflows =
          (workflowResponse as { requestTypes: RequestTypeWorkflowsView[] })
            .requestTypes[0]?.workflows ?? [];
        const workflow = this.selectWorkflow(workflows, dto.workflowId);
        const steps = this.buildRequestSteps(workflow.steps, new Date());

        changes.workflowId = workflow.id;
        changes.workflowName = workflow.name;
        changes.steps = steps;
        changes.currentStepOrder = steps[0].order;
      }

      if (dto.reason !== undefined) {
        changes.reason = this.normaliseOptionalString(dto.reason);
      }
      if (dto.effectiveDate !== undefined) {
        changes.effectiveDate = this.parseDate(dto.effectiveDate);
      }
      if (dto.endDate !== undefined) {
        changes.endDate = this.parseDate(dto.endDate);
      }
      if (dto.details !== undefined) {
        const mergedDetails = {
          ...request.details,
          ...dto.details,
        };
        const config = LEGACY_FORM_TYPES.includes(request.requestType)
          ? null
          : await this.typeConfigRepository.findByType(
              organizationId,
              request.requestType,
            );
        if (config) {
          // Answers to fields the organization has since removed stay as they are.
          const fields = config.fields ?? defaultFieldsFor(config.type);
          const keys = new Set(fields.map((field) => field.key));
          const kept = Object.fromEntries(
            Object.entries(request.details ?? {}).filter(
              ([key]) => !keys.has(key),
            ),
          );
          changes.details = {
            ...kept,
            ...this.requestFormValidator.validateFields(fields, {
              ...Object.fromEntries(
                Object.entries(request.details ?? {}).filter(([key]) =>
                  keys.has(key),
                ),
              ),
              ...dto.details,
            }),
          };
        } else {
          changes.details = this.requestFormValidator.validate(
            request.requestType,
            mergedDetails,
          );
        }
      }
      if (dto.attachmentUrls !== undefined) {
        changes.attachmentUrls = dto.attachmentUrls;
      }

      const updated = await this.requestRepository.updateById(
        requestId,
        changes,
      );

      return this.toRequestView(updated!);
    } catch (error: any) {
      error.location = `RequestService.${this.updateRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async cancelRequest(
    organizationId: string,
    requestId: string,
    dto: CancelEmployeeRequestDto,
    // Exits stay cancellable after approval, until the exit is completed.
    options: { allowApproved?: boolean } = {},
  ) {
    try {
      const request = await this.findRequestOrFail(organizationId, requestId);

      if (
        request.status === EmployeeRequestStatus.CANCELLED ||
        request.status === EmployeeRequestStatus.REJECTED ||
        (request.status === EmployeeRequestStatus.APPROVED &&
          !options.allowApproved)
      ) {
        AppResponse.error({
          message: 'Request can no longer be cancelled',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const cancelledAt = new Date();
      const updated = await this.requestRepository.updateById(requestId, {
        status: EmployeeRequestStatus.CANCELLED,
        cancelledAt,
        cancellationReason: this.normaliseOptionalString(dto.reason),
      });

      this.logger.log(
        `Cancelled request ${requestId} in org ${organizationId}`,
      );

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.REQUEST_CANCELLED,
        subjectEmployeeId: request.employeeId,
        category: NotificationCategory.REQUEST,
        message: `${request.employee?.employeeName ?? request.employeeId}'s ${REQUEST_TYPE_LABELS[request.requestType]} request was cancelled`,
        createdByUserId: request.createdBy?.userId ?? request.employeeId,
        createdByEmail:
          request.createdBy?.email ?? request.employee?.email ?? '',
        actor: {
          id: request.employeeId,
          name: request.employee?.employeeName ?? null,
          avatarUrl: request.employee?.avatarUrl ?? null,
        },
        entity: {
          type: NotificationEntityType.REQUEST,
          id: String(request._id),
        },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.RESOLVED,
        },
        metadata: {
          requestType: request.requestType,
          status: EmployeeRequestStatus.CANCELLED,
        },
        excludeUserIds: await this.approval.hiddenRecipientIds(request),
      });

      return this.toRequestView(updated!);
    } catch (error: any) {
      error.location = `RequestService.${this.cancelRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateRequestStep(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    dto: UpdateEmployeeRequestStepDto,
  ) {
    try {
      const request = await this.findRequestOrFail(organizationId, requestId);

      if (
        request.status === EmployeeRequestStatus.CANCELLED ||
        request.status === EmployeeRequestStatus.APPROVED ||
        request.status === EmployeeRequestStatus.REJECTED
      ) {
        AppResponse.error({
          message: 'Request has already been completed',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const steps = [...request.steps].sort((a, b) => a.order - b.order);
      const activeIndex = this.findActiveStepIndex(steps);
      const activeStep = activeIndex === -1 ? null : steps[activeIndex];

      if (!activeStep) {
        AppResponse.error({
          message: 'Request has no active step',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      if (activeStep!.stepId !== dto.stepId) {
        AppResponse.error({
          message: 'Step is not the current request step',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const now = new Date();
      if (dto.action !== EmployeeRequestStepAction.SKIP) {
        this.approval.assertCanAct(
          await this.approval.actor(organizationId, user),
          request,
          activeStep!,
        );
      }

      steps[activeIndex] = {
        ...activeStep!,
        status:
          dto.action === EmployeeRequestStepAction.APPROVE
            ? EmployeeRequestStepStatus.APPROVED
            : dto.action === EmployeeRequestStepAction.SKIP
              ? EmployeeRequestStepStatus.CLOSED
              : EmployeeRequestStepStatus.REJECTED,
        completedAt: now,
        actedByUserId: user.userId,
        actedByName: user.email,
        comment: this.normaliseOptionalString(dto.comment),
      };

      let status = request.status;
      let currentStepOrder = activeStep!.order;
      let requestCompletedAt: Date | null = request.completedAt ?? null;
      let automatic = request.automaticSteps ?? [];
      let waitingOn = request.waitingOn;

      if (dto.action === EmployeeRequestStepAction.REJECT) {
        status = EmployeeRequestStatus.REJECTED;
        requestCompletedAt = now;
        waitingOn = null;
      } else {
        const next = await this.approval.advance(request, steps, now);
        automatic = [...automatic, ...next.automatic];
        waitingOn = this.approval.waitingOn(request, next.active);
        if (next.active) {
          status = EmployeeRequestStatus.IN_PROGRESS;
          currentStepOrder = next.active.order;
        } else {
          status = EmployeeRequestStatus.APPROVED;
          requestCompletedAt = now;
        }
      }

      const saved = await this.requestRepository.updateById(requestId, {
        steps,
        status,
        currentStepOrder,
        automaticSteps: automatic,
        waitingOn,
        completedAt: requestCompletedAt,
      });
      const updated = await this.letterService.onCompleted(saved!);

      this.logger.log(
        `Updated request ${requestId} step ${dto.stepId} with action ${dto.action}`,
      );

      await this.notifyRequestStepOutcome(request, status, user);

      return this.toRequestView(updated!);
    } catch (error: any) {
      error.location = `RequestService.${this.updateRequestStep.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async deleteRequest(organizationId: string, requestId: string) {
    try {
      const request = await this.findRequestOrFail(organizationId, requestId);

      if (
        request.status !== EmployeeRequestStatus.CANCELLED &&
        request.status !== EmployeeRequestStatus.REJECTED
      ) {
        AppResponse.error({
          message: 'Only cancelled or rejected requests can be deleted',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      await this.requestRepository.deleteById(requestId);
      this.logger.log(`Deleted request ${requestId} in org ${organizationId}`);
      return 'Request deleted';
    } catch (error: any) {
      error.location = `RequestService.${this.deleteRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  private async listRequests(
    organizationId: string,
    user: ICurrentUser,
    query: ListEmployeeRequestQueryDto,
    scope: RequestScope,
  ) {
    try {
      const batch = query.batch ?? 1;
      const limit = query.limit ?? 10;
      const where = await this.onlyVisible(
        organizationId,
        user,
        this.buildWhere(
          organizationId,
          user,
          query,
          scope,
          scope === 'employee' ? await MssContext.employeeIds() : null,
        ),
      );

      const { items, total } = await this.requestRepository.paginatedQuery(
        where,
        { createdAt: -1 },
        batch,
        limit,
      );

      return {
        data: items.map((request) => this.toRequestListItem(request)),
        count: total,
      };
    } catch (error: any) {
      error.location = `RequestService.${this.listRequests.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  private async onlyVisible(
    organizationId: string,
    user: ICurrentUser,
    where: MongoFilter,
  ): Promise<MongoFilter> {
    const visible = await this.approval.listFilter(
      organizationId,
      await this.approval.actor(organizationId, user),
    );
    return (visible ? { $and: [where, visible] } : where) as MongoFilter;
  }

  private buildWhere(
    organizationId: string,
    user: ICurrentUser,
    query: ListEmployeeRequestQueryDto,
    scope: RequestScope,
    reportIds: string[] | null = null,
  ): MongoFilter {
    const conditions: Record<string, unknown>[] = [
      { organizationId },
      this.buildScopeFilter(user, scope),
    ];
    // An MSS admin only sees their direct reports' requests.
    if (reportIds) {
      conditions.push({ employeeId: { $in: reportIds } });
    }

    if (query.requestType) {
      conditions.push({ requestType: query.requestType });
    }
    if (query.status) {
      conditions.push({ status: query.status });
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
          { workflowName: { $regex: search, $options: 'i' } },
        ],
      });
    }

    const createdAt: Record<string, Date> = {};
    const startDate = this.parseDate(query.startDate);
    const endDate = this.parseDate(query.endDate, true);
    if (startDate) createdAt.$gte = startDate;
    if (endDate) createdAt.$lte = endDate;
    if (Object.keys(createdAt).length > 0) {
      conditions.push({ createdAt });
    }

    return (
      conditions.length === 1 ? conditions[0] : { $and: conditions }
    ) as MongoFilter;
  }

  private buildScopeFilter(
    user: ICurrentUser,
    scope: RequestScope,
  ): Record<string, unknown> {
    if (scope === 'your') {
      const clauses: Record<string, unknown>[] = [
        { 'createdBy.userId': user.userId },
      ];
      if (user.employeeId) {
        clauses.push({ employeeId: user.employeeId });
      }
      return { $or: clauses };
    }

    return user.employeeId ? { employeeId: { $ne: user.employeeId } } : {};
  }

  private async countSummary(where: MongoFilter) {
    const counts = await Promise.all(
      LEGACY_EMPLOYEE_REQUEST_STATUSES.map(async (status) => {
        const count = await this.requestRepository.count(
          Object.assign({}, where, { status }) as MongoFilter,
        );
        return [status, count] as const;
      }),
    );

    const summary = counts.reduce(
      (acc, [status, count]) => {
        acc[status] = count;
        acc.total += count;
        return acc;
      },
      {
        total: 0,
        pending: 0,
        in_progress: 0,
        approved: 0,
        rejected: 0,
        cancelled: 0,
      } as Record<string, number>,
    );

    return summary;
  }

  private async findRequestOrFail(
    organizationId: string,
    requestId: string,
  ): Promise<EmployeeRequestDocument> {
    const request =
      (await this.requestRepository.findById(requestId)) ??
      AppResponse.error({
        message: 'Request not found',
        status: HttpStatus.NOT_FOUND,
      });

    if (request!.organizationId !== organizationId) {
      AppResponse.error({
        message: 'Request does not belong to this organization',
        status: HttpStatus.FORBIDDEN,
      });
    }

    await MssContext.assertEmployee(request!.employeeId);

    return request!;
  }

  private selectWorkflow(
    workflows: RequestWorkflowView[],
    workflowId?: string,
  ): RequestWorkflowView {
    if (workflowId) {
      const workflow = workflows.find((item) => item.id === workflowId);
      if (!workflow) {
        AppResponse.error({
          message: 'Request workflow not found',
          status: HttpStatus.NOT_FOUND,
        });
      }
      return workflow!;
    }

    const workflow = workflows.find((item) => item.isDefault) ?? workflows[0];
    if (!workflow) {
      AppResponse.error({
        message: 'No request workflow configured for this request type',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return workflow!;
  }

  private buildRequestSteps(
    workflowSteps: RequestWorkflowStepView[],
    startedAt: Date,
  ): RequestStepSnapshot[] {
    const sortedSteps = [...workflowSteps].sort((a, b) => a.order - b.order);

    if (sortedSteps.length === 0) {
      AppResponse.error({
        message: 'Request workflow has no steps',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    return sortedSteps.map((step, index) => ({
      stepId: step.id,
      order: step.order,
      responsibleParty: step.responsibleParty ?? null,
      status:
        index === 0
          ? EmployeeRequestStepStatus.IN_PROGRESS
          : EmployeeRequestStepStatus.PENDING,
      startedAt: index === 0 ? startedAt : null,
      completedAt: null,
      actedByUserId: null,
      actedByName: null,
      comment: null,
      action: RequestStepActionKind.APPROVE,
      assigneeUserId: null,
      assigneeRole: null,
      assigneeEmployeeId: null,
      delegatedFromUserId: null,
      dueAt: null,
      decisionReasonCode: null,
      decisionMessage: null,
      queriedAt: null,
      acceptedAt: null,
      verifiedAt: null,
      signedAt: null,
      escalatedAt: null,
    }));
  }

  private findActiveStepIndex(steps: RequestStepSnapshot[]): number {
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

  /**
   * @Responsibility: Notify admins about an in-flight request step and the
   * concerned employee once the request reaches a terminal state.
   *
   * @param request - The request that changed
   * @param status - The resulting request status
   * @param user - The acting user
   * @returns {Promise<void>}
   */
  private async notifyRequestStepOutcome(
    request: EmployeeRequestDocument,
    status: EmployeeRequestStatus,
    user: ICurrentUser,
  ): Promise<void> {
    const isRejected = status === EmployeeRequestStatus.REJECTED;
    const isApproved = status === EmployeeRequestStatus.APPROVED;
    const terminal = isRejected || isApproved;
    const label = REQUEST_TYPE_LABELS[request.requestType];
    const employeeName = request.employee?.employeeName ?? request.employeeId;

    const type = isRejected
      ? NotificationType.REQUEST_REJECTED
      : isApproved
        ? NotificationType.REQUEST_APPROVED
        : NotificationType.REQUEST_STEP_UPDATED;

    const message = isRejected
      ? `${employeeName}'s ${label} request was rejected`
      : isApproved
        ? `${employeeName}'s ${label} request was approved`
        : `${employeeName}'s ${label} request moved to the next step`;

    const hidden = await this.approval.hiddenRecipientIds(request);
    await this.notificationService.dispatch({
      organizationId: request.organizationId,
      type,
      subjectEmployeeId: request.employeeId,
      category: NotificationCategory.REQUEST,
      message,
      createdByUserId: user.userId,
      createdByEmail: user.email,
      actor: {
        id: request.employeeId,
        name: request.employee?.employeeName ?? null,
        avatarUrl: request.employee?.avatarUrl ?? null,
      },
      entity: {
        type: NotificationEntityType.REQUEST,
        id: String(request._id),
      },
      action: terminal
        ? {
            type: NotificationActionType.VIEW,
            resolution: NotificationResolution.RESOLVED,
          }
        : {
            type: NotificationActionType.APPROVE,
            resolution: NotificationResolution.PENDING,
          },
      metadata: {
        requestType: request.requestType,
        status,
      },
      recipientUserIds: terminal ? [request.createdBy?.userId] : [],
      recipientEmails:
        terminal && request.employee?.email && hidden.length === 0
          ? [request.employee.email]
          : [],
      excludeUserIds: [user.userId, ...hidden],
    });
  }

  private toRequestListItem(request: EmployeeRequestDocument) {
    const view = this.toRequestView(request);

    return {
      id: view.id,
      requestType: view.requestType,
      requestTypeLabel: view.requestTypeLabel,
      title: view.title,
      status: view.status,
      employee: view.employee,
      workflow: view.workflow,
      currentStep: view.currentStep,
      progress: view.progress,
      createdAt: view.createdAt,
      submittedAt: view.submittedAt,
      updatedAt: view.updatedAt,
    };
  }

  private toRequestView(request: EmployeeRequestDocument) {
    const steps = [...(request.steps ?? [])].sort((a, b) => a.order - b.order);
    const totalSteps = steps.length;
    const approvedSteps = steps.filter(
      (step) =>
        !!step.autoReason || step.status === EmployeeRequestStepStatus.APPROVED,
    ).length;
    const activeIndex = this.findActiveStepIndex(steps);
    const activeStep = activeIndex === -1 ? null : steps[activeIndex];
    const isTerminal =
      request.status === EmployeeRequestStatus.APPROVED ||
      request.status === EmployeeRequestStatus.REJECTED ||
      request.status === EmployeeRequestStatus.CANCELLED;
    const requestType = request.requestType;

    return {
      id: String(request._id),
      requestType,
      requestTypeLabel: REQUEST_TYPE_LABELS[requestType],
      title: `${REQUEST_TYPE_LABELS[requestType]} for ${request.employee?.employeeName ?? request.employeeId}`,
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
        lineManagerId: request.employee?.lineManagerId ?? null,
        lineManager: request.employee?.lineManager ?? null,
        employmentDate: this.formatDate(request.employee?.employmentDate),
      },
      createdBy: {
        userId: request.createdBy?.userId ?? null,
        email: request.createdBy?.email ?? null,
        employeeId: request.createdBy?.employeeId ?? null,
        name: request.createdBy?.name ?? null,
      },
      workflow: {
        id: request.workflowId,
        name: request.workflowName,
      },
      reason: request.reason ?? null,
      effectiveDate: this.formatDate(request.effectiveDate),
      endDate: this.formatDate(request.endDate),
      details: request.details ?? {},
      attachmentUrls: request.attachmentUrls ?? [],
      documentTemplateId: request.documentTemplateId ?? null,
      tokens: request.tokens ?? null,
      issuedLetter: request.issuedLetter ?? null,
      currentStep:
        activeStep && !isTerminal
          ? {
              stepId: activeStep.stepId,
              responsibleParty: activeStep.responsibleParty ?? null,
              number: activeIndex + 1,
              order: activeStep.order,
              total: totalSteps,
            }
          : null,
      progress:
        totalSteps === 0 ? 0 : Math.round((approvedSteps / totalSteps) * 100),
      completedSteps: approvedSteps,
      totalSteps,
      steps: steps.map((step) => ({
        stepId: step.stepId,
        order: step.order,
        responsibleParty: step.responsibleParty ?? null,
        status: step.status,
        startedAt: this.formatDateTime(step.startedAt),
        completedAt: this.formatDateTime(step.completedAt),
        actedByUserId: step.actedByUserId ?? null,
        actedByName: step.actedByName ?? null,
        comment: step.comment ?? null,
        approverRoleId: step.approverRoleId ?? null,
        autoReason: step.autoReason ?? null,
      })),
      automaticSteps: request.automaticSteps ?? [],
      canUpdate:
        request.status === EmployeeRequestStatus.PENDING &&
        !steps.some(
          (step) =>
            step.status === EmployeeRequestStepStatus.APPROVED &&
            !step.autoReason,
        ),
      canCancel:
        request.status === EmployeeRequestStatus.PENDING ||
        request.status === EmployeeRequestStatus.IN_PROGRESS,
      cancellationReason: request.cancellationReason ?? null,
      createdAt: this.formatDateTime(request.createdAt),
      submittedAt: this.formatDateTime(request.submittedAt),
      completedAt: this.formatDateTime(request.completedAt),
      cancelledAt: this.formatDateTime(request.cancelledAt),
      updatedAt: this.formatDateTime(request.updatedAt),
    };
  }

  /**
   * @Responsibility: Full name of the signed-in admin user, for a request
   * created by an admin who has no employee record.
   */
  private async getAdminUserName(user: ICurrentUser): Promise<string | null> {
    const adminUserId = user.adminUserId ?? user.userId;
    if (!adminUserId || !Types.ObjectId.isValid(adminUserId)) {
      return null;
    }

    const adminUser = await this.userRepository.findUser(
      { _id: adminUserId },
      'firstName lastName',
    );
    const name = [adminUser?.firstName, adminUser?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    return name || null;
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

    // A full ISO date-time is an exact moment; keep it as sent.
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
}
