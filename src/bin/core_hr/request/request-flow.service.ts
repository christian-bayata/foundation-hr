import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { QueryFilter, Types } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';
import { NotificationService } from '../../generic/notification/notification.service';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import {
  REQUEST_TYPE_LABELS,
  RequestType,
  RequestTypeDirection,
} from '../../generic/setting/request-management/enum/request-management.enum';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { CreateApprovalRouteDto } from '../../generic/setting/request-management/dto/create-approval-route.dto';
import { UpdateApprovalRouteDto } from '../../generic/setting/request-management/dto/update-approval-route.dto';
import {
  ApprovalChainPreviewDto,
  AddRequestDocumentDto,
  IssueRequestDocumentDto,
  RegisterRequestAttachmentDto,
  RequestActionDto,
  RequestAttachmentDto,
  RequestExportQueryDto,
  RequestLogQueryDto,
  RequestQueueQueryDto,
  RequestTemplateDto,
  RequestTypeConfigDto,
  RetrieveRequestDocumentDto,
  RunReminderDto,
  SaveRequestDraftDto,
  SubmitRequestDto,
  ToggleRequestTypeDto,
  UpdateReminderPolicyDto,
  UpdateRequestTypeDto,
  UpdateTemplatesConfigDto,
  UpdateVisibilityPolicyDto,
} from './dto/request-flow.dto';
import {
  RequestPartySnapshot,
  RequestStepSnapshot,
  RequestWaitingOnSnapshot,
} from './entity/request.schema';
import {
  RequestActivity,
  RequestDocumentDocument,
  RequestSettings,
  RequestTemplateSettings,
  RequestTypeConfig,
} from './entity/request-flow.schema';
import {
  RequestActivityType,
  RequestDirection,
  RequestDisplayState,
  RequestDocumentStatus,
  RequestStepActionKind,
} from './enum/request-flow.enum';
import {
  EmployeeRequestStatus,
  EmployeeRequestStepStatus,
} from './enum/request.enum';
import { getRequestFormDefinition } from './form/request-form.registry';
import { RequestFormValidatorService } from './form/request-form-validator.service';
import {
  defaultFieldsFor,
  normaliseFields,
  toStoredField,
} from './form/request-fields';
import type { StoredFormField } from './form/request-fields';
import {
  EmployeeRequest,
  EmployeeRequestDocument,
} from './entity/request.schema';
import {
  ApprovalRouteRepository,
  RequestActivityRepository,
  RequestCounterRepository,
  RequestDocumentRepository,
  RequestSettingsRepository,
  RequestTypeConfigRepository,
  RequestViewLogRepository,
} from './repository/request-flow.repository';
import { RequestRepository } from './repository/request.repository';
import { DEFAULT_REMINDER_POLICY } from './util/reminder-policy';
import type { ReminderPolicy } from './util/reminder-policy';
import { DEFAULT_VISIBILITY_POLICY } from './util/visibility-policy';
import type { VisibilityPolicy } from './util/visibility-policy';
import { RequestLetterService } from './request-letter.service';
import {
  ACKNOWLEDGEMENT_STEP_ID,
  RequestActor,
  RequestApprovalService,
} from './request-approval.service';
import { RequestDefaultsService } from './request-defaults.service';
import { emptyTemplateTokens } from './util/template-tokens';

type FlowAction =
  | 'approve'
  | 'decline'
  | 'verify'
  | 'accept'
  | 'respond'
  | 'query'
  | 'resend'
  | 'withdraw'
  | 'nudge'
  | 'nudge-employee'
  | 'review-record'
  | 'close-plan'
  | 'escalate';

type MongoFilter = QueryFilter<EmployeeRequestDocument>;

interface WorkflowStepView {
  id: string;
  order: number;
  responsibleParty: string | null;
  action?: RequestStepActionKind | string;
  assigneeUserId?: string | null;
  assigneeRole?: string | null;
  assigneeEmployeeId?: string | null;
  dueHours?: number | null;
  delegatable?: boolean;
  notifyRequester?: boolean;
  requiresDocument?: boolean;
}

interface WorkflowView {
  id: string;
  requestType: RequestType;
  name: string;
  isDefault: boolean;
  steps: WorkflowStepView[];
}

interface WorkflowGroupView {
  type: RequestType;
  label: string;
  workflows: WorkflowView[];
}

@Injectable()
export class RequestFlowService {
  private readonly logger = new Logger(RequestFlowService.name);

  constructor(
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(ApprovalRouteRepository)
    private readonly approvalRouteRepository: ApprovalRouteRepository,
    @Inject(RequestActivityRepository)
    private readonly activityRepository: RequestActivityRepository,
    @Inject(RequestDocumentRepository)
    private readonly documentRepository: RequestDocumentRepository,
    @Inject(RequestViewLogRepository)
    private readonly viewLogRepository: RequestViewLogRepository,
    @Inject(RequestTypeConfigRepository)
    private readonly typeConfigRepository: RequestTypeConfigRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
    @Inject(RequestCounterRepository)
    private readonly counterRepository: RequestCounterRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(SettingsDomainOrganisationService)
    private readonly settingsDomain: SettingsDomainOrganisationService,
    @Inject(RequestFormValidatorService)
    private readonly requestFormValidator: RequestFormValidatorService,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(RequestLetterService)
    private readonly letterService: RequestLetterService,
    @Inject(RequestApprovalService)
    private readonly approval: RequestApprovalService,
    @Inject(RequestDefaultsService)
    private readonly defaults: RequestDefaultsService,
  ) {}

  async previewApprovalChain(
    organizationId: string,
    dto: ApprovalChainPreviewDto,
  ) {
    try {
      const definition = getRequestFormDefinition(dto.requestType);
      await this.defaults.ensure(organizationId);
      const config = await this.getTypeOrFail(organizationId, dto.requestType);
      const employee = dto.employeeId
        ? await this.getEmployeeSnapshot(dto.employeeId)
        : null;
      const settings = await this.settingsRepository.ensure(organizationId);
      const { workflow, steps } = await this.planSteps(
        organizationId,
        config,
        dto,
        employee,
        settings,
        new Date(),
      );

      return {
        requestType: dto.requestType,
        label: config.label,
        // Same words as every other requests endpoint.
        direction: this.toRequestTypeDirection(dto.direction),
        workflow: {
          id: workflow.id,
          name: workflow.name,
        },
        steps: steps.map((step) => ({
          order: step.order,
          responsibleParty: step.responsibleParty,
          approverRoleId: step.approverRoleId ?? null,
          action: step.action,
          assigneeUserId: step.assigneeUserId,
          assigneeRole: step.assigneeRole,
          dueAt: this.formatDateTime(step.dueAt),
        })),
        preview: steps.map((step) => step.responsibleParty ?? 'Approver'),
        attachments: definition.attachments ?? [],
        primaryActionLabel:
          definition.primaryActionLabel ??
          (dto.direction === RequestDirection.OUTGOING
            ? 'Send to employee'
            : 'Record request'),
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.previewApprovalChain.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async createApprovalRoute(
    organizationId: string,
    dto: CreateApprovalRouteDto,
  ) {
    try {
      const name = dto.name.trim();
      const existing = await this.approvalRouteRepository.findByName(
        organizationId,
        name,
      );
      if (existing) {
        AppResponse.error({
          message: 'An approval route with this name already exists',
          status: HttpStatus.CONFLICT,
        });
      }

      await this.assertApproverRoles(organizationId, dto.approverRoleIds);

      const route = await this.approvalRouteRepository.create({
        organizationId,
        name,
        approverRoleIds: dto.approverRoleIds,
      });
      return this.toApprovalRouteView(route);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.createApprovalRoute.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getApprovalRoutes(organizationId: string) {
    try {
      await this.defaults.ensure(organizationId);
      const routes =
        await this.approvalRouteRepository.findByOrganization(organizationId);
      return routes.map((route) => this.toApprovalRouteView(route));
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getApprovalRoutes.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateApprovalRoute(
    organizationId: string,
    dto: UpdateApprovalRouteDto,
  ) {
    try {
      const route = await this.getApprovalRouteOrFail(
        organizationId,
        dto.routeId,
      );
      const name = dto.name?.trim() ?? route.name;

      if (name !== route.name) {
        const existing = await this.approvalRouteRepository.findByName(
          organizationId,
          name,
        );
        if (existing) {
          AppResponse.error({
            message: 'An approval route with this name already exists',
            status: HttpStatus.CONFLICT,
          });
        }
      }

      if (dto.approverRoleIds) {
        await this.assertApproverRoles(organizationId, dto.approverRoleIds);
      }
      const updated = await this.approvalRouteRepository.updateById(
        organizationId,
        dto.routeId,
        {
          name,
          approverRoleIds: dto.approverRoleIds ?? [...route.approverRoleIds],
        },
      );
      return this.toApprovalRouteView(updated ?? route);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.updateApprovalRoute.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async deleteApprovalRoute(organizationId: string, routeId: string) {
    try {
      await this.getApprovalRouteOrFail(organizationId, routeId);
      await this.assertNotInUse(organizationId, 'routeId', routeId, 'route');
      await this.approvalRouteRepository.deleteById(organizationId, routeId);
      return 'Approval route deleted';
    } catch (error: any) {
      error.location = `RequestFlowService.${this.deleteApprovalRoute.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Every type, for the settings screens. With a user: only what they may raise. */
  async getTypeCatalog(organizationId: string, user?: ICurrentUser) {
    try {
      await this.defaults.ensure(organizationId);
      let configs =
        await this.typeConfigRepository.findByOrganization(organizationId);
      if (user) {
        const actor = await this.approval.actor(organizationId, user);
        const held = new Set(actor.roles.map((role) => role.id));
        configs = configs.filter(
          (config) =>
            config.enabled && config.raiserRoleIds.some((id) => held.has(id)),
        );
      }

      return {
        requestTypes: configs.map((config) => {
          const definition = getRequestFormDefinition(
            config.type as RequestType,
          );
          return {
            ...this.toTypeConfigView(config),
            formKey: config.formKey ?? config.type,
            primaryActionLabel: definition?.primaryActionLabel ?? null,
          };
        }),
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getTypeCatalog.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async upsertTypeConfig(organizationId: string, dto: RequestTypeConfigDto) {
    try {
      const type = dto.type ?? dto.requestType;
      if (!type) {
        AppResponse.error({
          message: 'requestType is required',
          status: HttpStatus.BAD_REQUEST,
        });
      }
      return await this.saveType(organizationId, type!, dto, false);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.upsertTypeConfig.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateType(organizationId: string, dto: UpdateRequestTypeDto) {
    try {
      return await this.saveType(organizationId, dto.requestType, dto, true);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.updateType.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async toggleType(organizationId: string, dto: ToggleRequestTypeDto) {
    try {
      await this.defaults.ensure(organizationId);
      await this.getTypeOrFail(organizationId, dto.requestType);
      const config = await this.typeConfigRepository.upsert(
        organizationId,
        dto.requestType,
        { enabled: dto.enabled },
      );
      return this.toTypeConfigView(config);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.toggleType.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Any type of the organization, by key or id. Raised requests keep their data. */
  async deleteTypeConfig(organizationId: string, requestType: string) {
    try {
      await this.defaults.ensure(organizationId);
      const config =
        (await this.typeConfigRepository.findByType(
          organizationId,
          requestType,
        )) ??
        (Types.ObjectId.isValid(requestType)
          ? await this.typeConfigRepository.findById(
              organizationId,
              requestType,
            )
          : null);
      if (!config) {
        AppResponse.error({
          message: 'Request type not found',
          status: HttpStatus.NOT_FOUND,
        });
      }
      await this.typeConfigRepository.deleteByType(
        organizationId,
        config!.type,
      );
      return 'Request type configuration deleted';
    } catch (error: any) {
      error.location = `RequestFlowService.${this.deleteTypeConfig.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getSettings(organizationId: string) {
    try {
      await this.defaults.ensure(organizationId);
      const [settings, types] = await Promise.all([
        this.settingsRepository.ensure(organizationId),
        this.typeConfigRepository.findByOrganization(organizationId),
      ]);
      return {
        ...this.toSettingsView(settings),
        requestTypes: types.map((type) => this.toTypeConfigView(type)),
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getSettings.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateReminderPolicy(
    organizationId: string,
    dto: UpdateReminderPolicyDto,
  ) {
    try {
      const current = this.toSettingsView(
        await this.settingsRepository.ensure(organizationId),
      );
      const reminderPolicy = {
        ...current.reminder,
        ...Object.fromEntries(
          Object.entries(dto).filter(([, value]) => value !== undefined),
        ),
      } as ReminderPolicy;
      this.assertReminderOrder(reminderPolicy);

      const settings = await this.settingsRepository.update(organizationId, {
        reminderPolicy,
      });
      return this.toSettingsView(settings).reminder;
    } catch (error: any) {
      error.location = `RequestFlowService.${this.updateReminderPolicy.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateVisibilityPolicy(
    organizationId: string,
    dto: UpdateVisibilityPolicyDto,
  ) {
    try {
      const current = this.toSettingsView(
        await this.settingsRepository.ensure(organizationId),
      );
      const settings = await this.settingsRepository.update(organizationId, {
        visibilityPolicy: {
          ...current.visibility,
          ...Object.fromEntries(
            Object.entries(dto).filter(([, value]) => value !== undefined),
          ),
        },
      });
      return this.toSettingsView(settings).visibility;
    } catch (error: any) {
      error.location = `RequestFlowService.${this.updateVisibilityPolicy.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Creates a template, or updates the one whose id is sent. */
  async upsertTemplate(
    organizationId: string,
    user: ICurrentUser,
    dto: RequestTemplateDto,
  ) {
    try {
      const settings = await this.settingsRepository.ensure(organizationId);
      const id = dto.id ?? new Types.ObjectId().toString();
      const index = settings.templates.findIndex((item) => item.id === id);
      const existing = settings.templates[index];
      const template = {
        id,
        name: dto.name,
        body: dto.body ?? existing?.body ?? '',
        signatoryRoleIds:
          dto.signatoryRoleIds ?? existing?.signatoryRoleIds ?? [],
      };
      const templates = [...settings.templates];
      templates.splice(index === -1 ? templates.length : index, 1, template);

      await this.settingsRepository.update(organizationId, { templates });
      return this.toTemplateView(template);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.upsertTemplate.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Refused while a request type still issues letters from the template. */
  async deleteTemplate(organizationId: string, templateId: string) {
    try {
      await this.assertNotInUse(
        organizationId,
        'documentTemplateId',
        templateId,
        'template',
      );

      const settings = await this.settingsRepository.ensure(organizationId);
      await this.settingsRepository.update(organizationId, {
        templates: settings.templates.filter(
          (template) => template.id !== templateId,
        ),
      });
      return 'Template deleted';
    } catch (error: any) {
      error.location = `RequestFlowService.${this.deleteTemplate.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async updateTemplatesConfig(
    organizationId: string,
    dto: UpdateTemplatesConfigDto,
  ) {
    try {
      const current = this.toSettingsView(
        await this.settingsRepository.ensure(organizationId),
      ).templatesConfig;
      // `letterhead: null` is a real value: back to the organisation name.
      const changes = Object.fromEntries(
        Object.entries(dto).filter(
          ([key, value]) =>
            value !== undefined && (value !== null || key === 'letterhead'),
        ),
      );
      const settings = await this.settingsRepository.update(organizationId, {
        templatesConfig: { ...current, ...changes },
      });
      return this.toSettingsView(settings).templatesConfig;
    } catch (error: any) {
      error.location = `RequestFlowService.${this.updateTemplatesConfig.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  private async selectWorkflow(
    organizationId: string,
    requestType: RequestType,
    workflowId?: string,
  ): Promise<WorkflowView> {
    const response = (await this.settingsDomain.getRequestWorkflows(
      organizationId,
      requestType,
    )) as { requestTypes: WorkflowGroupView[] };
    const workflows = response.requestTypes[0]?.workflows ?? [];
    const workflow = workflowId
      ? workflows.find((item) => item.id === workflowId)
      : (workflows.find((item) => item.isDefault) ?? workflows[0]);
    if (!workflow) {
      AppResponse.error({
        message: 'No request workflow configured for this request type',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    return workflow!;
  }

  private buildSteps(
    workflow: WorkflowView,
    employee: Record<string, unknown> | null,
    direction: RequestDirection,
    settings: RequestSettings,
    startedAt: Date,
  ): RequestStepSnapshot[] {
    const source: WorkflowStepView[] =
      workflow.steps.length > 0
        ? [...workflow.steps].sort((a, b) => a.order - b.order)
        : [{ id: 'preview-1', order: 1, responsibleParty: 'HR admin' }];

    const dueDays = settings.reminderPolicy?.slaWorkingDays ?? 3;
    return source.map((step, index) => {
      const assignee = this.resolveStepAssignee(step, employee);
      return {
        stepId: step.id,
        order: step.order ?? index + 1,
        responsibleParty: step.responsibleParty ?? null,
        action:
          (step.action as RequestStepActionKind) ??
          RequestStepActionKind.APPROVE,
        assigneeUserId: assignee.userId,
        assigneeRole: assignee.role ?? step.assigneeRole ?? null,
        assigneeEmployeeId:
          assignee.employeeId ?? step.assigneeEmployeeId ?? null,
        delegatedFromUserId: null,
        dueAt: step.dueHours
          ? new Date(startedAt.getTime() + step.dueHours * 3_600_000)
          : this.addDays(startedAt, dueDays),
        status:
          index === 0
            ? EmployeeRequestStepStatus.IN_PROGRESS
            : EmployeeRequestStepStatus.PENDING,
        startedAt: index === 0 ? startedAt : null,
        completedAt: null,
        actedByUserId: null,
        actedByName: null,
        comment: null,
        decisionReasonCode: null,
        decisionMessage: null,
        queriedAt: null,
        acceptedAt: null,
        verifiedAt: null,
        signedAt: null,
        escalatedAt: null,
      };
    });
  }

  private resolveStepAssignee(
    step: WorkflowStepView,
    employee: Record<string, unknown> | null,
  ): { userId: string | null; employeeId: string | null; role: string | null } {
    if (step.assigneeUserId || step.assigneeEmployeeId || step.assigneeRole) {
      return {
        userId: step.assigneeUserId ?? null,
        employeeId: step.assigneeEmployeeId ?? null,
        role: step.assigneeRole ?? null,
      };
    }
    const label = (step.responsibleParty ?? '').toLowerCase();
    if (label === 'hod' || label.includes('head of department')) {
      return {
        userId: null,
        employeeId: null,
        role: SystemRole.HEAD_OF_DEPARTMENT,
      };
    }
    if (label.includes('line manager')) {
      const supervisorId = (employee?.supervisorId as string | null) ?? null;
      return {
        userId: supervisorId,
        employeeId: supervisorId
          ? null
          : ((employee?.lineManagerId as string | null) ?? null),
        role: SystemRole.DEPT_MANAGER,
      };
    }
    if (label.includes('employee') && directionIncludesEmployee(label)) {
      return {
        userId: null,
        employeeId: (employee?.employeeId as string | null) ?? null,
        role: SystemRole.EMPLOYEE,
      };
    }
    if (label.includes('finance')) {
      return { userId: null, employeeId: null, role: SystemRole.FINANCE };
    }
    if (label.includes('it')) {
      return { userId: null, employeeId: null, role: SystemRole.IT_ADMIN };
    }
    if (label.includes('hr')) {
      return { userId: null, employeeId: null, role: SystemRole.HR_ADMIN };
    }
    return { userId: null, employeeId: null, role: null };
  }

  private async getTypeOrFail(
    organizationId: string,
    type: string,
  ): Promise<RequestTypeConfig> {
    const config = await this.typeConfigRepository.findByType(
      organizationId,
      type,
    );
    if (!config) {
      AppResponse.error({
        message: 'Request type not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return config!;
  }

  /** The type's approval route; a chosen or older workflow otherwise. */
  private async planSteps(
    organizationId: string,
    config: RequestTypeConfig,
    dto: {
      requestType: RequestType;
      workflowId?: string;
      direction: RequestDirection;
    },
    employee: Record<string, unknown> | null,
    settings: RequestSettings,
    now: Date,
  ) {
    const route =
      dto.workflowId && dto.workflowId !== config.routeId
        ? null
        : await this.approval.buildRouteSteps(
            config,
            (employee?.employeeId as string | undefined) ?? null,
            now,
            settings.reminderPolicy?.slaWorkingDays ?? 3,
          );
    if (route) {
      return { workflow: route, steps: route.steps };
    }

    const workflow = await this.selectWorkflow(
      organizationId,
      dto.requestType,
      dto.workflowId,
    );
    return {
      workflow,
      steps: this.buildSteps(workflow, employee, dto.direction, settings, now),
    };
  }

  private async assertApproverRoles(
    organizationId: string,
    roleIds: string[],
  ): Promise<void> {
    const roles = await this.approval.roles(organizationId);
    for (const id of roleIds) {
      const role = roles.find((item) => item.id === id);
      if (!role || role.parentSystemRole === SystemRole.EMPLOYEE) {
        AppResponse.error({
          message: 'Approver role is not valid.',
          status: HttpStatus.BAD_REQUEST,
        });
      }
    }
  }

  private async assertNotInUse(
    organizationId: string,
    key: 'routeId' | 'documentTemplateId',
    value: string,
    noun: 'route' | 'template',
  ): Promise<void> {
    const types =
      await this.typeConfigRepository.findByOrganization(organizationId);
    const users = types.filter((type) => type[key] === value);
    if (users.length > 0) {
      AppResponse.error({
        message: `This ${noun} is used by: ${users.map((type) => type.label ?? type.type).join(', ')}. Choose another ${noun} for those request types first.`,
        status: HttpStatus.CONFLICT,
      });
    }
  }

  private async saveType(
    organizationId: string,
    type: string,
    dto: RequestTypeConfigDto | UpdateRequestTypeDto,
    mustExist: boolean,
  ) {
    await this.defaults.ensure(organizationId);
    const existing = await this.typeConfigRepository.findByType(
      organizationId,
      type,
    );
    if (!existing && mustExist) {
      AppResponse.error({
        message: 'Request type not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    const data = this.buildTypeConfigData(dto);
    if (!existing && data.label === undefined) {
      data.label = REQUEST_TYPE_LABELS[type as RequestType] ?? type;
    }
    await this.assertTypeIsValid(organizationId, existing, data);

    const config = await this.typeConfigRepository.upsert(
      organizationId,
      type,
      data,
    );
    return this.toTypeConfigView(config);
  }

  private async assertTypeIsValid(
    organizationId: string,
    existing: RequestTypeConfig | null,
    data: Partial<RequestTypeConfig>,
  ): Promise<void> {
    const fail = (message: string) =>
      AppResponse.error({ message, status: HttpStatus.BAD_REQUEST });
    const direction =
      data.direction ?? existing?.direction ?? RequestTypeDirection.TO_EMPLOYEE;
    const raiserRoleIds = [
      ...(data.raiserRoleIds ?? existing?.raiserRoleIds ?? []),
    ];

    if (raiserRoleIds.length === 0) {
      fail('At least one raiser role is required.');
    }
    const roles = await this.approval.roles(organizationId);
    const raisers = raiserRoleIds.map((id) =>
      roles.find((role) => role.id === id),
    );
    if (raisers.some((role) => !role)) {
      fail('Raiser role is not valid.');
    }
    if (direction === RequestTypeDirection.FROM_EMPLOYEE) {
      const employee = this.approval.systemRole(roles, SystemRole.EMPLOYEE);
      if (raiserRoleIds.length !== 1 || raiserRoleIds[0] !== employee?.id) {
        fail('Only the Employee role raises a from_employee request.');
      }
    } else if (
      raisers.some((role) => role?.parentSystemRole === SystemRole.EMPLOYEE)
    ) {
      fail('Employees cannot raise a request about someone else.');
    }

    if (
      data.routeId &&
      !(await this.approvalRouteRepository.findById(
        organizationId,
        data.routeId,
      ))
    ) {
      fail('Approval route not found.');
    }
    const templateId =
      data.documentTemplateId !== undefined
        ? data.documentTemplateId
        : existing?.documentTemplateId;
    if (templateId) {
      const settings = await this.settingsRepository.ensure(organizationId);
      const template = settings.templates.find(
        (item) => item.id === templateId,
      );
      if (!template) {
        if (data.documentTemplateId) fail('Template not found.');
        return;
      }
      // Issued the moment it is sent: nobody could attach the letter's PDF.
      if (direction === RequestTypeDirection.FROM_EMPLOYEE) {
        const routeId =
          data.routeId !== undefined ? data.routeId : existing?.routeId;
        const route = routeId
          ? await this.approvalRouteRepository.findById(organizationId, routeId)
          : null;
        if (
          (route?.approverRoleIds ?? []).length === 0 &&
          (template.signatoryRoleIds ?? []).length === 0
        ) {
          fail(
            'A type with a document needs an approver or a signatory, or the letter would be issued as soon as it is sent.',
          );
        }
      }
    }
  }

  private async getEmployeeSnapshot(employeeId: string) {
    const employee = await this.employeeRepository.findById(employeeId);
    if (!employee) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    const jobTitle = employee!.jobTitleCode
      ? await this.employeeRepository.findOne({ employeeId }).then(() => null)
      : null;
    void jobTitle;
    return {
      employeeId: String(employee!._id),
      employeeUniqueId: this.normalise(employee!.employeeId),
      employeeName:
        `${employee!.firstName ?? ''} ${employee!.lastName ?? ''}`.trim() ||
        employee!.email,
      email: employee!.email,
      avatarUrl: this.normalise(employee!.avatarUrl),
      jobTitle: this.normalise(employee!.jobTitleCode),
      departmentCode: this.normalise(employee!.departmentCode),
      department: this.normalise(employee!.departmentCode),
      lineManagerId: this.normalise(employee!.lineManagerId),
      lineManager: null,
      employmentDate: employee!.employmentDate ?? null,
    };
  }

  private toApprovalRouteView(route: {
    _id: unknown;
    name: string;
    approverRoleIds: string[];
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    return {
      id: String(route._id),
      name: route.name,
      approverRoleIds: [...route.approverRoleIds],
      createdAt: this.formatDateTime(route.createdAt),
      updatedAt: this.formatDateTime(route.updatedAt),
    };
  }

  private async getApprovalRouteOrFail(
    organizationId: string,
    routeId: string,
  ) {
    if (!Types.ObjectId.isValid(routeId)) {
      AppResponse.error({
        message: 'Approval route not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    const route = await this.approvalRouteRepository.findById(
      organizationId,
      routeId,
    );
    if (!route) {
      AppResponse.error({
        message: 'Approval route not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return route!;
  }

  private toRequestTypeDirection(direction?: string): RequestTypeDirection {
    return direction === RequestDirection.INCOMING ||
      direction === RequestDirection.SELF_SERVICE
      ? RequestTypeDirection.FROM_EMPLOYEE
      : RequestTypeDirection.TO_EMPLOYEE;
  }

  private definedValues<T extends Record<string, unknown>>(
    data: T,
  ): Partial<T> {
    return Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
  }

  private buildTypeConfigData(
    dto: RequestTypeConfigDto | UpdateRequestTypeDto,
  ): Partial<RequestTypeConfig> {
    return this.definedValues({
      label: dto.label,
      category: dto.category,
      enabled: dto.enabled,
      restricted: dto.restricted,
      raiserRoleIds: dto.raiserRoleIds,
      fields: dto.fields ? normaliseFields(dto.fields) : undefined,
      direction: dto.direction,
      routeId: dto.routeId,
      formKey: dto.formKey,
      description: dto.description,
      attachmentsRequired: dto.attachmentsRequired,
      defaultWorkflowId: dto.defaultWorkflowId,
      documentTemplateId: dto.documentTemplateId,
    });
  }

  /** The stored form; a type from before editable fields starts from its default. */
  private fieldsOf(config: { type: string; fields?: StoredFormField[] }) {
    return (config.fields ?? defaultFieldsFor(config.type)).map((field) =>
      toStoredField(field),
    );
  }

  private toTypeConfigView(config: RequestTypeConfig & { _id?: unknown }) {
    return {
      id: config._id ? String(config._id) : null,
      type: config.type,
      label: config.label,
      category: config.category,
      enabled: config.enabled,
      restricted: config.restricted,
      raiserRoleIds: [...(config.raiserRoleIds ?? [])],
      fields: this.fieldsOf(config),
      direction: config.direction ?? RequestTypeDirection.TO_EMPLOYEE,
      routeId: config.routeId ?? null,
      formKey: config.formKey,
      description: config.description,
      attachmentsRequired: config.attachmentsRequired,
      defaultWorkflowId: config.defaultWorkflowId,
      documentTemplateId: config.documentTemplateId,
    };
  }

  private toVisibilityView(settings: RequestSettings): VisibilityPolicy {
    const stored = settings.visibilityPolicy;
    const keys = Object.keys(
      DEFAULT_VISIBILITY_POLICY,
    ) as (keyof VisibilityPolicy)[];

    return Object.fromEntries(
      keys.map((key) => [key, stored?.[key] ?? DEFAULT_VISIBILITY_POLICY[key]]),
    ) as unknown as VisibilityPolicy;
  }

  private toReminderView(settings: RequestSettings): ReminderPolicy {
    const stored = settings.reminderPolicy;
    const keys = Object.keys(
      DEFAULT_REMINDER_POLICY,
    ) as (keyof ReminderPolicy)[];

    // `??` would turn a reminder that is switched off (null) back on.
    return Object.fromEntries(
      keys.map((key) => [
        key,
        stored?.[key] === undefined
          ? DEFAULT_REMINDER_POLICY[key]
          : stored[key],
      ]),
    ) as unknown as ReminderPolicy;
  }

  private assertReminderOrder(policy: ReminderPolicy): void {
    const {
      slaWorkingDays: sla,
      firstReminderAfterDays: first,
      secondReminderAfterDays: second,
    } = policy;
    let message: string | null = null;

    if (first !== null && first >= sla) {
      message = 'firstReminderAfterDays must be less than slaWorkingDays';
    } else if (second !== null && first === null) {
      message =
        'secondReminderAfterDays must be null when firstReminderAfterDays is null';
    } else if (second !== null && (second <= first! || second >= sla)) {
      message =
        'secondReminderAfterDays must be greater than firstReminderAfterDays and less than slaWorkingDays';
    }

    if (message) {
      AppResponse.error({ message, status: HttpStatus.BAD_REQUEST });
    }
  }

  private toSettingsView(settings: RequestSettings) {
    return {
      reminder: this.toReminderView(settings),
      visibility: this.toVisibilityView(settings),
      templates: (settings.templates ?? []).map((template) =>
        this.toTemplateView(template),
      ),
      templatesConfig: {
        letterhead: settings.templatesConfig?.letterhead ?? null,
        storeIssuedDocs: settings.templatesConfig?.storeIssuedDocs ?? true,
      },
    };
  }

  private toTemplateView(template: RequestTemplateSettings) {
    return {
      id: template.id,
      name: template.name,
      body: template.body ?? '',
      signatoryRoleIds: [...(template.signatoryRoleIds ?? [])],
      tokens: emptyTemplateTokens(),
    };
  }

  private normalise(value?: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed || null;
  }

  private parseDate(value?: string): Date | null {
    if (!value) return null;
    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day);
  }

  private toDate(value: unknown): Date | null {
    return typeof value === 'string' && value.trim() ? new Date(value) : null;
  }

  private addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  private formatDate(value?: Date | null): string | null {
    if (!value) return null;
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

function directionIncludesEmployee(label: string): boolean {
  return label.includes('employee');
}
