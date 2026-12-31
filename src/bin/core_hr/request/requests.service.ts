import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { QueryFilter, Types } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { MssContext } from '../../../common/mss/mss-context';
import { AppResponse } from '../../../common/response/app-response';
import { buildEmail, buildMessage, lowerFirst } from '../../../email/email';
import type { BuiltEmail } from '../../../email/email.types';
import { EmailService } from '../../../email/email.service';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';
import { NotificationService } from '../../generic/notification/notification.service';
import { RequestTypeDirection } from '../../generic/setting/request-management/enum/request-management.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import {
  ListRequestsQueryDto,
  ListSelfServiceQueryDto,
  RequestAttachmentInputDto,
  RequestValueDto,
  ResendRequestDto,
  SignRequestDto,
  SaveRequestDraftDto,
  SelfServiceSendDto,
  SendRequestDto,
  UpdateRequestDraftDto,
} from './dto/requests.dto';
import { RunReminderDto } from './dto/request-flow.dto';
import { RequestTypeConfig } from './entity/request-flow.schema';
import {
  RecordApprover,
  RecordSignature,
  RequestAutoReason,
  RequestRecordDocument,
} from './entity/request-record.schema';
import {
  ApproverStatus,
  EmployeeStepStatus,
  OPEN_STATUSES,
  RequestActivityKind,
  RequestStatus,
  SignatureStatus,
} from './enum/request-record.enum';
import { defaultFieldsFor, validateDetails } from './form/request-fields';
import type { StoredFormField } from './form/request-fields';
import {
  RequestActor,
  RequestApprovalService,
} from './request-approval.service';
import { RequestDefaultsService } from './request-defaults.service';
import { RequestRecordRepository } from './repository/request-record.repository';
import {
  ApprovalRouteRepository,
  RequestCounterRepository,
  RequestSettingsRepository,
  RequestTypeConfigRepository,
  RequestViewLogRepository,
} from './repository/request-flow.repository';
import { DEFAULT_VISIBILITY_POLICY } from './util/visibility-policy';

type Mode = 'admin' | 'ess';
type Where = QueryFilter<RequestRecordDocument>;
type IssuedFile = { url: string; publicId?: string | null };

interface Person {
  userId: string;
  name: string | null;
  roleName?: string | null;
  onBehalf?: boolean;
}

interface Notice {
  type: NotificationType;
  message: string;
  userIds?: string[];
  emails?: string[];
  action?: NotificationActionType;
  resolution?: NotificationResolution;
}

const PAGE = 20;

@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(
    @Inject(RequestRecordRepository)
    private readonly records: RequestRecordRepository,
    @Inject(RequestTypeConfigRepository)
    private readonly typeRepository: RequestTypeConfigRepository,
    @Inject(ApprovalRouteRepository)
    private readonly routeRepository: ApprovalRouteRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
    @Inject(RequestCounterRepository)
    private readonly counterRepository: RequestCounterRepository,
    @Inject(RequestViewLogRepository)
    private readonly viewLogRepository: RequestViewLogRepository,
    @Inject(RequestApprovalService)
    private readonly approval: RequestApprovalService,
    @Inject(RequestDefaultsService)
    private readonly defaults: RequestDefaultsService,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly departmentRepository: OrganizationDepartmentRepository,
  ) {}

  // ---------------------------------------------------------------- admin

  async list(
    organizationId: string,
    user: ICurrentUser,
    query: ListRequestsQueryDto,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const scope = query.scope ?? 'your';
    let rows = await this.scopeRecords(
      organizationId,
      user,
      actor,
      scope,
      query,
    );

    if (query.myTurn) {
      rows = rows.filter((record) => this.waitingOn(actor, record));
    }
    return this.page(rows, query, actor, 'admin');
  }

  async summary(organizationId: string, user: ICurrentUser) {
    const actor = await this.approval.actor(organizationId, user);
    const [your, employee, approvals] = await Promise.all([
      this.scopeRecords(organizationId, user, actor, 'your', {}),
      this.scopeRecords(organizationId, user, actor, 'employee', {}),
      this.scopeRecords(organizationId, user, actor, 'approvals', {}),
    ]);
    return {
      your: { total: your.length },
      employee: { total: employee.length },
      approvals: {
        total: approvals.length,
        waiting: approvals.filter((record) => this.waitingOn(actor, record))
          .length,
      },
    };
  }

  async send(organizationId: string, user: ICurrentUser, dto: SendRequestDto) {
    await this.defaults.ensure(organizationId);
    const config = await this.configOrFail(organizationId, dto.requestType);
    if (config.direction !== RequestTypeDirection.TO_EMPLOYEE) {
      this.fail('Only the employee can raise this request type.');
    }

    const employeeId = dto.employeeId ?? null;
    if (!employeeId) this.fail('Choose the employee this request is about.');
    const employee = await this.employeeOrFail(organizationId, employeeId!);

    const actor = await this.approval.actor(organizationId, user);
    this.approval.assertCanRaise(config, actor, employeeId!);

    const values = this.checkValues(config, dto.values ?? [], true);
    const attachments = this.checkAttachments(config, dto.attachments ?? []);
    const person = await this.adminPerson(user);

    const record = this.records.build({
      organizationId,
      raisedBy: person,
      raisedByEmployee: false,
    } as never);
    await this.launch(record, {
      config,
      employee,
      values,
      attachments,
      person,
      raiserActor: actor,
      mode: 'admin',
    });
    return this.detail(record, actor, 'admin');
  }

  async saveDraft(
    organizationId: string,
    user: ICurrentUser,
    dto: SaveRequestDraftDto,
  ) {
    const { config, employee, values, attachments } = await this.draftParts(
      organizationId,
      user,
      dto,
    );
    const record = await this.records.create({
      organizationId,
      requestType: config.type,
      requestTypeLabel: config.label,
      restricted: config.restricted,
      direction: config.direction,
      status: RequestStatus.DRAFT,
      employeeId: employee ? String(employee._id) : null,
      employee: employee ? this.employeeSnapshot(employee) : null,
      raisedBy: await this.adminPerson(user),
      raisedByEmployee: false,
      values: values as never,
      attachments: attachments as never,
    } as never);
    return this.draftView(record);
  }

  async updateDraft(
    organizationId: string,
    user: ICurrentUser,
    dto: UpdateRequestDraftDto,
  ) {
    const draft = await this.ownDraftOrFail(organizationId, user, dto.draftId);
    const { employee, values, attachments } = await this.draftParts(
      organizationId,
      user,
      { ...dto, requestType: dto.requestType ?? draft.requestType },
    );
    draft.employeeId = employee ? String(employee._id) : null;
    draft.employee = employee
      ? (this.employeeSnapshot(employee) as never)
      : null;
    draft.values = values as never;
    draft.attachments = attachments as never;
    await this.records.save(draft);
    return this.draftView(draft);
  }

  async getDraft(organizationId: string, user: ICurrentUser, draftId: string) {
    const draft = await this.ownDraftOrFail(organizationId, user, draftId);
    return this.draftView(draft);
  }

  private async draftView(draft: RequestRecordDocument) {
    const employee = draft.employeeId
      ? await this.employeeRepository.findById(draft.employeeId)
      : null;
    return {
      id: String(draft._id),
      requestType: draft.requestType,
      employee: employee
        ? {
            employeeId: String(employee._id),
            employeeName: this.employeeName(employee),
            email: employee.email,
            employeeUniqueId: employee.employeeId ?? null,
            department: employee.departmentCode ?? null,
            jobTitle: employee.jobTitleCode ?? null,
          }
        : null,
      values: draft.values.map((item) => ({
        key: item.key,
        value: item.value,
      })),
      attachments: draft.attachments.map((item) => this.attachmentView(item)),
    };
  }

  async deleteDraft(
    organizationId: string,
    user: ICurrentUser,
    draftId: string,
  ) {
    const draft = await this.ownDraftOrFail(organizationId, user, draftId);
    await this.records.deleteById(String(draft._id));
    return 'Draft deleted';
  }

  async retrieve(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'admin',
    );
    await this.logView(record, user);
    return this.detail(record, actor, 'admin');
  }

  async approve(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    note?: string,
    issuedFile?: IssuedFile | null,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'admin',
    );
    const step = this.currentApprover(record);
    if (!step || !this.canAct(actor, record)) {
      this.fail(
        'You cannot approve this request right now.',
        HttpStatus.FORBIDDEN,
      );
    }

    const person = this.actingAs(
      await this.adminPerson(user),
      actor,
      step!.roleId,
      record.employeeId!,
    );
    const now = new Date();
    step!.status = ApproverStatus.APPROVED;
    step!.actedBy = person as never;
    step!.actedAt = now;
    step!.note = note?.trim() || null;
    this.log(record, RequestActivityKind.APPROVED, person, {
      target: step!.roleName,
      message: step!.note,
    });

    await this.moveOn(record, { now, raiserActor: null, issuedFile });
    await this.persist(record);
    await this.fileIssuedLetter(record);
    if (record.status === RequestStatus.IN_REVIEW) {
      await this.emailNextApprovers(record);
    } else {
      await this.emailDecision(record, actor);
    }
    return this.detail(record, actor, 'admin');
  }

  async sign(organizationId: string, user: ICurrentUser, dto: SignRequestDto) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      dto.requestId,
      actor,
      'admin',
    );
    const signature = this.signableBy(record, actor, 'admin');
    if (!signature) {
      this.fail('You cannot sign this request.', HttpStatus.FORBIDDEN);
    }
    await this.applySignature(
      record,
      signature!,
      this.actingAs(
        await this.adminPerson(user),
        actor,
        signature!.roleId,
        record.employeeId!,
      ),
      dto,
      user,
    );
    return this.detail(record, actor, 'admin');
  }

  async selfSign(
    organizationId: string,
    user: ICurrentUser,
    dto: SignRequestDto,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      dto.requestId,
      actor,
      'ess',
    );
    const signature = this.signableBy(record, actor, 'ess');
    if (!signature) {
      this.fail('You cannot sign this request.', HttpStatus.FORBIDDEN);
    }
    await this.applySignature(
      record,
      signature!,
      {
        ...(await this.person(user, 'ess')),
        roleName: signature!.roleName,
        onBehalf: false,
      },
      dto,
      user,
    );
    return this.detail(record, actor, 'ess');
  }

  async decline(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    reason: string,
    message: string,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'admin',
    );
    const step = this.currentApprover(record);
    if (!step || !this.canAct(actor, record)) {
      this.fail(
        'You cannot decline this request right now.',
        HttpStatus.FORBIDDEN,
      );
    }

    const person = this.actingAs(
      await this.adminPerson(user),
      actor,
      step!.roleId,
      record.employeeId!,
    );
    step!.status = ApproverStatus.DECLINED;
    step!.actedBy = person as never;
    step!.actedAt = new Date();
    step!.note = message;
    record.status = RequestStatus.DECLINED;
    record.declineReason = reason;
    record.dueAt = null;
    this.log(record, RequestActivityKind.DECLINED, person, {
      target: step!.roleName,
      reason,
      message,
    });
    await this.persist(record);
    await this.emailDecision(record, actor);
    return this.detail(record, actor, 'admin');
  }

  async withdraw(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    mode: Mode,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      mode,
    );
    if (!this.canWithdraw(record, actor, mode)) {
      this.fail('You cannot withdraw this request.', HttpStatus.FORBIDDEN);
    }

    const person = await this.person(user, mode);
    record.status = RequestStatus.WITHDRAWN;
    record.dueAt = null;
    // Nothing waits on anyone any more: the current step goes back to pending.
    if (record.employeeStep?.status === EmployeeStepStatus.CURRENT) {
      record.employeeStep.status = EmployeeStepStatus.PENDING;
    } else {
      const current = this.approvers(record).find(
        (step) => step.status === ApproverStatus.CURRENT,
      );
      if (current) current.status = ApproverStatus.PENDING;
    }
    this.log(record, RequestActivityKind.WITHDRAWN, person);
    await this.persist(record);

    return this.detail(record, actor, mode);
  }

  /** A reminder: tells whoever the request waits on. Changes nothing on it. */
  async nudge(organizationId: string, user: ICurrentUser, requestId: string) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'admin',
    );
    if (
      !this.isRaiser(record, actor) ||
      ![
        RequestStatus.AWAITING_EMPLOYEE,
        RequestStatus.IN_REVIEW,
        RequestStatus.AWAITING_SIGNATURES,
      ].includes(record.status)
    ) {
      this.fail('You cannot nudge this request.', HttpStatus.FORBIDDEN);
    }

    const target = await this.remind(record, user.userId);
    record.lastNudgedAt = new Date();
    this.log(record, RequestActivityKind.NUDGED, await this.adminPerson(user), {
      target,
    });
    await this.persist(record);
    return this.detail(record, actor, 'admin');
  }

  async resend(
    organizationId: string,
    user: ICurrentUser,
    dto: ResendRequestDto,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      dto.requestId,
      actor,
      'admin',
    );
    if (
      !this.isRaiser(record, actor) ||
      record.status !== RequestStatus.QUERIED
    ) {
      this.fail('You cannot resend this request.', HttpStatus.FORBIDDEN);
    }
    if (dto.requestType && dto.requestType !== record.requestType) {
      this.fail('The request type cannot change.');
    }

    const config = await this.configOrFail(organizationId, record.requestType);
    record.values = this.checkValues(config, dto.values ?? [], true) as never;
    record.attachments = this.checkAttachments(
      config,
      dto.attachments ?? [],
    ) as never;

    record.employeeStep = {
      status: EmployeeStepStatus.CURRENT,
      actedAt: null,
      message: null,
    } as never;
    for (const step of record.route?.approvers ?? []) {
      if (step.autoReason === 'restricted') continue;
      step.status = ApproverStatus.PENDING;
      step.autoReason = null;
      step.actedBy = null;
      step.actedAt = null;
      step.note = null;
    }
    for (const signature of record.signatures ?? []) {
      if (signature.status === SignatureStatus.SIGNED) {
        signature.status = SignatureStatus.PENDING;
        signature.signedBy = null;
        signature.signedAt = null;
        signature.image = null;
      }
    }
    record.status = RequestStatus.AWAITING_EMPLOYEE;
    record.dueAt = await this.dueDate(organizationId, new Date());
    this.log(record, RequestActivityKind.RESENT, await this.adminPerson(user));
    await this.persist(record);
    return this.detail(record, actor, 'admin');
  }

  // ------------------------------------------------------------------ ESS

  async selfList(
    organizationId: string,
    user: ICurrentUser,
    query: ListSelfServiceQueryDto,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const rows = await this.selfRecords(
      organizationId,
      actor,
      query.scope ?? 'raised',
      query,
    );
    return this.page(rows, query, actor, 'ess');
  }

  async selfSummary(organizationId: string, user: ICurrentUser) {
    const actor = await this.approval.actor(organizationId, user);
    const [raised, sentToMe] = await Promise.all([
      this.selfRecords(organizationId, actor, 'raised', {}),
      this.selfRecords(organizationId, actor, 'sent_to_me', {}),
    ]);
    return {
      raised: { total: raised.length },
      sentToMe: { total: sentToMe.length },
      needsResponse: sentToMe.filter(
        (record) =>
          (record.status === RequestStatus.AWAITING_EMPLOYEE &&
            record.employeeStep?.status === EmployeeStepStatus.CURRENT) ||
          !!this.signableBy(record, actor, 'ess'),
      ).length,
    };
  }

  async selfRetrieve(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'ess',
    );
    await this.logView(record, user);
    return this.detail(record, actor, 'ess');
  }

  async selfSend(
    organizationId: string,
    user: ICurrentUser,
    dto: SelfServiceSendDto,
  ) {
    await this.defaults.ensure(organizationId);
    const config = await this.configOrFail(organizationId, dto.requestType);
    if (config.direction !== RequestTypeDirection.FROM_EMPLOYEE) {
      this.fail('This request type is sent by HR, not raised by employees.');
    }
    const employeeId = this.ownEmployeeId(user);
    const employee = await this.employeeOrFail(organizationId, employeeId);
    const actor = await this.approval.actor(organizationId, user);
    this.approval.assertCanRaise(config, actor, employeeId);

    const values = this.checkValues(config, dto.values ?? [], true);
    const attachments = this.checkAttachments(config, dto.attachments ?? []);
    const person = this.employeePerson(employee);

    const record = this.records.build({
      organizationId,
      raisedBy: person,
      raisedByEmployee: true,
    } as never);
    await this.launch(record, {
      config,
      employee,
      values,
      attachments,
      person,
      raiserActor: actor,
      mode: 'ess',
    });
    return this.detail(record, actor, 'ess');
  }

  async selfAccept(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    issuedFile?: IssuedFile | null,
  ) {
    const { record, actor } = await this.ownEmployeeStep(
      organizationId,
      user,
      requestId,
    );
    const person = await this.person(user, 'ess');
    record.employeeStep!.status = EmployeeStepStatus.ACCEPTED;
    record.employeeStep!.actedAt = new Date();
    this.log(record, RequestActivityKind.ACCEPTED, person);
    await this.moveOn(record, {
      now: new Date(),
      raiserActor: null,
      issuedFile,
    });
    await this.persist(record);
    await this.fileIssuedLetter(record);
    await this.emailNextApprovers(record);
    return this.detail(record, actor, 'ess');
  }

  async selfQuery(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
    message: string,
  ) {
    const { record, actor } = await this.ownEmployeeStep(
      organizationId,
      user,
      requestId,
    );
    const person = await this.person(user, 'ess');
    record.employeeStep!.status = EmployeeStepStatus.QUERIED;
    record.employeeStep!.actedAt = new Date();
    record.employeeStep!.message = message;
    record.status = RequestStatus.QUERIED;
    record.dueAt = null;
    this.log(record, RequestActivityKind.QUERIED, person, { message });
    await this.persist(record);
    return this.detail(record, actor, 'ess');
  }

  // ------------------------------------------------------------- settings

  async listViewLogs(
    organizationId: string,
    query: { requestId?: string; batch?: number; limit?: number },
  ) {
    const record = query.requestId
      ? await this.recordOrFail(organizationId, query.requestId)
      : null;
    const logs = await this.viewLogRepository.findByRequest(
      record ? String(record._id) : '',
    );
    const page = query.batch ?? 1;
    const limit = query.limit ?? PAGE;
    const start = (page - 1) * limit;
    return {
      data: logs.slice(start, start + limit).map((log) => ({
        id: String(log._id),
        requestId: log.requestId,
        viewerUserId: log.viewerUserId,
        viewerEmail: log.viewerEmail,
        reason: log.reason,
        createdAt: log.createdAt ? new Date(log.createdAt).toISOString() : null,
      })),
      count: logs.length,
    };
  }

  async exportRequests(
    organizationId: string,
    query: {
      requestType?: string;
      dateFrom?: string;
      dateTo?: string;
      format?: string;
    },
  ) {
    const where: Where = {
      organizationId,
      status: { $ne: RequestStatus.DRAFT },
      // An MSS admin only exports their own people's requests.
      ...(await MssContext.employeeFilter()),
    } as Where;
    if (query.requestType) where.requestType = query.requestType;
    const range: Record<string, Date> = {};
    if (query.dateFrom) range.$gte = new Date(query.dateFrom);
    if (query.dateTo) range.$lte = new Date(query.dateTo);
    if (Object.keys(range).length > 0) {
      (where as Record<string, unknown>).createdAt = range;
    }

    const rows = await this.records.findAll(where);
    return {
      format: query.format ?? 'json',
      data: rows.map((record) => ({
        requestNumber: record.requestNumber,
        requestType: record.requestType,
        requestTypeLabel: record.requestTypeLabel,
        employeeId: record.employeeId,
        employeeName: record.employee?.employeeName ?? null,
        status: record.status,
        direction: record.direction,
        sentAt: this.iso(record.sentAt),
        raisedAt: this.iso(record.raisedAt),
        dueAt: this.iso(record.dueAt),
        issuedAt: this.iso(record.issuedAt),
      })),
      count: rows.length,
    };
  }

  /** Reminds whoever an overdue request waits on. */
  async runReminders(organizationId: string, dto: RunReminderDto) {
    const settings = await this.settingsRepository.ensure(organizationId);
    const now = new Date();
    const where: Where = {
      organizationId,
      status: {
        $in: [
          RequestStatus.AWAITING_EMPLOYEE,
          RequestStatus.IN_REVIEW,
          RequestStatus.AWAITING_SIGNATURES,
        ],
      },
      dueAt: { $lte: now },
      ...(await MssContext.employeeFilter()),
    } as Where;
    if (dto.requestId) {
      (where as Record<string, unknown>)._id = dto.requestId;
    }
    const overdue = await this.records.findAll(where);

    if (!dto.dryRun) {
      for (const record of overdue) {
        await this.remind(record, null);
        record.lastReminderAt = now;
        record.reminderCount = (record.reminderCount ?? 0) + 1;
        await this.persist(record);
      }
    }
    return { processed: overdue.length, dryRun: dto.dryRun === true };
  }

  // ------------------------------------------------------------ internals

  private fail(message: string, status = HttpStatus.BAD_REQUEST): never {
    return AppResponse.error({ message, status }) as never;
  }

  private label(record: RequestRecordDocument): string {
    return record.requestTypeLabel ?? record.requestType;
  }

  private iso(value?: Date | null): string | null {
    return value ? new Date(value).toISOString() : null;
  }

  private employeeName(employee: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  }): string {
    return (
      `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
      employee.email ||
      ''
    );
  }

  private employeeSnapshot(employee: any) {
    return {
      employeeId: String(employee._id),
      employeeName: this.employeeName(employee),
      email: employee.email ?? null,
      employeeUniqueId: employee.employeeId ?? null,
      department: employee.departmentCode ?? null,
      jobTitle: employee.jobTitleCode ?? null,
      employmentType: employee.employeeType ?? null,
    };
  }

  private async adminPerson(user: ICurrentUser): Promise<Person> {
    const admin = await this.userRepository.findUser(
      { _id: user.userId },
      'firstName lastName email',
    );
    const name = admin
      ? `${admin.firstName ?? ''} ${admin.lastName ?? ''}`.trim()
      : '';
    return { userId: user.userId, name: name || user.email || null };
  }

  private employeePerson(employee: any): Person {
    return { userId: String(employee._id), name: this.employeeName(employee) };
  }

  private async person(user: ICurrentUser, mode: Mode): Promise<Person> {
    if (mode === 'admin') return this.adminPerson(user);
    const employee = await this.employeeRepository.findById(
      this.ownEmployeeId(user),
    );
    return employee
      ? this.employeePerson(employee)
      : { userId: user.userId, name: user.email ?? null };
  }

  private ownEmployeeId(user: ICurrentUser): string {
    const id = user.employeeId ?? null;
    if (!id) {
      this.fail('This needs an employee account.', HttpStatus.FORBIDDEN);
    }
    return id!;
  }

  private async configOrFail(
    organizationId: string,
    type: string,
  ): Promise<RequestTypeConfig> {
    const config = await this.typeRepository.findByType(organizationId, type);
    if (!config) this.fail('Request type not found', HttpStatus.NOT_FOUND);
    return config!;
  }

  private fieldsOf(config: RequestTypeConfig): StoredFormField[] {
    const stored = config.fields as StoredFormField[] | undefined;
    if (!stored) return defaultFieldsFor(config.type);
    // Plain copies: stored fields are Mongoose subdocuments, which do not spread.
    return stored.map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required,
      options: field.options ? [...field.options] : undefined,
    })) as StoredFormField[];
  }

  private async employeeOrFail(organizationId: string, employeeId: string) {
    const employee = Types.ObjectId.isValid(employeeId)
      ? await this.employeeRepository.findById(employeeId)
      : null;
    if (!employee || employee.organizationId !== organizationId) {
      this.fail('Employee not found', HttpStatus.NOT_FOUND);
    }
    return employee!;
  }

  private async recordOrFail(
    organizationId: string,
    requestId: string,
  ): Promise<RequestRecordDocument> {
    const record = Types.ObjectId.isValid(requestId)
      ? await this.records.findById(requestId)
      : null;
    if (!record || record.organizationId !== organizationId) {
      this.fail('Request not found', HttpStatus.NOT_FOUND);
    }
    return this.withSignatures(record!);
  }

  private async ownDraftOrFail(
    organizationId: string,
    user: ICurrentUser,
    draftId: string,
  ): Promise<RequestRecordDocument> {
    const draft = await this.recordOrFail(organizationId, draftId);
    if (
      draft.status !== RequestStatus.DRAFT ||
      draft.raisedByEmployee ||
      draft.raisedBy?.userId !== user.userId
    ) {
      this.fail('Draft not found', HttpStatus.NOT_FOUND);
    }
    return draft;
  }

  /** The record, or 404 when this person may not see it. */
  private async loadVisible(
    organizationId: string,
    requestId: string,
    actor: RequestActor,
    mode: Mode,
  ): Promise<RequestRecordDocument> {
    const record = await this.recordOrFail(organizationId, requestId);
    if (!(await this.canView(record, actor, mode))) {
      // Outside an HOD's department is a refusal, not a missing request.
      if (mode === 'admin' && (await MssContext.scope())?.department) {
        await MssContext.assertEmployee(record.employeeId);
      }
      this.fail('Request not found', HttpStatus.NOT_FOUND);
    }
    return record;
  }

  private async ownEmployeeStep(
    organizationId: string,
    user: ICurrentUser,
    requestId: string,
  ) {
    const actor = await this.approval.actor(organizationId, user);
    const record = await this.loadVisible(
      organizationId,
      requestId,
      actor,
      'ess',
    );
    if (
      record.employeeId !== actor.employeeId ||
      record.status !== RequestStatus.AWAITING_EMPLOYEE ||
      record.employeeStep?.status !== EmployeeStepStatus.CURRENT
    ) {
      this.fail('This request is not waiting for you.', HttpStatus.FORBIDDEN);
    }
    return { record, actor };
  }

  private async draftParts(
    organizationId: string,
    user: ICurrentUser,
    dto: {
      requestType: string;
      employeeId?: string;
      values?: RequestValueDto[];
      attachments?: RequestAttachmentInputDto[];
    },
  ) {
    await this.defaults.ensure(organizationId);
    const config = await this.configOrFail(organizationId, dto.requestType);
    const actor = await this.approval.actor(organizationId, user);
    if (!actor.roles.some((role) => config.raiserRoleIds.includes(role.id))) {
      this.fail(
        'Your role cannot raise this request type',
        HttpStatus.FORBIDDEN,
      );
    }
    const employee = dto.employeeId
      ? await this.employeeOrFail(organizationId, dto.employeeId)
      : null;
    return {
      config,
      employee,
      values: this.checkValues(config, dto.values ?? [], false),
      attachments: this.checkAttachments(config, dto.attachments ?? [], false),
    };
  }

  /** Values as the type's fields describe them. A draft need not be complete. */
  private checkValues(
    config: RequestTypeConfig,
    values: RequestValueDto[],
    complete: boolean,
  ) {
    const fields = this.fieldsOf(config);
    const seen = new Set<string>();
    for (const item of values) {
      if (seen.has(item.key))
        this.fail(`"${item.key}" is sent more than once.`);
      seen.add(item.key);
    }
    if (!complete) {
      // A draft only needs each key to exist on the type.
      const known = new Set(fields.map((field) => field.key));
      const unknown = values.filter((item) => !known.has(item.key));
      if (unknown.length > 0) {
        this.fail(
          unknown
            .map((item) => `"${item.key}" is not a field of this request.`)
            .join(' '),
        );
      }
      return fields.flatMap((field) => {
        const item = values.find((entry) => entry.key === field.key);
        const empty =
          !item ||
          item.value === undefined ||
          item.value === null ||
          item.value === '';
        return empty
          ? []
          : [
              {
                key: field.key,
                label: field.label,
                type: field.type,
                value: item!.value,
              },
            ];
      });
    }
    const cleaned = validateDetails(
      fields,
      Object.fromEntries(values.map((item) => [item.key, item.value])),
    );
    return fields
      .filter((field) => cleaned[field.key] !== undefined)
      .map((field) => ({
        key: field.key,
        label: field.label,
        type: field.type,
        value: cleaned[field.key],
      }));
  }

  private checkAttachments(
    config: RequestTypeConfig,
    attachments: RequestAttachmentInputDto[],
    complete = true,
  ) {
    for (const file of attachments) {
      const pdf =
        file.format?.toLowerCase() === 'pdf' ||
        (!file.format && /\.pdf(\?|$)/i.test(file.fileName));
      if (!pdf) this.fail(`"${file.fileName}" must be a PDF.`);
    }
    if (complete && config.attachmentsRequired && attachments.length === 0) {
      this.fail('Attach at least one PDF.');
    }
    return attachments.map((file) => ({
      fileName: file.fileName,
      url: file.url,
      publicId: file.publicId ?? null,
      format: file.format ?? 'pdf',
      size: file.size ?? null,
    }));
  }

  /** Takes the snapshots, numbers the request and starts the flow. */
  private async launch(
    record: RequestRecordDocument,
    input: {
      config: RequestTypeConfig;
      employee: any;
      values: unknown[];
      attachments: unknown[];
      person: Person;
      raiserActor: RequestActor;
      mode: Mode;
    },
  ) {
    const { config, employee, person, mode } = input;
    const organizationId = record.organizationId;
    const now = new Date();
    const settings = await this.settingsRepository.ensure(organizationId);
    const roles = await this.approval.roles(organizationId);
    const route = config.routeId
      ? await this.routeRepository.findById(organizationId, config.routeId)
      : null;
    const template = config.documentTemplateId
      ? settings.templates.find((item) => item.id === config.documentTemplateId)
      : null;

    const visible = config.restricted
      ? await this.approval.visibleTo(organizationId)
      : null;
    const approversHidden = !!visible && !visible.includes('approvers');
    const employeeHidden =
      !!visible &&
      !visible.includes('employee') &&
      config.direction === RequestTypeDirection.TO_EMPLOYEE;

    record.requestNumber = await this.counterRepository.next(organizationId);
    record.requestType = config.type;
    record.requestTypeLabel = config.label;
    record.restricted = config.restricted;
    record.direction = config.direction;
    record.employeeId = String(employee._id);
    record.employee = this.employeeSnapshot(employee) as never;
    record.values = input.values as never;
    record.attachments = input.attachments as never;
    record.document = template
      ? ({
          templateId: template.id,
          name: template.name,
          body: template.body ?? '',
          signatoryRoleIds: [...(template.signatoryRoleIds ?? [])],
          letterhead: settings.templatesConfig?.letterhead ?? null,
        } as never)
      : null;
    record.route = route
      ? ({
          id: String(route._id),
          name: route.name,
          approvers: route.approverRoleIds.map((roleId) => {
            const role = roles.find((item) => item.id === roleId);
            const hidden =
              approversHidden &&
              role?.parentSystemRole !== SystemRole.HR_ADMIN &&
              role?.parentSystemRole !== SystemRole.COMPANY_OWNER;
            return {
              roleId,
              roleName: role?.name ?? roleId,
              status: hidden ? ApproverStatus.AUTO : ApproverStatus.PENDING,
              autoReason: hidden ? 'restricted' : null,
              actedBy: null,
              actedAt: null,
              note: null,
            };
          }),
        } as never)
      : null;
    record.employeeStep =
      config.direction === RequestTypeDirection.TO_EMPLOYEE
        ? ({
            status: employeeHidden
              ? EmployeeStepStatus.AUTO
              : EmployeeStepStatus.CURRENT,
            actedAt: null,
            message: null,
          } as never)
        : null;
    record.signatures = (await this.buildSignatures(
      organizationId,
      template?.signatoryRoleIds ?? [],
      employeeHidden,
    )) as never;
    if (mode === 'admin') record.sentAt = now;
    else record.raisedAt = now;

    this.log(
      record,
      mode === 'admin' ? RequestActivityKind.SENT : RequestActivityKind.RAISED,
      person,
    );
    for (const step of this.approvers(record)) {
      if (step.autoReason === 'restricted') {
        this.log(record, RequestActivityKind.AUTO_MARKED, null, {
          target: step.roleName,
          reason: 'restricted',
        });
      }
    }
    if (employeeHidden) {
      this.log(record, RequestActivityKind.AUTO_MARKED, null, {
        target: 'Employee',
        reason: 'restricted',
      });
    }

    await this.moveOn(record, {
      now,
      raiserActor: input.raiserActor,
      launching: true,
    });
    await this.persist(record);
    await this.emailNextApprovers(record);
  }

  /**
   * Brings the request to the step that needs someone: the first approver left
   * who is not marked automatically, or completion.
   */
  private async moveOn(
    record: RequestRecordDocument,
    ctx: {
      now: Date;
      raiserActor: RequestActor | null;
      issuedFile?: IssuedFile | null;
      launching?: boolean;
    },
  ): Promise<void> {
    const organizationId = record.organizationId;
    const step = record.employeeStep;
    if (step?.status === EmployeeStepStatus.CURRENT) {
      record.status = RequestStatus.AWAITING_EMPLOYEE;
      record.dueAt = await this.dueDate(organizationId, ctx.now);
      return;
    }

    const roles = await this.approval.roles(organizationId);
    const subject = await this.approval.subject(record.employeeId!);
    for (const approver of record.route?.approvers ?? []) {
      if (
        approver.status === ApproverStatus.APPROVED ||
        approver.status === ApproverStatus.AUTO
      ) {
        continue;
      }
      const role = roles.find((item) => item.id === approver.roleId);

      let reason: RequestAutoReason | null = null;
      if (
        ctx.raiserActor &&
        this.approval.canActAs(
          ctx.raiserActor,
          approver.roleId,
          record.employeeId!,
        )
      ) {
        reason = 'approved_by_raiser';
      } else if (
        !role ||
        (await this.approval.eligibleHolders(organizationId, role, subject))
          .length === 0
      ) {
        reason = 'no_eligible_approver';
      }

      if (reason) {
        approver.status = ApproverStatus.AUTO;
        approver.autoReason = reason;
        this.log(record, RequestActivityKind.AUTO_MARKED, null, {
          target: approver.roleName,
          reason,
        });
        continue;
      }

      approver.status = ApproverStatus.CURRENT;
      record.status = RequestStatus.IN_REVIEW;
      record.dueAt = await this.dueDate(organizationId, ctx.now);
      return;
    }

    // A document that still needs a signature is never issued.
    if (this.pendingSignatures(record).length > 0) {
      record.status = RequestStatus.AWAITING_SIGNATURES;
      record.dueAt = await this.dueDate(organizationId, ctx.now);
      return;
    }
    await this.complete(record, ctx.now, ctx.issuedFile, ctx.launching);
  }

  private async complete(
    record: RequestRecordDocument,
    now: Date,
    issuedFile?: IssuedFile | null,
    launching = false,
  ): Promise<void> {
    if (record.document && launching) {
      // The send form cannot make the PDF, so this setup cannot be sent.
      this.fail(
        'This request type would be issued as soon as it is sent. Give it an approver, a signatory or an employee step first.',
      );
    }
    if (record.document && !issuedFile?.url) {
      this.fail('issuedFile is required to issue this document');
    }
    record.status = RequestStatus.COMPLETED;
    record.dueAt = null;
    if (record.document) {
      const settings = await this.settingsRepository.ensure(
        record.organizationId,
      );
      record.issuedFile = {
        name: `${record.document.name}.pdf`,
        url: issuedFile!.url,
        publicId: issuedFile!.publicId ?? null,
        // The toggle as it is now; later changes do not touch this letter.
        savedToEmployeeFile: settings.templatesConfig?.storeIssuedDocs ?? true,
      } as never;
      record.issuedAt = now;
      this.log(record, RequestActivityKind.ISSUED, null, {
        target: record.document.name,
      });
    }
  }

  /** Who issued it: the raiser when HR sent it, the last approver otherwise. */
  private issuedBy(record: RequestRecordDocument): string | null {
    if (record.direction === RequestTypeDirection.TO_EMPLOYEE) {
      return record.raisedBy?.name ?? null;
    }
    const approved = this.approvers(record)
      .filter((step) => step.status === ApproverStatus.APPROVED && step.actedBy)
      .sort(
        (a, b) =>
          new Date(a.actedAt ?? 0).getTime() -
          new Date(b.actedAt ?? 0).getTime(),
      );
    return approved.at(-1)?.actedBy?.name ?? record.raisedBy?.name ?? null;
  }

  /** Puts the issued letter in the employee's documents, when the toggle was on. */
  private async fileIssuedLetter(record: RequestRecordDocument): Promise<void> {
    const file = record.issuedFile;
    if (
      record.status !== RequestStatus.COMPLETED ||
      !file?.savedToEmployeeFile ||
      !record.employeeId
    ) {
      return;
    }
    const employee = await this.employeeRepository.findById(record.employeeId);
    if (!employee) return;
    const organization = await this.organizationRepository.findOrg(
      { _id: record.organizationId },
      'name',
    );
    const entry = {
      name: record.document?.name ?? file.name,
      uploadedBy: this.issuedBy(record) ?? organization?.name ?? 'Organization',
      // The category the onboarding settings already use for employer letters.
      type: 'employerIssuedDocuments',
      uploadDate: record.issuedAt ?? new Date(),
      url: file.url,
    };
    const documents = [...(employee.documents ?? [])]
      .map((item: any) => (item.toObject ? item.toObject() : item))
      .filter((item: any) => item.url !== entry.url);
    await this.employeeRepository.updateById(String(employee._id), {
      documents: [...documents, entry],
    });
  }

  private pendingSignatures(record: RequestRecordDocument): RecordSignature[] {
    return (record.signatures ?? []).filter(
      (item) => item.status === SignatureStatus.PENDING,
    );
  }

  /** The signature this person may give now: an admin by role, the employee for their own. */
  private signableBy(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
  ): RecordSignature | null {
    if (record.status !== RequestStatus.AWAITING_SIGNATURES) return null;
    const pending = this.pendingSignatures(record);
    if (mode === 'ess') {
      return !!actor.employeeId && record.employeeId === actor.employeeId
        ? (pending.find((item) => item.isEmployee) ?? null)
        : null;
    }
    return (
      pending.find(
        (item) =>
          !item.isEmployee &&
          !!record.employeeId &&
          this.mayActOn(actor, item.roleId, record.employeeId),
      ) ?? null
    );
  }

  /** Waiting on this admin: an approval to give or a signature to add. */
  private waitingOn(
    actor: RequestActor,
    record: RequestRecordDocument,
  ): boolean {
    return (
      this.canAct(actor, record) || !!this.signableBy(record, actor, 'admin')
    );
  }

  private async applySignature(
    record: RequestRecordDocument,
    signature: RecordSignature,
    person: Person,
    dto: SignRequestDto,
    user: ICurrentUser,
  ): Promise<void> {
    const now = new Date();
    signature.status = SignatureStatus.SIGNED;
    signature.signedBy = person as never;
    signature.signedAt = now;
    signature.image = {
      url: dto.signature.url,
      publicId: dto.signature.publicId ?? null,
    };
    this.log(record, RequestActivityKind.SIGNED, person, {
      target: signature.roleName,
    });
    if (this.pendingSignatures(record).length === 0) {
      await this.complete(record, now, dto.issuedFile);
    }
    record.markModified('signatures');
    await this.persist(record);
    await this.fileIssuedLetter(record);
  }

  private async buildSignatures(
    organizationId: string,
    roleIds: string[],
    employeeAuto: boolean,
  ): Promise<RecordSignature[]> {
    if (roleIds.length === 0) return [];
    const roles = await this.approval.roles(organizationId);
    return roleIds.map((roleId) => {
      const role = roles.find((item) => item.id === roleId);
      const isEmployee = role?.parentSystemRole === SystemRole.EMPLOYEE;
      return {
        roleId,
        roleName: role?.name ?? roleId,
        isEmployee,
        status:
          isEmployee && employeeAuto
            ? SignatureStatus.AUTO
            : SignatureStatus.PENDING,
        signedBy: null,
        signedAt: null,
        image: null,
      } as RecordSignature;
    });
  }

  /** Requests made before signatures existed get theirs from the template. */
  private async withSignatures(
    record: RequestRecordDocument,
  ): Promise<RequestRecordDocument> {
    const ids = record.document?.signatoryRoleIds ?? [];
    if (
      (record.signatures ?? []).length === 0 &&
      ids.length > 0 &&
      [
        RequestStatus.AWAITING_EMPLOYEE,
        RequestStatus.IN_REVIEW,
        RequestStatus.AWAITING_SIGNATURES,
        RequestStatus.QUERIED,
      ].includes(record.status)
    ) {
      record.signatures = (await this.buildSignatures(
        record.organizationId,
        ids,
        record.employeeStep?.status === EmployeeStepStatus.AUTO,
      )) as never;
    }
    return record;
  }

  /** Code to display-name lookups for the organization. */
  private async names(organizationId: string) {
    const [titles, departments] = await Promise.all([
      this.jobTitleRepository.findByOrganization(organizationId, 'code name'),
      this.departmentRepository.findByOrganization(organizationId),
    ]);
    return {
      title: (code?: string | null) =>
        (code && titles.find((item) => item.code === code)?.name) ||
        code ||
        null,
      department: (code?: string | null) =>
        (code && departments.find((item) => item.code === code)?.name) ||
        code ||
        null,
    };
  }

  private employmentLabel(value?: string | null): string | null {
    if (!value) return null;
    const labels: Record<string, string> = {
      employee: 'Employee',
      contractor: 'Contractor',
      full_time: 'Full-time',
      part_time: 'Part-time',
      intern: 'Intern',
    };
    return labels[value] ?? value;
  }

  /** The letter's merge values: always all ten keys, empty without a template. */
  private tokensOf(
    record: RequestRecordDocument,
    names: Awaited<ReturnType<RequestsService['names']>>,
  ) {
    const empty = {
      employee_name: null,
      first_name: null,
      last_name: null,
      employee_id: null,
      email: null,
      job_title: null,
      department: null,
      employment_type: null,
      request_id: null,
      today: null,
    } as Record<string, string | null>;
    const employee = record.employee;
    if (!record.document || !employee) return empty;
    const [first, ...rest] = (employee.employeeName ?? '').split(' ');
    const sent = record.sentAt ?? record.raisedAt;
    return {
      employee_name: employee.employeeName ?? null,
      first_name: first || null,
      last_name: rest.join(' ') || null,
      employee_id: employee.employeeUniqueId ?? null,
      email: employee.email ?? null,
      job_title: names.title(employee.jobTitle),
      department: names.department(employee.department),
      employment_type: this.employmentLabel(employee.employmentType),
      request_id: record.requestNumber ?? null,
      today: sent ? new Date(sent).toISOString().slice(0, 10) : null,
    };
  }

  /** The employee step is only ever skipped because the type is restricted. */
  private employeeAutoReason(
    record: RequestRecordDocument,
  ): 'restricted' | null {
    return record.employeeStep?.status === EmployeeStepStatus.AUTO
      ? 'restricted'
      : null;
  }

  private issuedLetter(record: RequestRecordDocument) {
    if (!record.issuedAt || !record.document) return null;
    return {
      name: record.issuedFile?.name ?? `${record.document.name}.pdf`,
      url: record.issuedFile?.url ?? null,
    };
  }

  private signatureView(item: RecordSignature) {
    return {
      roleId: item.roleId,
      roleName: item.roleName,
      isEmployee: item.isEmployee,
      status: item.status,
      signedBy: this.personView(item.signedBy),
      signedAt: this.iso(item.signedAt),
      image: item.image
        ? { url: item.image.url, publicId: item.image.publicId ?? null }
        : null,
    };
  }

  private async dueDate(organizationId: string, from: Date): Promise<Date> {
    const settings = await this.settingsRepository.ensure(organizationId);
    let days = settings.reminderPolicy?.slaWorkingDays ?? 3;
    const due = new Date(from);
    while (days > 0) {
      due.setDate(due.getDate() + 1);
      if (due.getDay() !== 0 && due.getDay() !== 6) days -= 1;
    }
    return due;
  }

  private log(
    record: RequestRecordDocument,
    type: RequestActivityKind,
    actor: Person | null,
    extra: {
      target?: string | null;
      reason?: string | null;
      message?: string | null;
    } = {},
  ): void {
    record.activity.push({
      type,
      actor: actor as never,
      target: extra.target ?? null,
      reason: extra.reason ?? null,
      message: extra.message ?? null,
      at: new Date(),
    } as never);
  }

  private async persist(record: RequestRecordDocument): Promise<void> {
    for (const path of ['route', 'employeeStep', 'document', 'values']) {
      record.markModified(path);
    }
    await this.records.save(record);
  }

  private approvers(record: RequestRecordDocument): RecordApprover[] {
    return record.route?.approvers ?? [];
  }

  private currentApprover(
    record: RequestRecordDocument,
  ): RecordApprover | null {
    return (
      record.route?.approvers.find(
        (step) => step.status === ApproverStatus.CURRENT,
      ) ?? null
    );
  }

  private isRaiser(
    record: RequestRecordDocument,
    actor: RequestActor,
  ): boolean {
    return record.raisedBy?.userId === actor.userId;
  }

  /** Holds the current step's role and may see this employee. */
  private canAct(actor: RequestActor, record: RequestRecordDocument): boolean {
    const step = this.currentApprover(record);
    return (
      record.status === RequestStatus.IN_REVIEW &&
      !!step &&
      !!record.employeeId &&
      this.mayActOn(actor, step.roleId, record.employeeId)
    );
  }

  /**
   * Who acted and in what capacity, kept as it was at the time. Someone who
   * holds the step's role, or is the employee's line manager on a Line Manager
   * step, acts as that role; an Owner or HR Admin without it
   * acts on behalf of the role, under their own role's name.
   */
  private actingAs(
    person: Person,
    actor: RequestActor,
    roleId: string,
    employeeId: string,
  ): Person {
    const grant = this.approval.grantFor(actor, roleId, employeeId);
    if (grant && !grant.standIn) {
      return { ...person, roleName: grant.roleName, onBehalf: false };
    }
    const own =
      actor.roles.find(
        (role) => role.parentSystemRole === SystemRole.COMPANY_OWNER,
      ) ??
      actor.roles.find((role) => role.parentSystemRole === SystemRole.HR_ADMIN);
    return { ...person, roleName: own?.name ?? null, onBehalf: true };
  }

  private personView(person: Person | null | undefined) {
    return person
      ? {
          userId: person.userId,
          name: person.name ?? null,
          roleName: person.roleName ?? null,
          onBehalf: person.onBehalf ?? false,
        }
      : null;
  }

  /** The Owner and HR Admin act on any step; others need the role and scope. */
  private mayActOn(
    actor: RequestActor,
    roleId: string,
    employeeId: string,
  ): boolean {
    return actor.isHrAdmin || this.approval.canActAs(actor, roleId, employeeId);
  }

  /**
   * The person is an approver on the route: their step is current, or they
   * already approved or declined it. Steps the route has not reached are out.
   */
  private isApproverOn(
    record: RequestRecordDocument,
    actor: RequestActor,
  ): boolean {
    if (record.status === RequestStatus.DRAFT || !record.employeeId) {
      return false;
    }
    return (
      this.approvers(record).some(
        (step) =>
          [
            ApproverStatus.CURRENT,
            ApproverStatus.APPROVED,
            ApproverStatus.DECLINED,
          ].includes(step.status) &&
          this.mayActOn(actor, step.roleId, record.employeeId!),
      ) ||
      !!this.signableBy(record, actor, 'admin') ||
      (record.signatures ?? []).some(
        (item) => item.signedBy?.userId === actor.userId,
      )
    );
  }

  private canWithdraw(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
  ): boolean {
    if (!this.isRaiser(record, actor)) return false;
    if (mode === 'ess') {
      return (
        record.raisedByEmployee && record.status === RequestStatus.IN_REVIEW
      );
    }
    return (
      !record.raisedByEmployee &&
      OPEN_STATUSES.includes(record.status) &&
      record.status !== RequestStatus.AWAITING_SIGNATURES
    );
  }

  private async canView(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
  ): Promise<boolean> {
    const visible = record.restricted
      ? await this.approval.visibleTo(record.organizationId)
      : null;

    if (mode === 'ess') {
      if (record.status === RequestStatus.DRAFT || !actor.employeeId)
        return false;
      if (record.raisedBy?.userId === actor.employeeId) return true;
      if (record.employeeId !== actor.employeeId) return false;
      return !visible || visible.includes('employee');
    }

    if (record.status === RequestStatus.DRAFT)
      return this.isRaiser(record, actor);
    if (actor.isHrAdmin || this.isRaiser(record, actor)) return true;
    if (visible && !visible.includes('approvers')) return false;
    const roleIds = [
      ...(record.route?.approvers ?? []).map((step) => step.roleId),
      ...(record.signatures ?? [])
        .filter((item) => !item.isEmployee)
        .map((item) => item.roleId),
    ];
    return roleIds.some(
      (roleId) =>
        !!record.employeeId &&
        this.approval.canActAs(actor, roleId, record.employeeId),
    );
  }

  private availableActions(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
  ): string[] {
    const actions = ['view'];
    const status = record.status;

    if (mode === 'admin') {
      const raiser = this.isRaiser(record, actor) && !record.raisedByEmployee;
      if (raiser && status === RequestStatus.DRAFT) {
        actions.push('edit', 'send', 'delete');
      }
      if (raiser && status === RequestStatus.QUERIED) {
        actions.push('resend', 'withdraw');
      }
      if (
        raiser &&
        (status === RequestStatus.AWAITING_EMPLOYEE ||
          status === RequestStatus.IN_REVIEW)
      ) {
        actions.push('nudge', 'withdraw');
      }
      if (raiser && status === RequestStatus.AWAITING_SIGNATURES) {
        actions.push('nudge');
      }
      if (this.canAct(actor, record)) actions.push('approve', 'decline');
      if (this.signableBy(record, actor, 'admin')) actions.push('sign');
    } else {
      if (
        record.employeeId === actor.employeeId &&
        status === RequestStatus.AWAITING_EMPLOYEE &&
        record.employeeStep?.status === EmployeeStepStatus.CURRENT
      ) {
        actions.push('accept', 'query');
      }
      if (this.signableBy(record, actor, 'ess')) actions.push('sign');
      if (this.canWithdraw(record, actor, 'ess')) actions.push('withdraw');
    }

    if (
      status === RequestStatus.AWAITING_SIGNATURES ||
      (status === RequestStatus.COMPLETED && record.issuedAt)
    ) {
      actions.push('view_document');
    }
    return [...new Set(actions)];
  }

  // ---------------------------------------------------------------- lists

  private async scopeRecords(
    organizationId: string,
    user: ICurrentUser,
    actor: RequestActor,
    scope: 'your' | 'employee' | 'approvals',
    query: { status?: RequestStatus; requestType?: string; search?: string },
  ): Promise<RequestRecordDocument[]> {
    const where: Record<string, unknown> = { organizationId };
    if (scope === 'approvals') {
      where.status = { $ne: RequestStatus.DRAFT };
      if (!actor.isHrAdmin) {
        const mine = { $in: this.approval.stepRoleIds(actor) };
        where.$or = [
          { 'route.approvers.roleId': mine },
          { 'signatures.roleId': mine },
          { 'document.signatoryRoleIds': mine },
        ];
      }
    } else if (scope === 'your') {
      where['raisedBy.userId'] = user.userId;
      where.raisedByEmployee = false;
    } else {
      where.raisedByEmployee = true;
      where.status = { $ne: RequestStatus.DRAFT };
      if (!actor.isHrAdmin) {
        where['route.approvers.roleId'] = {
          $in: this.approval.stepRoleIds(actor),
        };
      }
    }
    if (query.status) where.status = query.status;
    if (query.requestType) where.requestType = query.requestType;

    const rows = await this.records.findAll(where as Where);
    const visible: RequestRecordDocument[] = [];
    for (const record of rows) {
      await this.withSignatures(record);
      if (!(await this.canView(record, actor, 'admin'))) continue;
      if (scope === 'approvals' && !this.isApproverOn(record, actor)) continue;
      visible.push(record);
    }
    return visible;
  }

  private async selfRecords(
    organizationId: string,
    actor: RequestActor,
    scope: 'raised' | 'sent_to_me',
    query: { status?: RequestStatus; requestType?: string },
  ): Promise<RequestRecordDocument[]> {
    const me = actor.employeeId;
    if (!me) return [];
    const where: Record<string, unknown> = {
      organizationId,
      status: { $ne: RequestStatus.DRAFT },
    };
    if (scope === 'raised') {
      where['raisedBy.userId'] = me;
      where.raisedByEmployee = true;
    } else {
      where.employeeId = me;
      where.raisedByEmployee = false;
    }
    if (query.status) where.status = query.status;
    if (query.requestType) where.requestType = query.requestType;

    const rows = await this.records.findAll(where as Where);
    const visible: RequestRecordDocument[] = [];
    for (const record of rows) {
      await this.withSignatures(record);
      if (await this.canView(record, actor, 'ess')) visible.push(record);
    }
    return visible;
  }

  /** The current avatar of each requester, read live because the record keeps only a snapshot. */
  private async avatarsFor(
    employeeIds: Array<string | null | undefined>,
  ): Promise<Map<string, string | null>> {
    const ids = [
      ...new Set(
        employeeIds.filter(
          (id): id is string => !!id && Types.ObjectId.isValid(id),
        ),
      ),
    ];
    if (ids.length === 0) return new Map();
    const found = await this.employeeRepository.findMany(
      { _id: { $in: ids } } as never,
      'avatarUrl',
    );
    return new Map(
      found.map((item) => [String(item._id), item.avatarUrl ?? null]),
    );
  }

  private async page(
    rows: RequestRecordDocument[],
    query: { search?: string; batch?: number; limit?: number },
    actor: RequestActor,
    mode: Mode,
  ) {
    const term = query.search?.trim().toLowerCase();
    const matched = term
      ? rows.filter((record) =>
          [
            record.requestNumber,
            record.requestTypeLabel,
            record.employee?.employeeName,
            record.employee?.email,
          ].some((value) => value?.toLowerCase().includes(term)),
        )
      : rows;
    const limit = query.limit ?? PAGE;
    const start = ((query.batch ?? 1) - 1) * limit;
    const slice = matched.slice(start, start + limit);
    const avatars = await this.avatarsFor(
      slice.map((record) => record.employee?.employeeId),
    );
    return {
      data: slice.map((record) => this.row(record, actor, mode, avatars)),
      count: matched.length,
    };
  }

  // ---------------------------------------------------------------- views

  private row(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
    avatars: Map<string, string | null>,
  ) {
    return {
      id: String(record._id),
      requestNumber: record.requestNumber ?? null,
      requestType: record.requestType,
      requestTypeLabel: record.requestTypeLabel ?? null,
      status: record.status,
      employee: record.employee
        ? {
            employeeId: record.employee.employeeId,
            employeeName: record.employee.employeeName,
            email: record.employee.email,
            avatarUrl: avatars.get(record.employee.employeeId) ?? null,
          }
        : null,
      route: record.route
        ? {
            approvers: record.route.approvers.map((step) => ({
              roleId: step.roleId,
              roleName: step.roleName,
              status: step.status,
            })),
          }
        : null,
      employeeStep: record.employeeStep
        ? {
            status: record.employeeStep.status,
            autoReason: this.employeeAutoReason(record),
          }
        : null,
      availableActions: this.availableActions(record, actor, mode),
      sentAt: this.iso(record.sentAt),
      raisedAt: this.iso(record.raisedAt),
      signatures: (record.signatures ?? []).map((item) =>
        this.signatureView(item),
      ),
      issuedLetter: this.issuedLetter(record),
    };
  }

  private attachmentView(file: {
    fileName: string;
    url: string;
    publicId?: string | null;
    format?: string | null;
    size?: number | null;
  }) {
    return {
      fileName: file.fileName,
      url: file.url,
      publicId: file.publicId ?? null,
      format: file.format ?? null,
      size: file.size ?? null,
    };
  }

  private async detail(
    record: RequestRecordDocument,
    actor: RequestActor,
    mode: Mode,
  ) {
    const names = await this.names(record.organizationId);
    const avatars = await this.avatarsFor([record.employee?.employeeId]);
    return {
      id: String(record._id),
      requestNumber: record.requestNumber ?? null,
      requestType: record.requestType,
      requestTypeLabel: record.requestTypeLabel ?? null,
      restricted: record.restricted,
      direction: record.direction,
      status: record.status,
      employee: record.employee
        ? {
            employeeId: record.employee.employeeId,
            employeeName: record.employee.employeeName,
            email: record.employee.email,
            employeeUniqueId: record.employee.employeeUniqueId,
            avatarUrl: avatars.get(record.employee.employeeId) ?? null,
            department: names.department(record.employee.department),
            jobTitle: names.title(record.employee.jobTitle),
            employmentType: this.employmentLabel(
              record.employee.employmentType,
            ),
          }
        : null,
      tokens: this.tokensOf(record, names),
      raisedBy: {
        userId: record.raisedBy?.userId ?? null,
        name: record.raisedBy?.name ?? null,
      },
      values: record.values.map((item) => ({
        key: item.key,
        label: item.label,
        type: item.type,
        value: item.value,
      })),
      attachments: record.attachments.map((file) => this.attachmentView(file)),
      route: record.route
        ? {
            id: record.route.id,
            name: record.route.name,
            approvers: record.route.approvers.map((step) => ({
              roleId: step.roleId,
              roleName: step.roleName,
              status: step.status,
              autoReason: step.autoReason ?? null,
              actedBy: this.personView(step.actedBy),
              actedAt: this.iso(step.actedAt),
              note: step.note ?? null,
            })),
          }
        : null,
      employeeStep: record.employeeStep
        ? {
            status: record.employeeStep.status,
            autoReason: this.employeeAutoReason(record),
            actedAt: this.iso(record.employeeStep.actedAt),
            message: record.employeeStep.message ?? null,
          }
        : null,
      document: record.document
        ? {
            templateId: record.document.templateId,
            name: record.document.name,
            body: record.document.body,
            signatoryRoleIds: [...record.document.signatoryRoleIds],
            letterhead: record.document.letterhead ?? null,
          }
        : null,
      signatures: (record.signatures ?? []).map((item) =>
        this.signatureView(item),
      ),
      issuedAt: this.iso(record.issuedAt),
      issuedLetter: this.issuedLetter(record),
      declineReason: record.declineReason ?? null,
      dueAt: OPEN_STATUSES.includes(record.status)
        ? this.iso(record.dueAt)
        : null,
      activity: record.activity.map((entry) => ({
        type: entry.type,
        actor: this.personView(entry.actor),
        target: entry.target ?? null,
        reason: entry.reason ?? null,
        message: entry.message ?? null,
        at: this.iso(entry.at),
      })),
      availableActions: this.availableActions(record, actor, mode),
      sentAt: this.iso(record.sentAt),
      raisedAt: this.iso(record.raisedAt),
      createdAt: this.iso(record.createdAt),
    };
  }

  private async logView(record: RequestRecordDocument, user: ICurrentUser) {
    if (!record.restricted) return;
    const settings = await this.settingsRepository.ensure(
      record.organizationId,
    );
    const logViews =
      settings.visibilityPolicy?.logViews ?? DEFAULT_VISIBILITY_POLICY.logViews;
    if (!logViews) return;
    await this.viewLogRepository.create({
      organizationId: record.organizationId,
      requestId: String(record._id),
      viewerUserId: user.userId,
      viewerEmail: user.email ?? null,
      reason: null,
    });
  }

  // -------------------------------------------------------- notifications

  private employeeEmails(record: RequestRecordDocument): string[] {
    return record.employee?.email ? [record.employee.email] : [];
  }

  /** The admin users who can act on a role's step for this employee. */
  private async holders(
    record: RequestRecordDocument,
    roleId: string,
  ): Promise<string[]> {
    const role = (await this.approval.roles(record.organizationId)).find(
      (item) => item.id === roleId,
    );
    return role
      ? this.approval.eligibleHolders(
          record.organizationId,
          role,
          await this.approval.subject(record.employeeId!),
        )
      : [];
  }

  private async tell(
    record: RequestRecordDocument,
    byUserId: string | null,
    notice: Notice,
  ): Promise<void> {
    const excluded = byUserId ? [byUserId] : [];
    await this.notificationService.dispatch({
      organizationId: record.organizationId,
      type: notice.type,
      subjectEmployeeId: record.employeeId,
      category: NotificationCategory.REQUEST,
      message: notice.message,
      createdByUserId: byUserId ?? 'system',
      createdByEmail: 'system',
      actor: {
        id: record.employeeId,
        name: record.employee?.employeeName ?? null,
      },
      entity: { type: NotificationEntityType.REQUEST, id: String(record._id) },
      action: {
        type: notice.action ?? NotificationActionType.VIEW,
        resolution: notice.resolution ?? NotificationResolution.NONE,
      },
      metadata: {
        requestId: String(record._id),
        requestNumber: record.requestNumber,
        requestType: record.requestType,
        status: record.status,
      },
      recipientUserIds: (notice.userIds ?? []).filter(
        (id) => !excluded.includes(id),
      ),
      recipientEmails: notice.emails ?? [],
      excludeUserIds: excluded,
      includeAdmins: false,
    });
  }

  private reminderEmail(
    record: RequestRecordDocument,
    to: { firstName?: string | null; isEmployee: boolean },
    company: string | null,
  ) {
    const options = { firstName: to.firstName, company, canTurnOff: true };
    const label = this.label(record);
    if (to.isEmployee)
      return buildMessage(
        {
          group: 'RQ',
          subject: `Waiting for you: ${label}`,
          heading: 'Your request is waiting for you',
          blocks: [
            {
              facts: [
                ['What', label],
                ...(record.requestNumber
                  ? [['Request', record.requestNumber] as const]
                  : []),
              ],
            },
          ],
          button: 'Open request',
        },
        options,
      );
    return buildEmail(
      'RQ-02',
      {
        employee: record.employee?.employeeName ?? 'An employee',
        request: record.requestNumber
          ? `${label} (${record.requestNumber})`
          : label,
        days_left: null,
        since: null,
        due_date: record.dueAt,
        escalates_to: null,
      },
      options,
    );
  }

  /**
   * Reminds whoever the request waits on: an in-app notification, and an email
   * when the organization sends them. Returns the label of the step.
   */
  private async remind(
    record: RequestRecordDocument,
    byUserId: string | null,
  ): Promise<string> {
    const current = this.currentApprover(record);
    const waitingOnEmployee = record.status === RequestStatus.AWAITING_EMPLOYEE;
    const signing = record.status === RequestStatus.AWAITING_SIGNATURES;
    const pending = signing ? this.pendingSignatures(record) : [];
    const target = signing
      ? pending.map((item) => item.roleName).join(', ')
      : waitingOnEmployee
        ? 'Employee'
        : (current?.roleName ?? 'Approver');

    let userIds: string[] = [];
    if (signing) {
      const ids = new Set<string>();
      for (const item of pending.filter((entry) => !entry.isEmployee)) {
        for (const id of await this.holders(record, item.roleId)) ids.add(id);
      }
      userIds = [...ids];
    } else if (!waitingOnEmployee && current) {
      userIds = await this.holders(record, current.roleId);
    }
    const emails =
      waitingOnEmployee || pending.some((item) => item.isEmployee)
        ? this.employeeEmails(record)
        : [];

    await this.tell(record, byUserId, {
      type: NotificationType.REQUEST_NUDGED,
      message: `Reminder: the ${this.label(record)} request is waiting on ${target}`,
      userIds,
      emails,
      action: NotificationActionType.VIEW,
      resolution: NotificationResolution.PENDING,
    });

    await this.emailPeople(
      record,
      { userIds: userIds.filter((item) => item !== byUserId), emails },
      (person, company) => this.reminderEmail(record, person, company),
    );
    return target;
  }

  /** Tells whoever holds the current step that it is their turn to answer. */
  private async emailNextApprovers(
    record: RequestRecordDocument,
  ): Promise<void> {
    const current = this.currentApprover(record);
    if (record.status !== RequestStatus.IN_REVIEW || !current) return;
    await this.safely(record, async () => {
      // A later step nobody can act on is skipped, so it is not named here.
      let next: string | null = null;
      for (const step of this.approvers(record)) {
        if (step.status !== ApproverStatus.PENDING) continue;
        if ((await this.holders(record, step.roleId)).length > 0) {
          next = step.roleName;
          break;
        }
      }
      await this.emailPeople(
        record,
        { userIds: await this.holders(record, current.roleId) },
        (person, company) =>
          buildEmail(
            'RQ-01',
            {
              employee: record.raisedBy?.name ?? 'Your team',
              request: this.requestName(record),
              request_id: record.requestNumber,
              due_date: record.dueAt,
              next_approver: next,
            },
            { firstName: person.firstName, company, canTurnOff: true },
          ),
      );
    });
  }

  /** Tells the person who asked that the last approver said yes, or one said no. */
  private async emailDecision(
    record: RequestRecordDocument,
    decidedBy: RequestActor,
  ): Promise<void> {
    const raiserId = record.raisedBy?.userId;
    const own = record.raisedByEmployee
      ? decidedBy.employeeId === raiserId
      : decidedBy.userId === raiserId;
    if (!raiserId || own) return;
    await this.safely(record, async () => {
      const settings = await this.settingsRepository.ensure(
        record.organizationId,
      );
      if (settings.reminderPolicy?.notifyRequester === 'never') return;

      await this.emailPeople(
        record,
        record.raisedByEmployee
          ? { emails: this.employeeEmails(record) }
          : { userIds: [raiserId] },
        (person, company) => {
          const options = {
            firstName: person.firstName,
            company,
            canTurnOff: true,
          };
          const name = this.requestName(record);
          if (record.status === RequestStatus.DECLINED) {
            const step = this.approvers(record).find(
              (item) => item.status === ApproverStatus.DECLINED,
            );
            return buildEmail(
              'RQ-07',
              {
                request: `your request: ${lowerFirst(name)}`,
                request_short: name,
                approver: step?.actedBy?.name ?? step?.roleName ?? null,
                reason: step?.note ?? null,
                retry_text: null,
              },
              options,
            );
          }
          const names = this.approvers(record)
            .filter((item) => item.status === ApproverStatus.APPROVED)
            .map((item) => item.actedBy?.name ?? item.roleName);
          const signing = record.status === RequestStatus.AWAITING_SIGNATURES;
          return buildEmail(
            'RQ-06',
            {
              request: name,
              approver:
                new Intl.ListFormat('en-GB').format([...new Set(names)]) ||
                null,
              what_next: signing
                ? 'It is waiting to be signed.'
                : record.issuedFile
                  ? 'Your document is ready.'
                  : null,
              what_next_short: signing
                ? 'It is waiting to be signed'
                : record.issuedFile
                  ? 'Your document is ready'
                  : null,
            },
            options,
          );
        },
      );
    });
  }

  /** "Employment letter", or "Employment letter for Ada Obi" when HR sent it. */
  private requestName(record: RequestRecordDocument): string {
    const about = record.raisedByEmployee
      ? null
      : record.employee?.employeeName;
    return about ? `${this.label(record)} for ${about}` : this.label(record);
  }

  /** The request is already saved, so a failed email must not fail the call. */
  private async safely(
    record: RequestRecordDocument,
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.error(
        `Could not send the emails for request ${String(record._id)}`,
        error as Error,
      );
    }
  }

  /** Emails those of these people who want it, when the organization sends emails. */
  private async emailPeople(
    record: RequestRecordDocument,
    to: { userIds?: string[]; emails?: string[] },
    build: (
      person: { firstName?: string | null; isEmployee: boolean },
      company: string | null,
    ) => BuiltEmail,
  ): Promise<void> {
    if (await this.notificationService.emailsEnabled(record.organizationId)) {
      const wanted = await this.notificationService.emailAllowed(
        NotificationType.REQUEST_NUDGED,
        {
          adminUserIds: to.userIds ?? [],
          employeeEmails: to.emails ?? [],
        },
      );
      const company = await this.notificationService.companyName(
        record.organizationId,
      );
      const recipients: {
        email: string;
        firstName?: string | null;
        isEmployee: boolean;
      }[] = [];
      for (const id of wanted.adminUserIds) {
        const admin = await this.userRepository.findUser(
          { _id: id },
          'firstName email',
        );
        if (admin?.email) {
          recipients.push({
            email: admin.email,
            firstName: admin.firstName,
            isEmployee: false,
          });
        }
      }
      for (const email of wanted.employeeEmails) {
        recipients.push({
          email,
          firstName: record.employee?.employeeName?.split(' ')[0],
          isEmployee: true,
        });
      }
      for (const recipient of recipients) {
        try {
          await this.emailService.emailDispatcher({
            to: recipient.email,
            from: 'Foundation HR <no-reply@foundationhr.com>',
            ...build(recipient, company),
          });
        } catch (error) {
          this.logger.error(
            `Could not send an email for request ${String(record._id)}`,
            error as Error,
          );
        }
      }
    }
  }
}
