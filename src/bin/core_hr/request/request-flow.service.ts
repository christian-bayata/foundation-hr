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
import { EmployeeRequest, EmployeeRequestDocument } from './entity/request.schema';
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

  async saveDraft(
    organizationId: string,
    user: ICurrentUser,
    dto: SaveRequestDraftDto,
  ) {
    try {
      const employeeId = await this.resolveEmployeeId(
        organizationId,
        dto.employeeId ?? user.employeeId,
      );
      const employee = await this.getEmployeeSnapshot(employeeId);
      const now = new Date();
      const details = { ...dto.details };
      const attachments = this.buildAttachments(dto.attachments, user, now);
      const data: Record<string, unknown> = {
        organizationId,
        requestType: dto.requestType,
        direction: dto.direction,
        employeeId,
        employee,
        createdBy: this.toCreatorSnapshot(user),
        raisedBy: this.toPartySnapshot(user),
        details,
        attachments,
        attachmentUrls: attachments.map((attachment) => attachment.url),
        reason: this.normalise(dto.reason),
        effectiveDate: this.parseDate(dto.effectiveDate),
        endDate: this.parseDate(dto.endDate),
        status: EmployeeRequestStatus.DRAFT,
        isDraft: true,
        draftSavedAt: now,
        lastActivityAt: now,
        submittedAt: null,
        completedAt: null,
        closedAt: null,
        ...(await this.typeSnapshot(organizationId, dto.requestType)),
      };

      let request: EmployeeRequestDocument;
      if (dto.draftId) {
        const existing = await this.getOwnDraftOrFail(
          organizationId,
          user,
          dto.draftId,
        );
        request = (await this.requestRepository.updateById(
          String(existing._id),
          data,
        ))!;
      } else {
        request = await this.requestRepository.create(
          data as Partial<EmployeeRequest>,
        );
      }

      await this.recordActivity(
        organizationId,
        String(request._id),
        RequestActivityType.DRAFT_SAVED,
        user,
        `${REQUEST_TYPE_LABELS[dto.requestType]} request draft saved`,
      );

      return await this.toFlowView(request);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.saveDraft.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async submitRequest(
    organizationId: string,
    user: ICurrentUser,
    dto: SubmitRequestDto,
  ) {
    try {
      await this.defaults.ensure(organizationId);
      const config = await this.getTypeOrFail(organizationId, dto.requestType);
      const details = this.requestFormValidator.validateFields(
        this.fieldsOf(config),
        dto.details,
      );
      const employeeId = await this.resolveEmployeeId(
        organizationId,
        dto.employeeId ?? user.employeeId,
      );
      const employee = await this.getEmployeeSnapshot(employeeId);
      this.approval.assertCanRaise(
        config,
        await this.approval.actor(organizationId, user),
        employeeId,
      );
      const settings = await this.settingsRepository.ensure(organizationId);
      const now = new Date();
      const slaDays = settings.reminderPolicy?.slaWorkingDays ?? 3;
      const dueAt = this.addDays(now, slaDays);
      const { workflow, steps } = await this.planSteps(
        organizationId,
        config,
        dto,
        employee,
        settings,
        now,
      );
      const attachments = this.buildAttachments(dto.attachments, user, now);
      const requestNumber = await this.counterRepository.next(organizationId);
      const raisedBy = this.toPartySnapshot(user);
      const sentTo = this.buildSentTo(dto.direction, employee, raisedBy);
      const typeSnapshot = await this.typeSnapshot(
        organizationId,
        dto.requestType,
      );
      const { active, automatic } = await this.approval.advance(
        {
          organizationId,
          employeeId,
          createdBy: raisedBy as EmployeeRequest['createdBy'],
          ...typeSnapshot,
        },
        steps,
        now,
      );
      const data: Record<string, unknown> = {
        organizationId,
        requestType: dto.requestType,
        requestNumber,
        direction: dto.direction,
        workflowId: workflow.id,
        workflowName: workflow.name,
        employeeId,
        employee,
        createdBy: raisedBy,
        raisedBy,
        sentTo,
        details,
        reason: this.normalise(dto.note),
        effectiveDate: this.parseDate(dto.effectiveDate),
        endDate: this.parseDate(dto.endDate),
        attachments,
        attachmentUrls: attachments.map((attachment) => attachment.url),
        // Nothing left for anyone to do: straight to completion.
        status: active
          ? EmployeeRequestStatus.PENDING
          : EmployeeRequestStatus.APPROVED,
        isDraft: false,
        draftSavedAt: null,
        submittedAt: now,
        sentAt: now,
        raisedAt: now,
        dueAt,
        lastActivityAt: now,
        currentStepOrder: active?.order ?? steps.length,
        steps,
        automaticSteps: automatic,
        completedAt: active ? null : now,
        closedAt: null,
        ...typeSnapshot,
        pipPlan:
          dto.requestType === RequestType.PERFORMANCE_IMPROVEMENT_PLAN
            ? {
                status: 'active',
                outcome: null,
                reviewDate: this.toDate(details.reviewDate),
                closedAt: null,
                objectives: details,
              }
            : null,
      };

      let request: EmployeeRequestDocument;
      if (dto.draftId) {
        const draft = await this.getOwnDraftOrFail(
          organizationId,
          user,
          dto.draftId,
        );
        request = (await this.requestRepository.updateById(
          String(draft._id),
          data,
        ))!;
      } else {
        request = await this.requestRepository.create(
          data as Partial<EmployeeRequest>,
        );
      }

      request = await this.letterService.onCreated(request);

      if (dto.templateId) {
        await this.createRequestDocument(
          organizationId,
          String(request._id),
          {
            requestId: String(request._id),
            templateId: dto.templateId,
            name: REQUEST_TYPE_LABELS[dto.requestType],
            url: dto.templateId,
          },
          user,
        );
      }

      await this.syncWaitingOn(request);
      await this.recordActivity(
        organizationId,
        String(request._id),
        RequestActivityType.SUBMITTED,
        user,
        `${REQUEST_TYPE_LABELS[dto.requestType]} request submitted`,
        { requestNumber },
      );
      await this.notify(
        request,
        NotificationType.REQUEST_SUBMITTED,
        active
          ? NotificationActionType.APPROVE
          : NotificationActionType.VIEW,
        active
          ? NotificationResolution.PENDING
          : NotificationResolution.RESOLVED,
        user,
        `${employee.employeeName ?? employeeId}'s ${REQUEST_TYPE_LABELS[dto.requestType]} request was submitted`,
      );

      return await this.toFlowView(request);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.submitRequest.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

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
        direction: dto.direction,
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

  async getFormAutofill(
    organizationId: string,
    user: ICurrentUser,
    requestType: RequestType,
    employeeId?: string,
  ) {
    try {
      const definition = getRequestFormDefinition(requestType);
      const resolvedEmployeeId = employeeId ?? user.employeeId;
      if (!resolvedEmployeeId) {
        return { fields: {}, employeeContext: definition.employeeContext };
      }
      const employee = await this.getEmployeeSnapshot(resolvedEmployeeId);
      const values: Record<string, unknown> = {};
      for (const key of definition.employeeContext) {
        if (employee[key as keyof typeof employee] !== undefined) {
          values[key] = employee[key as keyof typeof employee];
        }
      }
      return {
        fields: values,
        employeeContext: definition.employeeContext,
        employee,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getFormAutofill.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async listDrafts(
    organizationId: string,
    user: ICurrentUser,
    query: RequestQueueQueryDto,
  ) {
    try {
      const where: MongoFilter = {
        organizationId,
        isDraft: true,
        'createdBy.userId': user.userId,
        ...(query.requestType ? { requestType: query.requestType } : {}),
      } as MongoFilter;
      const { items, total } = await this.requestRepository.paginatedQuery(
        where,
        { draftSavedAt: -1, updatedAt: -1 },
        query.batch ?? 1,
        query.limit ?? 10,
      );

      return {
        data: await Promise.all(items.map((item) => this.toFlowView(item))),
        count: total,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listDrafts.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getDraft(
    organizationId: string,
    user: ICurrentUser,
    draftId: string,
  ) {
    try {
      const draft = await this.getOwnDraftOrFail(
        organizationId,
        user,
        draftId,
      );
      return await this.toFlowView(draft);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getDraft.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async deleteDraft(
    organizationId: string,
    user: ICurrentUser,
    draftId: string,
  ) {
    try {
      const draft = await this.getOwnDraftOrFail(
        organizationId,
        user,
        draftId,
      );
      await this.requestRepository.deleteById(String(draft._id));
      return 'Draft deleted';
    } catch (error: any) {
      error.location = `RequestFlowService.${this.deleteDraft.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async listQueue(
    organizationId: string,
    user: ICurrentUser,
    query: RequestQueueQueryDto,
  ) {
    try {
      const actor = await this.approval.actor(organizationId, user);
      const queue = this.buildQueueFilter(organizationId, user, actor, query);
      const visible = await this.approval.listFilter(organizationId, actor);
      const where = (
        visible ? { $and: [queue, visible] } : queue
      ) as MongoFilter;
      const { items, total } = await this.requestRepository.paginatedQuery(
        where,
        { createdAt: -1 },
        query.batch ?? 1,
        query.limit ?? 10,
      );

      return {
        data: await Promise.all(items.map((item) => this.toFlowView(item))),
        count: total,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listQueue.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getRequestFlow(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    try {
      const request = await this.getRequestOrFail(organizationId, requestId);
      await this.assertCanAccessRequest(request, user);
      const settings = await this.settingsRepository.ensure(organizationId);
      if (this.toVisibilityView(settings).logViews) {
        await this.viewLogRepository.create({
          organizationId,
          requestId: String(request._id),
          viewerUserId: user.userId,
          viewerEmail: user.email,
          reason: 'request_detail_view',
        });
        await this.recordActivity(
          organizationId,
          String(request._id),
          RequestActivityType.VIEWED,
          user,
          'Request viewed',
        );
      }

      return await this.toFlowView(request);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getRequestFlow.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async listActivity(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    query: RequestLogQueryDto,
  ) {
    try {
      const request = await this.getRequestOrFail(organizationId, requestId);
      await this.assertCanAccessRequest(request, user);
      const activities = await this.activityRepository.findByRequest(
        String(request._id),
      );
      const page = query.batch ?? 1;
      const limit = query.limit ?? 20;
      const start = (page - 1) * limit;

      return {
        data: activities.slice(start, start + limit).map((activity) => ({
          id: String(activity._id),
          type: activity.type,
          message: activity.message,
          actorUserId: activity.actorUserId,
          actorName: activity.actorName,
          metadata: activity.metadata,
          createdAt: this.formatDateTime(activity.createdAt),
        })),
        count: activities.length,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listActivity.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async listAvailableActions(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    try {
      const request = await this.getRequestOrFail(organizationId, requestId);
      await this.assertCanAccessRequest(request, user);
      return await this.toFlowView(request);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listAvailableActions.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async logView(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    reason?: string,
  ) {
    try {
      const request = await this.getRequestOrFail(organizationId, requestId);
      await this.assertCanAccessRequest(request, user);
      const log = await this.viewLogRepository.create({
        organizationId,
        requestId: String(request._id),
        viewerUserId: user.userId,
        viewerEmail: user.email,
        reason: this.normalise(reason) ?? 'request_view',
      });
      await this.recordActivity(
        organizationId,
        String(request._id),
        RequestActivityType.VIEWED,
        user,
        reason ?? 'Request viewed',
      );
      return this.toViewLogView(log);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.logView.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async performAction(
    organizationId: string,
    user: ICurrentUser,
    action: FlowAction,
    dto: RequestActionDto,
  ) {
    try {
      const request = await this.getRequestOrFail(
        organizationId,
        dto.requestId,
      );
      await this.assertCanAccessRequest(request, user);
      const handler = this.actionHandlers[action];
      if (!handler) {
        AppResponse.error({
          message: 'Request action is not supported',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const updated = await handler.call(this, organizationId, user, request, dto);
      return await this.toFlowView(updated);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.performAction.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async registerAttachment(
    organizationId: string,
    user: ICurrentUser,
    dto: RegisterRequestAttachmentDto,
  ) {
    try {
      const request = await this.getRequestOrFail(
        organizationId,
        dto.requestId ?? (dto.draftId as string),
      );
      await this.assertCanAccessRequest(request, user);
      const attachments = [
        ...(request.attachments ?? []),
        ...this.buildAttachments([dto as RequestAttachmentDto], user, new Date()),
      ];
      const updated = (await this.requestRepository.updateById(
        String(request._id),
        {
          attachments,
          attachmentUrls: attachments.map((attachment) => attachment.url),
          lastActivityAt: new Date(),
        },
      ))!;

      await this.recordActivity(
        organizationId,
        String(request._id),
        RequestActivityType.DOCUMENT_ADDED,
        user,
        dto.name ? `${dto.name} uploaded` : 'Attachment uploaded',
      );
      return await this.toFlowView(updated);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.registerAttachment.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async listDocuments(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    try {
      const request = await this.getRequestOrFail(organizationId, requestId);
      await this.assertCanAccessRequest(request, user);
      const documents = await this.documentRepository.findByRequest(
        String(request._id),
      );
      return {
        data: documents.map((document) => this.toDocumentView(document)),
        count: documents.length,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listDocuments.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async addDocument(
    organizationId: string,
    user: ICurrentUser,
    dto: AddRequestDocumentDto,
  ) {
    try {
      const document = await this.createRequestDocument(
        organizationId,
        dto.requestId,
        dto,
        user,
      );
      return this.toDocumentView(document);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.addDocument.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async issueDocument(
    organizationId: string,
    user: ICurrentUser,
    dto: IssueRequestDocumentDto,
  ) {
    try {
      const request = await this.getRequestOrFail(
        organizationId,
        dto.requestId,
      );
      const document = await this.documentRepository.findById(dto.documentId);
      if (
        !document ||
        document.organizationId !== organizationId ||
        document.requestId !== String(request._id)
      ) {
        AppResponse.error({
          message: 'Request document not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const issued = (await this.documentRepository.updateById(
        dto.documentId,
        {
          status: RequestDocumentStatus.ISSUED,
          isIssued: true,
          isSigned: true,
          signedAt: new Date(),
          issuedAt: new Date(),
          signature: dto.signature,
        },
      ))!;
      await this.recordActivity(
        organizationId,
        String(request._id),
        RequestActivityType.DOCUMENT_ISSUED,
        user,
        `${document!.name} issued`,
      );
      return this.toDocumentView(issued);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.issueDocument.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async getDocument(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveRequestDocumentDto,
  ) {
    try {
      const document = await this.documentRepository.findById(dto.documentId);
      if (!document || document.organizationId !== organizationId) {
        AppResponse.error({
          message: 'Request document not found',
          status: HttpStatus.NOT_FOUND,
        });
      }
      const request = await this.getRequestOrFail(
        organizationId,
        dto.requestId ?? document!.requestId,
      );
      if (document!.requestId !== String(request._id)) {
        AppResponse.error({
          message: 'Request document not found',
          status: HttpStatus.NOT_FOUND,
        });
      }
      await this.assertCanAccessRequest(request, user);
      return this.toDocumentView(document!);
    } catch (error: any) {
      error.location = `RequestFlowService.${this.getDocument.name}`;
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
      const routes = await this.approvalRouteRepository.findByOrganization(
        organizationId,
      );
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
      let configs = await this.typeConfigRepository.findByOrganization(
        organizationId,
      );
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

  async runReminders(organizationId: string, dto: RunReminderDto) {
    try {
      const settings = await this.settingsRepository.ensure(organizationId);
      const now = new Date();
      const overdue = await this.requestRepository.findAll(
        {
          organizationId,
          isDraft: false,
          dueAt: { $lte: now },
          status: {
            $in: [
              EmployeeRequestStatus.PENDING,
              EmployeeRequestStatus.IN_PROGRESS,
              EmployeeRequestStatus.AWAITING_EMPLOYEE,
              EmployeeRequestStatus.AWAITING_RESPONSE,
              EmployeeRequestStatus.QUERIED,
            ],
          },
        } as MongoFilter,
        { dueAt: 1 },
      );

      for (const request of overdue) {
        if (!dto.dryRun) {
          await this.requestRepository.updateById(String(request._id), {
            lastReminderAt: now,
            $inc: { reminderCount: 1 },
          });
          await this.recordActivity(
            organizationId,
            String(request._id),
            RequestActivityType.REMINDED,
            null,
            `${REQUEST_TYPE_LABELS[request.requestType]} request reminder sent`,
          );
          const policy = this.toReminderView(settings);
          if (policy.notifyRequester === 'every') {
            await this.notify(
              request,
              NotificationType.REQUEST_STEP_UPDATED,
              NotificationActionType.VIEW,
              NotificationResolution.PENDING,
              null,
              `${REQUEST_TYPE_LABELS[request.requestType]} request is due for review`,
              request.createdBy?.userId,
            );
          }
          if (policy.escalation === 'next') {
            await this.escalateInternal(organizationId, request, null);
          } else if (policy.escalation === 'hr') {
            await this.escalateToHr(request);
          }
        }
      }

      return { processed: overdue.length, dryRun: dto.dryRun === true };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.runReminders.name}`;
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

  async listViewLogs(organizationId: string, query: RequestLogQueryDto) {
    try {
      const request = query.requestId
        ? await this.getRequestOrFail(organizationId, query.requestId)
        : null;
      const logs = await this.viewLogRepository.findByRequest(
        request ? String(request._id) : '',
      );
      const page = query.batch ?? 1;
      const limit = query.limit ?? 20;
      const start = (page - 1) * limit;
      return {
        data: logs.slice(start, start + limit).map((log) =>
          this.toViewLogView(log),
        ),
        count: logs.length,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.listViewLogs.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  async exportRequests(organizationId: string, query: RequestExportQueryDto) {
    try {
      const where: MongoFilter = { organizationId, isDraft: false } as MongoFilter;
      if (query.requestType) where.requestType = query.requestType;
      const dateRange: Record<string, Date> = {};
      if (query.dateFrom) dateRange.$gte = new Date(query.dateFrom);
      if (query.dateTo) dateRange.$lte = new Date(query.dateTo);
      if (Object.keys(dateRange).length > 0) {
        (where as Record<string, unknown>).createdAt = dateRange;
      }

      const requests = await this.requestRepository.findAll(where, {
        createdAt: -1,
      });
      return {
        format: query.format ?? 'json',
        data: requests.map((request) => ({
          requestNumber: request.requestNumber,
          requestType: request.requestType,
          requestTypeLabel: REQUEST_TYPE_LABELS[request.requestType],
          employeeId: request.employeeId,
          employeeName: request.employee?.employeeName ?? null,
          status: request.status,
          direction: request.direction,
          submittedAt: this.formatDateTime(request.submittedAt),
          dueAt: this.formatDateTime(request.dueAt),
          completedAt: this.formatDateTime(request.completedAt),
        })),
        count: requests.length,
      };
    } catch (error: any) {
      error.location = `RequestFlowService.${this.exportRequests.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  private readonly actionHandlers: Record<
    FlowAction,
    (
      organizationId: string,
      user: ICurrentUser,
      request: EmployeeRequestDocument,
      dto: RequestActionDto,
    ) => Promise<EmployeeRequestDocument>
  > = {
    approve: this.approveRequest,
    decline: this.declineRequest,
    verify: this.verifyRequest,
    accept: this.acceptRequest,
    respond: this.respondRequest,
    query: this.queryRequest,
    resend: this.resendRequest,
    withdraw: this.withdrawRequest,
    nudge: this.nudgeRequest,
    'nudge-employee': this.nudgeEmployee,
    'review-record': this.recordReview,
    'close-plan': this.closePlan,
    escalate: this.escalateRequest,
  };

  private async approveRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    return this.applyDecision(
      organizationId,
      user,
      request,
      dto,
      EmployeeRequestStepStatus.APPROVED,
      EmployeeRequestStatus.APPROVED,
      RequestActivityType.APPROVED,
      NotificationType.REQUEST_APPROVED,
      'approved',
    );
  }

  private async declineRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    return this.applyDecision(
      organizationId,
      user,
      request,
      dto,
      EmployeeRequestStepStatus.REJECTED,
      EmployeeRequestStatus.REJECTED,
      RequestActivityType.DECLINED,
      NotificationType.REQUEST_REJECTED,
      'declined',
      true,
    );
  }

  private async verifyRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    return this.applyDecision(
      organizationId,
      user,
      request,
      dto,
      EmployeeRequestStepStatus.VERIFIED,
      EmployeeRequestStatus.APPROVED,
      RequestActivityType.VERIFIED,
      NotificationType.REQUEST_APPROVED,
      'verified',
    );
  }

  private async acceptRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    return this.applyDecision(
      organizationId,
      user,
      request,
      dto,
      EmployeeRequestStepStatus.ACCEPTED,
      EmployeeRequestStatus.ACTIVE,
      RequestActivityType.ACCEPTED,
      NotificationType.REQUEST_STEP_UPDATED,
      'accepted',
    );
  }

  private async respondRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const updated = await this.applyDecision(
      organizationId,
      user,
      request,
      dto,
      EmployeeRequestStepStatus.APPROVED,
      EmployeeRequestStatus.APPROVED,
      RequestActivityType.RESPONDED,
      NotificationType.REQUEST_APPROVED,
      'responded',
    );
    if (dto.details) {
      await this.requestRepository.updateById(String(updated._id), {
        details: { ...updated.details, ...dto.details },
      });
    }
    return updated;
  }

  private async queryRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const steps = this.sortedSteps(request);
    const index = this.activeStepIndex(steps);
    const now = new Date();
    if (index === -1) {
      AppResponse.error({
        message: 'Request has no active step',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    this.approval.assertCanAct(
      await this.approval.actor(organizationId, user),
      request,
      steps[index],
    );
    steps[index] = {
      ...steps[index],
      status: EmployeeRequestStepStatus.QUERIED,
      actedByUserId: user.userId,
      actedByName: user.email,
      comment: this.normalise(dto.question ?? dto.note ?? dto.message),
      decisionMessage: this.normalise(dto.message),
      queriedAt: now,
    };
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        steps,
        status: EmployeeRequestStatus.QUERIED,
        lastActivityAt: now,
        waitingOn: {
          userId:
            dto.queryTarget === 'employee'
              ? null
              : (request.createdBy?.userId ?? null),
          employeeId:
            dto.queryTarget === 'employee'
              ? request.employeeId
              : (request.createdBy?.employeeId ?? null),
          name:
            dto.queryTarget === 'employee'
              ? (request.employee?.employeeName ?? null)
              : (request.createdBy?.name ?? null),
          role: null,
          roleId: null,
          stepId: steps[index].stepId,
          stepOrder: steps[index].order,
          delegatedFromUserId: null,
        },
      },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.QUERIED,
      user,
      dto.question ?? 'Request queried',
      { queryTarget: dto.queryTarget ?? 'requester' },
    );
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.REVIEW,
      NotificationResolution.PENDING,
      user,
      dto.question ?? 'A question was raised on your request',
      request.createdBy?.userId,
    );
    return updated;
  }

  private async resendRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    if (
      request.status !== EmployeeRequestStatus.REJECTED &&
      request.status !== EmployeeRequestStatus.QUERIED
    ) {
      AppResponse.error({
        message: 'Only rejected or queried requests can be resent',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    const now = new Date();
    // Approved steps, and those the system marked, stay as they are.
    const steps = this.sortedSteps(request).map((step) => {
      if (
        step.status === EmployeeRequestStepStatus.APPROVED ||
        step.autoReason
      ) {
        return step;
      }
      return {
        ...step,
        status: EmployeeRequestStepStatus.PENDING,
        actedByUserId: null,
        actedByName: null,
        comment: null,
        decisionReasonCode: null,
        decisionMessage: null,
        queriedAt: null,
        completedAt: null,
      };
    });
    const { active, automatic } = await this.approval.advance(
      request,
      steps,
      now,
    );
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        steps,
        automaticSteps: [...(request.automaticSteps ?? []), ...automatic],
        status: active
          ? EmployeeRequestStatus.PENDING
          : EmployeeRequestStatus.APPROVED,
        currentStepOrder: active?.order ?? steps.length,
        waitingOn: this.approval.waitingOn(request, active),
        resendCount: (request.resendCount ?? 0) + 1,
        lastActivityAt: now,
        closedAt: null,
        completedAt: active ? null : now,
        details: dto.details
          ? { ...request.details, ...dto.details }
          : request.details,
      },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.RESENT,
      user,
      dto.note ?? 'Request edited and resent',
    );
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.APPROVE,
      NotificationResolution.PENDING,
      user,
      `${REQUEST_TYPE_LABELS[request.requestType]} request was resent`,
    );
    return updated;
  }

  private async withdrawRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const now = new Date();
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        status: EmployeeRequestStatus.WITHDRAWN,
        closedAt: now,
        lastActivityAt: now,
        cancellationReason: this.normalise(dto.reason ?? dto.note),
        waitingOn: null,
      },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.WITHDRAWN,
      user,
      dto.reason ?? 'Request withdrawn',
    );
    await this.notify(
      updated,
      NotificationType.REQUEST_CANCELLED,
      NotificationActionType.VIEW,
      NotificationResolution.RESOLVED,
      user,
      `${REQUEST_TYPE_LABELS[request.requestType]} request was withdrawn`,
    );
    return updated;
  }

  private async nudgeRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const now = new Date();
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      { lastNudgedAt: now, lastActivityAt: now },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.NUDGED,
      user,
      dto.note ?? 'Approver nudged',
    );
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.APPROVE,
      NotificationResolution.PENDING,
      user,
      dto.note ?? `${REQUEST_TYPE_LABELS[request.requestType]} request needs attention`,
      await this.waitingRecipients(request),
    );
    return updated;
  }

  private async nudgeEmployee(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const now = new Date();
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      { lastNudgedAt: now, lastActivityAt: now },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.NUDGED,
      user,
      dto.note ?? 'Employee nudged',
    );
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.REVIEW,
      NotificationResolution.PENDING,
      user,
      dto.note ?? `${REQUEST_TYPE_LABELS[request.requestType]} request needs your response`,
      request.createdBy?.userId,
      request.employee?.email ? [request.employee.email] : undefined,
    );
    return updated;
  }

  private async recordReview(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const steps = this.sortedSteps(request);
    const index = this.activeStepIndex(steps);
    const now = new Date();
    if (index !== -1) {
      this.approval.assertCanAct(
        await this.approval.actor(organizationId, user),
        request,
        steps[index],
      );
      steps[index] = {
        ...steps[index],
        status: EmployeeRequestStepStatus.APPROVED,
        actedByUserId: user.userId,
        actedByName: user.email,
        comment: this.normalise(dto.note ?? dto.response),
        completedAt: now,
      };
    }
    const next = await this.approval.advance(request, steps, now);
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        steps,
        automaticSteps: [
          ...(request.automaticSteps ?? []),
          ...next.automatic,
        ],
        waitingOn: this.approval.waitingOn(request, next.active),
        details: dto.details
          ? { ...request.details, ...dto.details }
          : request.details,
        lastActivityAt: now,
      },
    ))!;
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.REVIEWED,
      user,
      dto.note ?? 'Review recorded',
    );
    return updated;
  }

  private async closePlan(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const now = new Date();
    const saved = (await this.requestRepository.updateById(
      String(request._id),
      {
        status: EmployeeRequestStatus.CLOSED,
        closedAt: now,
        completedAt: now,
        lastActivityAt: now,
        pipPlan: {
          status: 'closed',
          outcome: this.normalise(dto.outcome) ?? 'closed',
          reviewDate: request.pipPlan?.reviewDate ?? null,
          closedAt: now,
          objectives: request.pipPlan?.objectives ?? {},
        },
      },
    ))!;
    const updated = await this.letterService.onCompleted(saved);
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.PLAN_CLOSED,
      user,
      dto.outcome ?? 'Performance plan closed',
    );
    return updated;
  }

  private async escalateRequest(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
  ) {
    const updated = await this.escalateInternal(organizationId, request, user);
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.ESCALATED,
      user,
      dto.note ?? 'Request escalated',
    );
    return updated;
  }

  private async escalateInternal(
    organizationId: string,
    request: EmployeeRequestDocument,
    user: ICurrentUser | null,
  ) {
    const steps = this.sortedSteps(request);
    const index = this.activeStepIndex(steps);
    const now = new Date();
    let automatic = request.automaticSteps ?? [];
    let waitingOn = request.waitingOn;
    if (index !== -1) {
      const current = steps[index];
      const before = current.status;
      current.status = EmployeeRequestStepStatus.ESCALATED;
      current.escalatedAt = now;
      const next = await this.approval.advance(request, steps, now);
      automatic = [...automatic, ...next.automatic];
      if (next.active) {
        waitingOn = this.approval.waitingOn(request, next.active);
      } else {
        // Nowhere to escalate to: it stays with the current approver.
        current.status = before;
      }
    }
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        steps,
        automaticSteps: automatic,
        waitingOn,
        lastEscalatedAt: now,
        lastActivityAt: now,
        escalationCount: (request.escalationCount ?? 0) + 1,
      },
    ))!;
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.APPROVE,
      NotificationResolution.PENDING,
      user,
      `${REQUEST_TYPE_LABELS[request.requestType]} request was escalated`,
    );
    return updated;
  }

  /** Tells HR admins, leaving the request with its current approver. */
  private async escalateToHr(request: EmployeeRequestDocument) {
    const now = new Date();
    const updated = (await this.requestRepository.updateById(
      String(request._id),
      {
        lastEscalatedAt: now,
        lastActivityAt: now,
        escalationCount: (request.escalationCount ?? 0) + 1,
      },
    ))!;
    await this.notify(
      updated,
      NotificationType.REQUEST_STEP_UPDATED,
      NotificationActionType.APPROVE,
      NotificationResolution.PENDING,
      null,
      `${REQUEST_TYPE_LABELS[request.requestType]} request was escalated to HR`,
    );
  }

  private async applyDecision(
    organizationId: string,
    user: ICurrentUser,
    request: EmployeeRequestDocument,
    dto: RequestActionDto,
    stepStatus: EmployeeRequestStepStatus,
    terminalStatus: EmployeeRequestStatus,
    activityType: RequestActivityType,
    notificationType: NotificationType,
    outcome: string,
    rejected = false,
  ) {
    const steps = this.sortedSteps(request);
    const index = this.activeStepIndex(steps);
    if (index === -1) {
      AppResponse.error({
        message: 'Request has no active step',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    if (dto.stepId && steps[index]?.stepId !== dto.stepId) {
      AppResponse.error({
        message: 'Step is not the current request step',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const now = new Date();
    const activeStep = steps[index];
    this.approval.assertCanAct(
      await this.approval.actor(organizationId, user),
      request,
      activeStep,
    );
    steps[index] = {
      ...activeStep,
      status: stepStatus,
      actedByUserId: user.userId,
      actedByName: user.email,
      comment: this.normalise(dto.note ?? dto.message),
      decisionReasonCode: this.normalise(dto.reasonCode),
      decisionMessage: this.normalise(dto.message),
      completedAt: now,
      acceptedAt: stepStatus === EmployeeRequestStepStatus.ACCEPTED ? now : null,
      verifiedAt: stepStatus === EmployeeRequestStepStatus.VERIFIED ? now : null,
    };

    let status = terminalStatus;
    let completedAt: Date | null = null;
    let active: RequestStepSnapshot | null = null;
    let automatic = request.automaticSteps ?? [];
    if (rejected) {
      completedAt = now;
    } else {
      const next = await this.approval.advance(request, steps, now);
      active = next.active;
      automatic = [...automatic, ...next.automatic];
      if (active) {
        status =
          stepStatus === EmployeeRequestStepStatus.ACCEPTED
            ? EmployeeRequestStatus.ACTIVE
            : EmployeeRequestStatus.IN_PROGRESS;
      } else {
        completedAt = now;
        // The final acknowledgement completes the request.
        if (stepStatus === EmployeeRequestStepStatus.ACCEPTED) {
          if (activeStep.stepId === ACKNOWLEDGEMENT_STEP_ID) {
            status = EmployeeRequestStatus.APPROVED;
          }
        }
      }
    }

    const saved = (await this.requestRepository.updateById(
      String(request._id),
      {
        steps,
        automaticSteps: automatic,
        status,
        currentStepOrder: active?.order ?? activeStep.order,
        completedAt,
        closedAt: rejected ? now : (request.closedAt ?? null),
        lastActivityAt: now,
        waitingOn: this.approval.waitingOn(request, active),
      },
    ))!;
    const updated = await this.letterService.onCompleted(saved);

    await this.recordActivity(
      organizationId,
      String(request._id),
      activityType,
      user,
      dto.note ?? `${REQUEST_TYPE_LABELS[request.requestType]} request ${outcome}`,
      {
        reasonCode: dto.reasonCode,
        message: dto.message,
        notifyRequester: dto.notifyRequester,
      },
    );
    await this.notify(
      updated,
      notificationType,
      rejected
        ? NotificationActionType.VIEW
        : completedAt
          ? NotificationActionType.VIEW
          : NotificationActionType.APPROVE,
      rejected || completedAt
        ? NotificationResolution.RESOLVED
        : NotificationResolution.PENDING,
      user,
      `${REQUEST_TYPE_LABELS[request.requestType]} request ${outcome}`,
      request.createdBy?.userId,
    );
    return updated;
  }

  private async createRequestDocument(
    organizationId: string,
    requestId: string,
    dto: AddRequestDocumentDto,
    user: ICurrentUser | null,
  ) {
    const request = await this.getRequestOrFail(organizationId, requestId);
    const document = await this.documentRepository.create({
      organizationId,
      requestId: String(request._id),
      templateId: this.normalise(dto.templateId),
      type: dto.type ?? 'generated',
      name: dto.name,
      url: dto.url,
      publicId: this.normalise(dto.publicId),
      status: RequestDocumentStatus.DRAFT,
      createdByUserId: user?.userId ?? null,
    });
    await this.requestRepository.updateById(String(request._id), {
      documentIds: [
        ...(request.documentIds ?? []),
        String(document._id),
      ],
      lastActivityAt: new Date(),
    });
    await this.recordActivity(
      organizationId,
      String(request._id),
      RequestActivityType.DOCUMENT_ADDED,
      user,
      `${dto.name} added`,
    );
    return document;
  }

  private async syncWaitingOn(request: EmployeeRequestDocument) {
    const steps = this.sortedSteps(request);
    await this.requestRepository.updateById(String(request._id), {
      waitingOn: this.approval.waitingOn(request, this.activeStep(steps)),
    });
  }

  private buildQueueFilter(
    organizationId: string,
    user: ICurrentUser,
    actor: RequestActor,
    query: RequestQueueQueryDto,
  ): MongoFilter {
    const conditions: Record<string, unknown>[] = [
      { organizationId },
      { isDraft: false },
    ];
    const scope = query.scope ?? 'your';

    if (scope === 'your') {
      conditions.push({
        $or: [
          { 'createdBy.userId': user.userId },
          { 'raisedBy.userId': user.userId },
          ...(user.employeeId ? [{ employeeId: user.employeeId }] : []),
        ],
      });
    } else if (scope === 'employee') {
      conditions.push({
        $or: [
          { 'createdBy.userId': { $ne: user.userId } },
          {
            $and: [
              { employeeId: { $ne: user.employeeId ?? '' } },
              { direction: RequestDirection.OUTGOING },
            ],
          },
        ],
      });
    } else {
      conditions.push({
        $or: [
          { 'steps.assigneeUserId': user.userId },
          { 'waitingOn.userId': user.userId },
          ...this.approval.roleClauses(actor, 'waitingOn.roleId'),
          // Steps without an organization role (older workflows).
          {
            'waitingOn.roleId': null,
            'waitingOn.role': {
              $in: actor.roles.flatMap((role) => role.parentSystemRole ?? []),
            },
          },
        ],
      });
    }

    if (query.requestType) conditions.push({ requestType: query.requestType });
    if (query.status) conditions.push({ status: query.status });
    if (query.direction) conditions.push({ direction: query.direction });
    if (query.waitingOn?.trim()) {
      const value = this.escapeRegex(query.waitingOn.trim());
      conditions.push({
        $or: [
          { 'waitingOn.name': { $regex: value, $options: 'i' } },
          { 'waitingOn.role': { $regex: value, $options: 'i' } },
          { 'steps.responsibleParty': { $regex: value, $options: 'i' } },
        ],
      });
    }

    const dateField =
      query.direction === RequestDirection.OUTGOING ? 'sentAt' : 'raisedAt';
    const sentRange: Record<string, Date> = {};
    if (query.sentFrom) sentRange.$gte = new Date(query.sentFrom);
    if (query.sentTo) sentRange.$lte = new Date(query.sentTo);
    if (Object.keys(sentRange).length > 0) {
      conditions.push({ [dateField]: sentRange });
    }

    if (query.search?.trim()) {
      const value = this.escapeRegex(query.search.trim());
      conditions.push({
        $or: [
          { requestNumber: { $regex: value, $options: 'i' } },
          { 'employee.employeeName': { $regex: value, $options: 'i' } },
          { 'employee.email': { $regex: value, $options: 'i' } },
          { 'employee.employeeUniqueId': { $regex: value, $options: 'i' } },
        ],
      });
    }

    return (conditions.length === 1
      ? conditions[0]
      : { $and: conditions }) as MongoFilter;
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
        action: (step.action as RequestStepActionKind) ?? RequestStepActionKind.APPROVE,
        assigneeUserId: assignee.userId,
        assigneeRole: assignee.role ?? step.assigneeRole ?? null,
        assigneeEmployeeId: assignee.employeeId ?? step.assigneeEmployeeId ?? null,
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
    if (label.includes('line manager')) {
      return {
        userId: null,
        employeeId: (employee?.lineManagerId as string | null) ?? null,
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

  private buildSentTo(
    direction: RequestDirection,
    employee: Record<string, unknown>,
    raisedBy: RequestPartySnapshot,
  ): RequestPartySnapshot {
    if (direction === RequestDirection.OUTGOING) {
      return {
        userId: null,
        employeeId: (employee.employeeId as string | null) ?? null,
        name: (employee.employeeName as string | null) ?? null,
        email: (employee.email as string | null) ?? null,
        role: SystemRole.EMPLOYEE,
      };
    }
    return raisedBy;
  }

  private buildAttachments(
    attachments: RequestAttachmentDto[] | undefined,
    user: ICurrentUser,
    uploadedAt: Date,
  ) {
    return (attachments ?? []).map((attachment) => ({
      id: new Types.ObjectId().toHexString(),
      url: attachment.url,
      publicId: this.normalise(attachment.publicId),
      name: this.normalise(attachment.name),
      mimeType: this.normalise(attachment.mimeType),
      size: attachment.size ?? 0,
      category: attachment.category ?? 'general',
      required: attachment.required ?? false,
      uploadedByUserId: user.userId,
      uploadedAt,
    }));
  }

  /** What the request keeps from its type: restricted, and who it is about. */
  private async typeSnapshot(organizationId: string, type: string) {
    const [settings, config] = await Promise.all([
      this.settingsRepository.ensure(organizationId),
      this.typeConfigRepository.findByType(organizationId, type),
    ]);
    return {
      typeDirection: config?.direction ?? null,
      visibility: {
        restricted: config?.restricted ?? false,
        logViews: this.toVisibilityView(settings).logViews,
        retentionUntil: null,
      },
    };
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
    dto: { requestType: RequestType; workflowId?: string; direction: RequestDirection },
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
    const types = await this.typeConfigRepository.findByOrganization(
      organizationId,
    );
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
      data.direction ??
      existing?.direction ??
      RequestTypeDirection.TO_EMPLOYEE;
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
    if (data.documentTemplateId) {
      const settings = await this.settingsRepository.ensure(organizationId);
      if (
        !settings.templates.some((item) => item.id === data.documentTemplateId)
      ) {
        fail('Template not found.');
      }
    }
  }

  private async waitingRecipients(
    request: EmployeeRequestDocument,
  ): Promise<string[]> {
    const roleId = request.waitingOn?.roleId;
    if (roleId) {
      const role = (await this.approval.roles(request.organizationId)).find(
        (item) => item.id === roleId,
      );
      return role
        ? this.approval.eligibleHolders(
            request.organizationId,
            role,
            await this.approval.subject(request.employeeId),
          )
        : [];
    }
    const userId =
      request.waitingOn?.userId ?? request.waitingOn?.employeeId ?? null;
    return userId ? [userId] : [];
  }

  private async resolveEmployeeId(
    organizationId: string,
    employeeId?: string,
  ): Promise<string> {
    const resolved = employeeId?.trim();
    if (!resolved) {
      AppResponse.error({
        message: 'Employee ID is required',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    const employee = await this.employeeRepository.findById(resolved!);
    if (!employee || employee.organizationId !== organizationId) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return resolved!;
  }

  private async getEmployeeSnapshot(employeeId: string) {
    const employee = await this.employeeRepository.findById(employeeId);
    if (!employee) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    const jobTitle =
      employee!.jobTitleCode
        ? await this.employeeRepository
            .findOne({ employeeId })
            .then(() => null)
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

  private toCreatorSnapshot(user: ICurrentUser) {
    return {
      userId: user.userId,
      email: user.email,
      employeeId: this.normalise(user.employeeId),
      name: user.email,
    };
  }

  private toPartySnapshot(user: ICurrentUser): RequestPartySnapshot {
    return {
      userId: user.userId,
      employeeId: this.normalise(user.employeeId),
      name: user.email,
      email: user.email,
      role: null,
    };
  }

  private async getRequestOrFail(
    organizationId: string,
    identifier: string,
  ): Promise<EmployeeRequestDocument> {
    const request =
      (await this.requestRepository.findById(identifier)) ??
      (await this.requestRepository
        .findAll(
          {
            organizationId,
            requestNumber: identifier,
          } as MongoFilter,
          {},
          1,
        )
        .then((items) => items[0] ?? null));
    if (!request || request.organizationId !== organizationId) {
      AppResponse.error({
        message: 'Request not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return request!;
  }

  private async getOwnDraftOrFail(
    organizationId: string,
    user: ICurrentUser,
    draftId: string,
  ): Promise<EmployeeRequestDocument> {
    const draft = await this.getRequestOrFail(organizationId, draftId);
    if (!draft.isDraft || draft.createdBy?.userId !== user.userId) {
      AppResponse.error({
        message: 'Draft not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return draft;
  }

  private async recordActivity(
    organizationId: string,
    requestId: string,
    type: RequestActivityType,
    user: ICurrentUser | null,
    message: string,
    metadata: Record<string, unknown> = {},
  ): Promise<RequestActivity> {
    return this.activityRepository.create({
      organizationId,
      requestId,
      type,
      actorUserId: user?.userId ?? null,
      actorName: user?.email ?? 'System',
      message,
      metadata,
    });
  }

  private async notify(
    request: EmployeeRequestDocument,
    type: NotificationType,
    actionType: NotificationActionType,
    resolution: NotificationResolution,
    user: ICurrentUser | null,
    message: string,
    recipientUserId?: string | string[] | null,
    recipientEmails?: string[],
  ) {
    const hidden = await this.approval.hiddenRecipientIds(request);
    await this.notificationService.dispatch({
      organizationId: request.organizationId,
      type,
      subjectEmployeeId: request.employeeId,
      category: NotificationCategory.REQUEST,
      message,
      createdByUserId: user?.userId ?? 'system',
      createdByEmail: user?.email ?? 'system',
      actor: {
        id: request.employeeId,
        name: request.employee?.employeeName ?? null,
        avatarUrl: request.employee?.avatarUrl ?? null,
      },
      entity: {
        type: NotificationEntityType.REQUEST,
        id: String(request._id),
      },
      action: { type: actionType, resolution },
      metadata: {
        requestId: String(request._id),
        requestNumber: request.requestNumber,
        requestType: request.requestType,
        status: request.status,
      },
      recipientUserIds: [recipientUserId ?? []].flat(),
      recipientEmails: hidden.length > 0 ? [] : recipientEmails,
      excludeUserIds: [...(user ? [user.userId] : []), ...hidden],
    });
  }

  private sortedSteps(request: EmployeeRequestDocument): RequestStepSnapshot[] {
    return [...(request.steps ?? [])].sort((a, b) => a.order - b.order);
  }

  private activeStep(steps: RequestStepSnapshot[]): RequestStepSnapshot | null {
    const index = this.activeStepIndex(steps);
    return index === -1 ? null : steps[index];
  }

  private activeStepIndex(steps: RequestStepSnapshot[]): number {
    const inProgress = steps.findIndex(
      (step) => step.status === EmployeeRequestStepStatus.IN_PROGRESS,
    );
    if (inProgress !== -1) return inProgress;
    return steps.findIndex(
      (step) => step.status === EmployeeRequestStepStatus.PENDING,
    );
  }

  private toDisplayState(request: EmployeeRequestDocument): RequestDisplayState {
    if (request.isDraft) return RequestDisplayState.DRAFT;
    switch (request.status) {
      case EmployeeRequestStatus.PENDING:
      case EmployeeRequestStatus.IN_PROGRESS:
        return RequestDisplayState.IN_REVIEW;
      case EmployeeRequestStatus.AWAITING_EMPLOYEE:
        return RequestDisplayState.AWAITING_EMPLOYEE;
      case EmployeeRequestStatus.AWAITING_RESPONSE:
        return RequestDisplayState.AWAITING_RESPONSE;
      case EmployeeRequestStatus.QUERIED:
        return RequestDisplayState.QUERIED;
      case EmployeeRequestStatus.ACTIVE:
        return RequestDisplayState.ACTIVE;
      case EmployeeRequestStatus.APPROVED:
        return RequestDisplayState.COMPLETED;
      case EmployeeRequestStatus.REJECTED:
        return RequestDisplayState.REJECTED;
      case EmployeeRequestStatus.WITHDRAWN:
        return RequestDisplayState.WITHDRAWN;
      case EmployeeRequestStatus.CLOSED:
        return RequestDisplayState.CLOSED;
      default:
        return RequestDisplayState.IN_REVIEW;
    }
  }

  private toFlowView(request: EmployeeRequestDocument) {
    const steps = this.sortedSteps(request);
    const active = this.activeStep(steps);
    const completed = steps.filter(
      (step) =>
        !!step.autoReason ||
        step.status === EmployeeRequestStepStatus.APPROVED ||
        step.status === EmployeeRequestStepStatus.VERIFIED ||
        step.status === EmployeeRequestStepStatus.ACCEPTED,
    ).length;

    return {
      id: String(request._id),
      requestNumber: request.requestNumber ?? null,
      requestType: request.requestType,
      requestTypeLabel: REQUEST_TYPE_LABELS[request.requestType],
      title: `${REQUEST_TYPE_LABELS[request.requestType]} for ${request.employee?.employeeName ?? request.employeeId}`,
      status: request.status,
      displayState: this.toDisplayState(request),
      direction: request.direction,
      isDraft: request.isDraft,
      reason: request.reason ?? null,
      details: request.details ?? {},
      employee: request.employee ?? null,
      createdBy: request.createdBy ?? null,
      raisedBy: request.raisedBy ?? null,
      sentTo: request.sentTo ?? null,
      waitingOn: request.waitingOn ?? null,
      workflow: {
        id: request.workflowId ?? null,
        name: request.workflowName ?? null,
      },
      currentStep: active
        ? {
            stepId: active.stepId,
            order: active.order,
            responsibleParty: active.responsibleParty,
            action: active.action,
            assigneeUserId: active.assigneeUserId,
            assigneeEmployeeId: active.assigneeEmployeeId,
            assigneeRole: active.assigneeRole,
            approverRoleId: active.approverRoleId ?? null,
            dueAt: this.formatDateTime(active.dueAt),
          }
        : null,
      steps: steps.map((step) => ({
        stepId: step.stepId,
        order: step.order,
        responsibleParty: step.responsibleParty,
        action: step.action,
        status: step.status,
        assigneeUserId: step.assigneeUserId,
        assigneeRole: step.assigneeRole,
        assigneeEmployeeId: step.assigneeEmployeeId,
        approverRoleId: step.approverRoleId ?? null,
        autoReason: step.autoReason ?? null,
        dueAt: this.formatDateTime(step.dueAt),
        actedByUserId: step.actedByUserId,
        actedByName: step.actedByName,
        comment: step.comment,
        decisionReasonCode: step.decisionReasonCode,
        decisionMessage: step.decisionMessage,
        startedAt: this.formatDateTime(step.startedAt),
        completedAt: this.formatDateTime(step.completedAt),
        queriedAt: this.formatDateTime(step.queriedAt),
        verifiedAt: this.formatDateTime(step.verifiedAt),
        escalatedAt: this.formatDateTime(step.escalatedAt),
      })),
      automaticSteps: request.automaticSteps ?? [],
      progress:
        steps.length === 0 ? 0 : Math.round((completed / steps.length) * 100),
      completedSteps: completed,
      totalSteps: steps.length,
      attachments: request.attachments ?? [],
      attachmentUrls: request.attachmentUrls ?? [],
      documentIds: request.documentIds ?? [],
      documentTemplateId: request.documentTemplateId ?? null,
      tokens: request.tokens ?? null,
      issuedLetter: request.issuedLetter ?? null,
      pipPlan: request.pipPlan ?? null,
      visibility: request.visibility ?? null,
      effectiveDate: this.formatDate(request.effectiveDate),
      endDate: this.formatDate(request.endDate),
      sentAt: this.formatDateTime(request.sentAt),
      raisedAt: this.formatDateTime(request.raisedAt),
      dueAt: this.formatDateTime(request.dueAt),
      closedAt: this.formatDateTime(request.closedAt),
      lastActivityAt: this.formatDateTime(request.lastActivityAt),
      lastNudgedAt: this.formatDateTime(request.lastNudgedAt),
      lastReminderAt: this.formatDateTime(request.lastReminderAt),
      lastEscalatedAt: this.formatDateTime(request.lastEscalatedAt),
      reminderCount: request.reminderCount ?? 0,
      escalationCount: request.escalationCount ?? 0,
      resendCount: request.resendCount ?? 0,
      availableActions: this.availableActions(request, active),
      submittedAt: this.formatDateTime(request.submittedAt),
      completedAt: this.formatDateTime(request.completedAt),
      createdAt: this.formatDateTime(request.createdAt),
      updatedAt: this.formatDateTime(request.updatedAt),
    };
  }

  private availableActions(
    request: EmployeeRequestDocument,
    active: RequestStepSnapshot | null,
  ): string[] {
    if (request.isDraft) return ['save_draft', 'submit', 'delete_draft'];
    if (
      [
        EmployeeRequestStatus.APPROVED,
        EmployeeRequestStatus.REJECTED,
        EmployeeRequestStatus.WITHDRAWN,
        EmployeeRequestStatus.CLOSED,
      ].includes(request.status)
    ) {
      return ['view'];
    }
    const actions = ['view', 'withdraw', 'nudge', 'nudge_employee', 'escalate'];
    if (active?.action === RequestStepActionKind.VERIFY) actions.push('verify');
    else if (active?.action === RequestStepActionKind.ACCEPT)
      actions.push('accept', 'decline');
    else if (active?.action === RequestStepActionKind.RESPOND)
      actions.push('respond', 'query');
    else if (active?.action === RequestStepActionKind.REVIEW)
      actions.push('review_record');
    else if (active?.action === RequestStepActionKind.CLOSE_PLAN)
      actions.push('close_plan');
    else actions.push('approve', 'decline', 'query');
    return [...new Set(actions)];
  }

  private toDocumentView(document: RequestDocumentDocument) {
    return {
      id: String(document._id),
      requestId: document.requestId,
      templateId: document.templateId,
      type: document.type,
      name: document.name,
      url: document.url,
      publicId: document.publicId,
      status: document.status,
      isSigned: document.isSigned,
      isIssued: document.isIssued,
      signedAt: this.formatDateTime(document.signedAt),
      issuedAt: this.formatDateTime(document.issuedAt),
      version: document.version,
      createdAt: this.formatDateTime(document.createdAt),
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

  private async getApprovalRouteOrFail(organizationId: string, routeId: string) {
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
    return direction === RequestDirection.INCOMING
      ? RequestTypeDirection.FROM_EMPLOYEE
      : RequestTypeDirection.TO_EMPLOYEE;
  }

  private definedValues<T extends Record<string, unknown>>(data: T): Partial<T> {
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
    const keys = Object.keys(DEFAULT_REMINDER_POLICY) as (keyof ReminderPolicy)[];

    // `??` would turn a reminder that is switched off (null) back on.
    return Object.fromEntries(
      keys.map((key) => [
        key,
        stored?.[key] === undefined ? DEFAULT_REMINDER_POLICY[key] : stored[key],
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

  private toViewLogView(log: {
    _id: unknown;
    requestId: string;
    viewerUserId: string;
    viewerEmail: string | null;
    reason: string | null;
    createdAt?: Date;
  }) {
    return {
      id: String(log._id),
      requestId: log.requestId,
      viewerUserId: log.viewerUserId,
      viewerEmail: log.viewerEmail,
      reason: log.reason,
      createdAt: this.formatDateTime(log.createdAt),
    };
  }

  private async assertCanAccessRequest(
    request: EmployeeRequestDocument,
    user: ICurrentUser,
  ): Promise<void> {
    const actor = await this.approval.actor(request.organizationId, user);
    if (await this.approval.canView(request, actor)) return;

    AppResponse.error({
      message: 'You do not have access to this request',
      status: HttpStatus.FORBIDDEN,
    });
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
    return typeof value === 'string' && value.trim()
      ? new Date(value)
      : null;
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
