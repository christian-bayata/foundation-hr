import {
  forwardRef,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isValidObjectId, Mongoose, QueryFilter } from 'mongoose';
import { AppResponse } from '../../../common/response/app-response';
import { EmailService } from '../../../email/email.service';
import { MailDispatcherDto } from '../../../email/dto/send-mail.dto';
import { buildEmail, dateAndTime } from '../../../email/email';
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
} from './dto/create-employee.dto';
import {
  OnboardingBasicInformationDto,
  OnboardingDocumentDto,
  OnboardingDocumentsDto,
} from './dto/onboarding-basic-info.dto';
import { OnboardingContactsDto } from './dto/onboarding-contacts.dto';
import { OnboardingFinanceInformationDto } from './dto/onboarding-finance.dto';
import {
  ContactType,
  ContractOption,
  EmployeeStatus,
  EmployeeType,
  OnboardingStep,
  Sex,
} from './enum/employee.enum';
import { EmployeeRepository } from './repository/employee.repository';
import { EmployeeChangeService } from './employee-change.service';
import {
  EmployeeContact,
  EmployeeDocument,
  EmployeeUploadedDocument,
  FinanceInformation,
  PersonalDetails,
} from './entity/employee.schema';
import {
  ListEmployeeFilters,
  ListEmployeeQuery,
  EmployeeDirectoryEntry,
  LineManagerSummary,
  PaginatedResult,
} from './interface/employee.interface';
import { EmployeeUtility } from './repository/employee.utility';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import { MssContext } from '../../../common/mss/mss-context';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { EmployeeOnboardingStep } from './entity/employee.schema';
import { EmployeeAcceptInviteDto } from './dto/invite-employees.dto';
import { EmployeeSetPasswordDto } from './dto/set-password.dto';
import {
  contractDetailsSchema,
  contractFileSchema,
} from './dto/contract-details.schema';
import { OnboardingContractDto } from './dto/onboarding-contract.dto';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import { RoleDocument } from '../../generic/setting/access-control/entity/role.schema';
import { hash } from 'bcryptjs';
import moment from 'moment';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { NotificationService } from '../../generic/notification/notification.service';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationResolution,
  NotificationType,
} from '../../generic/notification/enum/notification.enum';
import { DEFAULT_ONBOARDING_SETTINGS } from '../../generic/setting/domain/settings.domain.organisation.service';
import { OnboardingDocument } from '../organization/entity/organization.schema';
import { grantsAccess } from '../../generic/setting/access-control/enum/admin-status.enum';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { AuditLogService } from '../../generic/audit-log/audit-log.service';
import { clientIp } from '../../generic/audit-log/audit-log.middleware';
import { PermissionModule } from '../../generic/auth/enum/module.enum';
import { createEmployeeSchema } from './dto/create-employee.schema';
import type { IRequest } from '../../../common';

interface MongooseDuplicateError {
  code?: number;
}

const INVITE_LINK_TTL_MS = 60 * 60 * 1000;

/** Left out of the employee list: private, or not shown there. */
const LIST_HIDDEN_FIELDS = [
  'financeInformation',
  'onboarding',
  'contacts',
  'documents',
  'employeeOnboardingSteps',
  'resetToken',
  'refreshTokens',
  'academicInfo',
  'salary',
  'salaryCurrency',
];

/** The fields the employee directory can be sorted on. */
const DIRECTORY_SORT_FIELDS = [
  'name',
  'firstName',
  'lastName',
  'email',
  'employeeId',
  'departmentCode',
  'jobTitleCode',
  'location',
  'status',
  'createdAt',
];

const AUTH_PROFILE_EMPLOYEE_FIELDS = [
  '_id',
  'employeeId',
  'firstName',
  'middleName',
  'lastName',
  'email',
  'avatarUrl',
  'status',
  'employeeType',
  'jobType',
  'workMode',
  'contractDuration',
  'salary',
  'salaryCurrency',
  'departmentCode',
  'jobTitleCode',
  'supervisorId',
];

@Injectable()
export class EmployeeService {
  private readonly logger = new Logger(EmployeeService.name);

  constructor(
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(EmployeeUtility)
    private readonly employeeUtility: EmployeeUtility,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(UserRoleRepository)
    private readonly userRoleRepository: UserRoleRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly organizationDepartmentRepository: OrganizationDepartmentRepository,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(LeaveRequestRepository)
    private readonly leaveRequestRepository: LeaveRequestRepository,
    @Inject(EmployeeChangeService)
    private readonly employeeChangeService: EmployeeChangeService,
    @Inject(forwardRef(() => SettingsDomainOrganisationService))
    private readonly settingsDomainOrganisationService: SettingsDomainOrganisationService,
    @Inject(AuditLogService)
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * An active employee with approved leave covering today is "on_leave". It is
   * worked out from the leave requests rather than stored, so it flips back by
   * itself when the leave ends or is cancelled, and never touches suspended,
   * terminated or draft records.
   */
  private async onLeaveIdsFor(organizationId?: string): Promise<string[]> {
    return organizationId
      ? this.leaveRequestRepository.findOnLeaveEmployeeIds(organizationId)
      : [];
  }

  private effectiveStatus(
    status: EmployeeStatus,
    employeeId: string,
    onLeaveIds: Set<string>,
  ): EmployeeStatus {
    if (
      status !== EmployeeStatus.ACTIVE &&
      status !== EmployeeStatus.ON_LEAVE
    ) {
      return status;
    }

    return onLeaveIds.has(employeeId)
      ? EmployeeStatus.ON_LEAVE
      : EmployeeStatus.ACTIVE;
  }

  /**
   * @Responsibility: Count employees by status for the status card. MSS admins
   * only count their direct reports. Draft invites are not employees yet.
   */
  async getStatusSummary(organizationId: string) {
    const [employees, onLeaveIds] = await Promise.all([
      this.employeeRepository
        .findByOrganization(organizationId, 'status')
        .then((list) => MssContext.filterEmployees(list)),
      this.onLeaveIdsFor(organizationId),
    ]);
    const onLeave = new Set(onLeaveIds);
    const counts = {
      [EmployeeStatus.PENDING]: 0,
      [EmployeeStatus.ACTIVE]: 0,
      [EmployeeStatus.ON_LEAVE]: 0,
      [EmployeeStatus.SUSPENDED]: 0,
      [EmployeeStatus.TERMINATED]: 0,
    };

    for (const employee of employees) {
      if (employee.status === EmployeeStatus.DRAFT) continue;
      const status = this.effectiveStatus(
        employee.status,
        String(employee._id),
        onLeave,
      );
      counts[status as keyof typeof counts] += 1;
    }

    return {
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      ...counts,
    };
  }

  /**
   * @Responsibility: Create a new employee draft with any combination of basic
   * info and contract details, or complete the details of an employee invited
   * via an inviteId link. All fields are optional.
   *
   * @param createEmployeeDto - Basic info: employeeType, firstName, lastName,
   * middleName(optional), employeeId(optional), email, employmentDate(optional),
   * inviteId(optional); contract details: contractDuration(optional), jobType(optional),
   * workMode(optional), probationPeriod(optional), departmentCode(optional),
   * jobTitleCode(optional), supervisor(optional), salary(optional), salaryCurrency(optional)
   * @returns The created/updated employee draft
   *
   * @throws {409} Email already exists
   */
  async createEmployee(createEmployeeDto: CreateEmployeeDto): Promise<unknown> {
    const { inviteId, email } = createEmployeeDto;

    try {
      const payload = this.buildEmployeePayload(createEmployeeDto);

      await this.assertSupervisor(
        payload.supervisorId,
        createEmployeeDto.req?.user?.organizationId,
      );
      await this.assertLineManager(
        payload.lineManagerId,
        createEmployeeDto.req?.user?.organizationId,
        inviteId,
      );

      if (inviteId) {
        const invited =
          (await this.employeeRepository.findById(inviteId)) ??
          AppResponse.error({
            message: `Employee not found`,
            status: HttpStatus.NOT_FOUND,
          });

        if (invited.status === EmployeeStatus.ACTIVE) {
          AppResponse.error({
            message: `Employee already completed onboarding`,
            status: HttpStatus.BAD_REQUEST,
          });
        }

        if (email?.toLowerCase() !== invited.email) {
          AppResponse.error({
            message: `Email does not match the invited account`,
            status: HttpStatus.BAD_REQUEST,
          });
        }

        this.applyContractDetails(
          payload,
          createEmployeeDto,
          payload.employeeType ?? invited.employeeType,
          invited.contractDetails,
        );

        const updated = await this.employeeRepository.updateById(
          inviteId,
          payload,
        );

        this.logger.log(`Employee draft updated: ${inviteId}`);

        return updated;
      }

      const existingEmail = await this.employeeRepository.findOne({ email });
      if (existingEmail) {
        AppResponse.error({
          message: `An employee with this email already exists`,
          status: HttpStatus.CONFLICT,
        });
      }

      this.applyContractDetails(
        payload,
        createEmployeeDto,
        payload.employeeType,
        null,
      );

      const employee = await this.employeeRepository.create({
        ...payload,
        email: email!.toLowerCase(),
        employeeUniqueId: this.employeeUtility.generateUniqueId(),
        // Invited employees show in the company list right away; they turn
        // active once they accept the invite and set a password.
        status: EmployeeStatus.PENDING,
        ...(createEmployeeDto.req?.user?.organizationId
          ? { organizationId: createEmployeeDto.req.user.organizationId }
          : {}),
      });

      this.logger.log(`Employee draft created: ${email}`);

      return employee;
    } catch (error: any) {
      const duplicate = error as MongooseDuplicateError;
      if (duplicate?.code === 11000) {
        AppResponse.error({
          message: `An employee with this email or employee ID already exists`,
          status: HttpStatus.CONFLICT,
        });
      }
      error.location = `EmployeeServices.${this.createEmployee.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Fetch a single employee by Mongo ID (summary screen)
   *
   * @param inviteId - Mongo ID of the employee (invite/onboarding reference)
   * @returns The employee document
   *
   * @throws {404} Employee not found
   */
  async getEmployee(inviteId: string): Promise<unknown> {
    try {
      const employee =
        (await this.employeeRepository.findById(inviteId)) ??
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const onLeave = new Set(
        await this.onLeaveIdsFor(employee.organizationId ?? undefined),
      );

      // Session and reset secrets never leave the server.
      const {
        refreshTokens: _refreshTokens,
        resetToken: _resetToken,
        ...profile
      } = (employee.toObject ? employee.toObject() : { ...employee }) as Record<
        string,
        any
      >;
      this.stripContractDetails(profile);

      return {
        ...profile,
        status: this.effectiveStatus(
          employee.status,
          String(employee._id),
          onLeave,
        ),
        supervisor: await this.resolveSupervisor(employee),
        lineManager: await this.resolveLineManager(employee),
        lastPromotionDate: await this.employeeChangeService.lastPromotionDate(
          String(employee._id),
        ),
      };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.getEmployee.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Build the trimmed employee block returned by GET /auth/me.
   * Keeps only what the app shell needs, adds department/job title names, the
   * supervisor and profile completion flags, and drops sensitive data such as
   * financeInformation.
   *
   * @param employee - The signed-in employee
   * @returns {Promise<Record<string, any>>}
   */
  async buildAuthProfile(
    employee: EmployeeDocument,
  ): Promise<Record<string, any>> {
    const plain: Record<string, any> =
      typeof (employee as any).toObject === 'function'
        ? (employee as any).toObject()
        : { ...employee };

    const orgId = plain.organizationId;
    const [departments, jobTitles, supervisor] = await Promise.all([
      orgId
        ? this.organizationDepartmentRepository.findByOrganization(orgId)
        : [],
      orgId
        ? this.jobTitleRepository.findByOrganization(orgId, 'code name')
        : [],
      this.resolveSupervisor(employee),
    ]);

    const profile: Record<string, any> = {};
    for (const field of AUTH_PROFILE_EMPLOYEE_FIELDS) {
      profile[field] = plain[field] ?? null;
    }

    return {
      ...profile,
      documents: plain.documents ?? [],
      departmentName:
        departments.find((d) => d.code === plain.departmentCode)?.name ?? null,
      jobTitleName:
        jobTitles.find((j) => j.code === plain.jobTitleCode)?.name ?? null,
      supervisor,
      profileCompletion: {
        personalDetails: Boolean(
          plain.onboarding?.completedSteps?.includes(
            OnboardingStep.BASIC_INFORMATION,
          ) || plain.personalDetails?.phone,
        ),
        documents: (plain.documents ?? []).length > 0,
        emergencyContacts: (plain.contacts ?? []).some(
          (contact: { type?: string }) =>
            contact.type === ContactType.EMERGENCY_CONTACT,
        ),
        bankingInfo: Boolean(plain.financeInformation?.bankDetails),
      },
    };
  }

  /**
   * @Responsibility: Resolve the supervisor, a company admin, into
   * { id, name, avatar }. The avatar comes from the admin's employee record
   * when they have one. Null when unassigned or the user no longer exists.
   *
   * @param employee - The employee whose supervisor to resolve
   * @returns {Promise<{ id: string; name: string; avatar: string | null; avatarUrl: string | null } | null>}
   */
  private async resolveSupervisor(
    employee: EmployeeDocument,
  ): Promise<{
    id: string;
    name: string;
    avatar: string | null;
    avatarUrl: string | null;
  } | null> {
    if (!employee.supervisorId) return null;

    const admin = await this.userRepository.findUser(
      { _id: employee.supervisorId },
      'firstName lastName email avatarUrl',
    );
    if (!admin) return null;

    const record = await this.employeeRepository.findOne({
      email: admin.email,
      organizationId: employee.organizationId,
    });

    return {
      id: String(admin._id),
      name:
        [admin.firstName, admin.lastName].filter(Boolean).join(' ') ||
        admin.email,
      avatar: admin.avatarUrl ?? record?.avatarUrl ?? null,
      avatarUrl: admin.avatarUrl ?? record?.avatarUrl ?? null,
    };
  }

  /**
   * @Responsibility: Check that a supervisor being assigned is an admin of the
   * organization (holds an active role there), so Line Managers, HODs and other
   * admins can all supervise. A blank value clears the assignment.
   *
   * @throws {404} Supervisor not found
   */
  private async assertSupervisor(
    supervisorId: string | null | undefined,
    organizationId: string | null | undefined,
  ): Promise<void> {
    if (!supervisorId) return;

    const assignments = organizationId
      ? await this.userRoleRepository.findByUserAndOrganization(
          supervisorId,
          organizationId,
        )
      : [];
    const isAdmin = assignments.filter(grantsAccess).length > 0;

    if (!isAdmin) {
      AppResponse.error({
        message: `Line manager not found`,
        status: HttpStatus.NOT_FOUND,
      });
    }
  }

  /**
   * @Responsibility: The name and email of an employee's line manager. Null
   * when none is assigned or the record is missing or in another organization.
   */
  private async resolveLineManager(
    employee: EmployeeDocument,
  ): Promise<LineManagerSummary | null> {
    if (!employee.lineManagerId) return null;

    const manager = await this.employeeRepository.findById(
      employee.lineManagerId,
    );
    // A draft gets its organization only when the invite is accepted; its line
    // manager was already checked against the admin's organization.
    if (
      !manager ||
      (employee.organizationId &&
        manager.organizationId !== employee.organizationId)
    ) {
      return null;
    }

    return {
      firstName: manager.firstName ?? null,
      lastName: manager.lastName ?? null,
      email: manager.email,
    };
  }

  /**
   * @Responsibility: Check that a line manager being assigned is another
   * employee of the same organization. A blank value clears the assignment.
   *
   * @throws {400} The employee was named as their own line manager
   * @throws {404} Line manager not found
   */
  private async assertLineManager(
    lineManagerId: string | null | undefined,
    organizationId: string | null | undefined,
    employeeId?: string,
  ): Promise<void> {
    if (!lineManagerId) return;

    if (lineManagerId === employeeId) {
      AppResponse.error({
        message: `An employee cannot be their own line manager`,
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const manager = await this.employeeRepository.findById(lineManagerId);
    if (!manager || manager.organizationId !== organizationId) {
      AppResponse.error({
        message: `Line manager not found`,
        status: HttpStatus.NOT_FOUND,
      });
    }
  }

  /**
   * @Responsibility: Enrich a single employee document returned by the list
   * endpoint with its supervisor and line manager.
   * Returns null supervisor when none is assigned or not found.
   *
   * @param employee - The employee document to enrich
   * @returns {Promise<Record<string, any>>}
   */
  private async enrichEmployee(
    employee: EmployeeDocument,
  ): Promise<Record<string, any>> {
    const obj = employee.toObject ? employee.toObject() : { ...employee };
    return {
      ...obj,
      supervisor: await this.resolveSupervisor(employee),
      lineManager: await this.resolveLineManager(employee),
    };
  }

  /**
   * @Responsibility: Update an existing employee with any combination of basic
   * info / contract details (all optional) and persist them as a draft. Active
   * employees keep their ACTIVE status while still accepting field updates.
   *
   * @param inviteId - Mongo ID of the employee (invite/onboarding reference)
   * @param dto - Optional fields to update (basic info + contract details)
   * @returns The updated employee
   *
   * @throws {404} Employee not found
   */
  async saveDraft(inviteId: string, dto?: CreateEmployeeDto): Promise<unknown> {
    try {
      const employee =
        (await this.employeeRepository.findById(inviteId)) ??
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const update: Record<string, any> = dto
        ? this.buildEmployeePayload(dto)
        : {};
      if (dto) {
        this.applyContractDetails(
          update,
          dto,
          update.employeeType ?? employee.employeeType,
          employee.contractDetails,
        );
      }

      await this.assertSupervisor(
        update.supervisorId,
        employee.organizationId ?? dto?.req?.user?.organizationId,
      );
      await this.assertLineManager(
        update.lineManagerId,
        employee.organizationId ?? dto?.req?.user?.organizationId,
        inviteId,
      );

      if (
        employee.status !== EmployeeStatus.ACTIVE &&
        employee.status !== EmployeeStatus.PENDING
      ) {
        update.status = EmployeeStatus.DRAFT;
      }

      // Placing an HOD in another department also needs a new role for them.
      if (
        update.departmentCode !== undefined &&
        update.departmentCode !== (employee.departmentCode ?? null)
      ) {
        await this.employeeChangeService.moveHead(
          employee,
          update.departmentCode,
          dto!,
          dto!.req?.user,
        );
      }

      const updated = await this.employeeRepository.updateById(
        inviteId,
        update,
      );

      this.logger.log(`Employee draft saved: ${inviteId}`);

      return updated;
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveDraft.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Update an existing employee with any combination of basic
   * info / contract details (all optional). Admin roles may edit any employee;
   * an EMPLOYEE may only edit their own record (matched via user.employeeId).
   *
   * @param employeeId - Mongo ID of the employee
   * @param dto - Optional fields to update
   * @param user - Requesting user (used for self-service authorization)
   * @returns The updated employee
   *
   * @throws {404} Employee not found
   * @throws {403} Employee attempted to edit another user's record
   */
  async updateEmployeeDetails(
    employeeId: string,
    dto: UpdateEmployeeDto,
    user: ICurrentUser,
  ): Promise<unknown> {
    try {
      const employee =
        (await this.employeeRepository.findOne({
          _id: employeeId,
        })) ??
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });

      // An admin may edit anyone; an employee only themselves.
      if (
        user.employeeId &&
        user.employeeId !== employeeId &&
        !user.adminUserId
      ) {
        AppResponse.error({
          message: `You can only edit your own employee details.`,
          status: HttpStatus.FORBIDDEN,
        });
      }

      // Job title, department and salary change through the role-change and
      // salary-change endpoints, so every change is logged as an activity.
      const locked = [
        'jobTitleCode',
        'departmentCode',
        'salary',
        'salaryCurrency',
      ];
      if (dto && locked.some((key) => (dto as any)[key] !== undefined)) {
        AppResponse.error({
          message:
            'Job title, department and salary cannot be edited here. Use departmentId to change the department, or the role-change and salary-change endpoints.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const update: Record<string, any> = dto
        ? this.buildEmployeeUpdatePayload(dto, employee.toObject())
        : {};
      if (dto) {
        this.applyContractDetails(
          update,
          dto,
          update.employeeType ?? employee.employeeType,
          employee.contractDetails,
        );
      }

      if (
        update.supervisorId !== undefined &&
        update.supervisorId !== (employee.supervisorId ?? null)
      ) {
        if (!user.adminUserId) {
          AppResponse.error({
            message: `Only an administrator can change the line manager.`,
            status: HttpStatus.FORBIDDEN,
          });
        }

        await this.assertSupervisor(
          update.supervisorId,
          employee.organizationId ?? user.organizationId,
        );
      }

      if (
        update.lineManagerId !== undefined &&
        update.lineManagerId !== (employee.lineManagerId ?? null)
      ) {
        // The line manager approves requests, so employees cannot pick theirs.
        if (!user.adminUserId) {
          AppResponse.error({
            message: `Only an administrator can change the line manager.`,
            status: HttpStatus.FORBIDDEN,
          });
        }

        await this.assertLineManager(
          update.lineManagerId,
          employee.organizationId ?? user.organizationId,
          employeeId,
        );
      }

      // Last, so an invalid request never moves anyone.
      if (dto?.departmentId) {
        await this.employeeChangeService.changeDepartment(
          employee,
          dto.departmentId,
          dto,
          user,
        );
      }
      await this.employeeRepository.updateById(employeeId, update);

      return 'Employee details updated';
    } catch (error: any) {
      error.location = `EmployeeServices.${this.updateEmployeeDetails.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Invite employees by email — for each new email a sparse
   * employee account (email + organizationId, status DRAFT) is created the
   * moment the invite email is dispatched. Existing accounts are skipped. The
   * employee completes the remaining details during onboarding.
   *
   * @param invitees - Array of invitee email addresses
   * @param organizationId - Organization that issues the invites
   * @returns Per-email result: invited, skipped, failed
   *
   * @throws {400} Organization ID missing
   */
  async inviteEmployees(
    invitees: string[],
    organizationId?: string,
    user?: ICurrentUser,
  ): Promise<unknown> {
    try {
      if (!organizationId) {
        AppResponse.error({
          message: `Organization not set up. Please complete organization setup first.`,
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const emails = [
        ...new Set(invitees.map((email) => email.trim().toLowerCase())),
      ];

      // An MSS admin may only invite their own direct reports.
      if (await MssContext.scope()) {
        for (const email of emails) {
          const invitee = await this.employeeRepository.findByEmail(email);
          await MssContext.assertEmployee(invitee ? String(invitee._id) : null);
        }
      }

      const result = {
        invited: [] as { email: string; inviteId?: string }[],
        skipped: [] as { email: string }[],
        failed: [] as { email: string }[],
      };

      for (const email of emails) {
        try {
          // const existing = await this.employeeRepository.findByEmail(email);
          // if (existing) {
          //   result.skipped.push({ email });
          //   continue;
          // }

          await this.sendInvite(email, organizationId!);

          result.invited.push({
            email,
            // inviteId: employee._id?.toString() ?? '',
          });
        } catch (error: any) {
          if (error?.code === 11000) {
            result.skipped.push({ email });
            continue;
          }
          this.logger.error(`Failed to invite ${email}: ${error?.message}`);
          result.failed.push({ email });
        }
      }

      this.logger.log(
        `Invited ${result.invited.length}, skipped ${result.skipped.length}, failed ${result.failed.length}`,
      );

      return result;
    } catch (error: any) {
      error.location = `EmployeeServices.${this.inviteEmployees.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Everything an invite does for one email: activate the
   * employee and set the link expiry, complete onboarding step 1 ("Adding and
   * inviting new employee"), and send the invite email. Shared by the invite
   * (resend) endpoint and bulk create so both fire identical side effects.
   *
   * @throws The underlying error when any part fails
   */
  async sendInvite(email: string, organizationId: string): Promise<void> {
    const inviteExpiresAt = new Date(Date.now() + INVITE_LINK_TTL_MS);
    const [_, organizationDetails] = await Promise.all([
      this.employeeRepository.updateEmployee({ email }, { inviteExpiresAt }),
      this.organizationRepository.findOrg(
        { _id: organizationId },
        'slug name timezone',
      ),
    ]);

    // Only a draft turns pending: resending to someone who already joined
    // must not change their status.
    await this.employeeRepository.updateEmployee(
      { email, status: EmployeeStatus.DRAFT },
      { status: EmployeeStatus.PENDING },
    );

    // When an admin invites an employee, step 1 ("Adding and inviting
    // new employee") is marked as completed automatically.
    const invitedEmployee = await this.employeeRepository.findByEmail(email);
    if (
      invitedEmployee?.employeeOnboardingSteps?.length &&
      !invitedEmployee.employeeOnboardingSteps[0]?.isCompleted
    ) {
      const now = new Date();
      const steps = invitedEmployee.employeeOnboardingSteps.map(
        (step, index) => {
          if (index !== 0) {
            return step;
          }
          return {
            ...step,
            isCompleted: true,
            startedAt: step.startedAt ?? now,
            completedAt: now,
            completionRequirements: (step.completionRequirements ?? []).map(
              (req) => ({
                ...req,
                isCompleted: true,
                completedAt: now,
              }),
            ),
          };
        },
      );
      await this.employeeRepository.updateEmployee(
        { email },
        { employeeOnboardingSteps: steps },
      );
    }

    /* Send email to employee */
    await this.dispatchInvite(
      email,
      inviteExpiresAt,
      organizationDetails,
      invitedEmployee?.firstName,
    );
  }

  /**
   * @Responsibility: Initialize onboarding tracking for a new employee.
   * Snapshots the organization's onboarding workflow, including the required
   * system steps plus any custom steps. All completion requirements start as
   * incomplete, and the first step is marked as started.
   *
   * @param employeeId - Mongo _id of the employee
   * @param organizationId - The organization whose workflow is snapshotted
   *
   * @throws {404} Employee not found
   */
  async initializeOnboarding(
    employeeId: string,
    organizationId: string,
  ): Promise<EmployeeOnboardingStep[]> {
    const employee = await this.employeeRepository.findById(employeeId);
    if (!employee) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    const workflow =
      await this.settingsDomainOrganisationService.getEmployeeWorkflow(
        organizationId,
      );
    const startedAt = new Date();

    const onboardingSteps = (workflow.onboarding ?? []).map((step, index) => ({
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

    await this.employeeRepository.updateById(employeeId, {
      employeeOnboardingSteps: onboardingSteps,
    });

    this.logger.log(
      `Initialized onboarding for employee ${employeeId} in org ${organizationId}`,
    );
    return onboardingSteps;
  }

  /**
   * @Responsibility: Create employees or contractors in bulk. Per item, in
   * order: create the employee, initialise onboarding, send the invite. Best
   * effort: no rollback, a failed item never stops the rest, and an employee
   * is kept even when its onboarding or invite fails.
   *
   * @param items - One entry per employee/contractor
   * @param req - The admin's request (organization, actor, audit context)
   * @param scopeItem - Applies MSS supervisor scoping to an item; its failure
   * fails only that item
   * @returns One result per item, in request order
   */
  async createEmployees(
    items: Record<string, any>[],
    req: IRequest,
    scopeItem?: (item: Record<string, any>) => Promise<void>,
  ) {
    const organizationId = req.user?.organizationId;
    if (!organizationId) {
      AppResponse.error({
        message: `Organization not set up. Please complete organization setup first.`,
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const ipAddress = clientIp(
      req.headers?.['x-forwarded-for'],
      req.socket?.remoteAddress,
    );
    const record = (
      action: string,
      label: string,
      module: PermissionModule,
      path: string,
      name: string | null,
    ) =>
      this.auditLogService.record(
        {
          route: { method: 'POST', path, action, label, module },
          params: {},
          query: {},
          body: {},
          user: req.user as any,
        },
        { statusCode: 200, ipAddress, keyword: name },
      );

    const results: {
      index: number;
      success: boolean;
      employeeId: string | null;
      _id: string | null;
      onboardingInitialized: boolean;
      inviteSent: boolean;
      error: string | null;
    }[] = [];

    for (const [index, raw] of items.entries()) {
      const result = {
        index,
        success: false,
        employeeId: (raw?.employeeId as string | undefined) ?? null,
        _id: null as string | null,
        onboardingInitialized: false,
        inviteSent: false,
        error: null as string | null,
      };
      results.push(result);

      const messageOf = (error: any) =>
        error?.code === 11000
          ? 'An employee with this email or employee ID already exists'
          : (error?.message ?? 'Unknown error');

      let name: string | null = null;
      let email = '';
      try {
        const { error, value } = createEmployeeSchema.validate(
          { ...raw, req: undefined },
          { abortEarly: false },
        );
        if (error) {
          AppResponse.error({
            message: error.details.map((d) => d.message).join(' '),
            status: HttpStatus.BAD_REQUEST,
          });
        }
        const item = { ...raw, ...value } as CreateEmployeeDto;
        delete item.inviteId;
        if (
          item.employeeType === EmployeeType.CONTRACTOR &&
          !item.contractDetails
        ) {
          AppResponse.error({
            message: 'Contract details are required for a contractor.',
            status: HttpStatus.BAD_REQUEST,
          });
        }
        await scopeItem?.(item);
        item.req = req;

        const created: any = await this.createEmployee(item);
        result._id = String(created._id);
        result.employeeId = created.employeeId ?? result.employeeId;
        email = String(created.email);
        name =
          [created.firstName, created.lastName].filter(Boolean).join(' ') ||
          null;
      } catch (error: any) {
        result.error = messageOf(error);
        this.logger.error(
          `Bulk create failed for item ${index}: ${result.error}`,
        );
        continue;
      }

      try {
        await this.initializeOnboarding(result._id!, organizationId!);
        result.onboardingInitialized = true;
        await record(
          'onboarding_started',
          'Started onboarding for',
          PermissionModule.ONBOARDING,
          'onboarding/employee/add',
          name,
        );
      } catch (error: any) {
        result.error = `Employee created, but onboarding failed: ${messageOf(error)}`;
        this.logger.error(
          `Onboarding failed for ${result._id}: ${error?.message}`,
        );
        continue;
      }

      try {
        await this.sendInvite(email, organizationId!);
        result.inviteSent = true;
        result.success = true;
        await record(
          'employee_invited',
          'Invited employee',
          PermissionModule.TALENT_MANAGEMENT,
          'employees/invite',
          name,
        );
      } catch (error: any) {
        result.error = `Employee created, but invite failed: ${messageOf(error)}`;
        this.logger.error(`Invite failed for ${result._id}: ${error?.message}`);
      }
    }

    return { results };
  }

  /**
   * @Responsibility: Employee accepts the email invite to join an organization.
   * Marks the employee as having joined the organization, provided the invite
   * is still valid (found employee + org, org matches, link not expired).
   *
   * @param employeeAcceptInviteDto - email and orgSlug from the invite link
   * @returns The updated employee document
   *
   * @throws {404} Employee or organization not found
   * @throws {403} Invite does not match the employee's organization
   * @throws {410} Invite link has expired
   */
  async employeeAcceptInvite(
    employeeAcceptInviteDto: EmployeeAcceptInviteDto,
  ): Promise<unknown> {
    try {
      const { email, orgSlug } = employeeAcceptInviteDto;
      const normalizedEmail = email.trim().toLowerCase();

      const employee =
        (await this.employeeRepository.findByEmail(normalizedEmail)) ??
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const organization =
        (await this.organizationRepository.findBySlug(orgSlug)) ??
        AppResponse.error({
          message: `Organization not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const organizationId = organization._id?.toString();

      if (
        employee.organizationId &&
        employee.organizationId !== organizationId
      ) {
        AppResponse.error({
          message: `This invitation does not match your organization`,
          status: HttpStatus.FORBIDDEN,
        });
      }

      if (employee.hasJoinedOrg) {
        return { hasJoinedOrg: true };
      }

      if (
        !employee.inviteExpiresAt ||
        new Date() > new Date(employee.inviteExpiresAt)
      ) {
        AppResponse.error({
          message: `Invitation link has expired. Please request a new invitation.`,
          status: HttpStatus.GONE,
        });
      }

      await this.employeeRepository.updateById(employee._id.toString(), {
        hasJoinedOrg: true,
        organizationId: employee.organizationId ?? organizationId,
        ...this.completeOnboardingRequirement(
          employee,
          'Employee creates an account',
        ),
      });

      return { hasJoinedOrg: true };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.employeeAcceptInvite.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: First step of the employee journey — set the account password.
   * Stores a hashed password on the employee record; does not create an auth User.
   * Idempotent: re-setting simply replaces the existing password.
   *
   * @param employeeSetPasswordDto - email, password and orgSlug from the invite link
   * @returns The employee email and verification status
   *
   * @throws {404} Employee or organization not found
   * @throws {403} Invite does not match the employee's organization
   * @throws {410} Invite link has expired
   */
  async employeeSetPassword(
    employeeSetPasswordDto: EmployeeSetPasswordDto,
  ): Promise<unknown> {
    try {
      const { email, password, confirmPassword, orgSlug } =
        employeeSetPasswordDto;
      const normalizedEmail = email.trim().toLowerCase();

      const employee =
        (await this.employeeRepository.findByEmail(normalizedEmail)) ??
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const organization =
        (await this.organizationRepository.findBySlug(orgSlug)) ??
        AppResponse.error({
          message: `Organization not found`,
          status: HttpStatus.NOT_FOUND,
        });

      const organizationId = organization._id?.toString();

      if (
        employee.organizationId &&
        employee.organizationId !== organizationId
      ) {
        AppResponse.error({
          message: `This invitation does not match your organization`,
          status: HttpStatus.FORBIDDEN,
        });
      }

      if (
        !employee.inviteExpiresAt ||
        new Date() > new Date(employee.inviteExpiresAt)
      ) {
        AppResponse.error({
          message: `Invitation link has expired. Please request a new invitation.`,
          status: HttpStatus.GONE,
        });
      }

      if (password !== confirmPassword) {
        AppResponse.error({
          message: 'Passwords do not match',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      // Read before the password is stored: only a new account is welcomed.
      const isNewAccount = !(
        await this.employeeRepository.findByEmailWithPassword(normalizedEmail)
      )?.password;

      const hashedPassword = await hash(password, 10);

      await this.employeeRepository.updateEmployee(
        { _id: employee?._id },
        {
          password: hashedPassword,
          hasJoinedOrg: true,
          organizationId: employee.organizationId ?? organizationId,
          ...(employee.status === EmployeeStatus.PENDING
            ? { status: EmployeeStatus.ACTIVE }
            : {}),
          onboarding: {
            ...(employee.onboarding ?? {}),
            startedAt: employee.onboarding?.startedAt ?? moment().toDate(),
          },
        },
      );

      /* Keep one password across every identity the invitee holds */
      await this.syncPasswordToAdminUser(normalizedEmail, hashedPassword);

      this.logger.log(`Password set for invited employee: ${normalizedEmail}`);

      if (isNewAccount) {
        await this.sendWelcomeMessage(employee, organization);
      }

      return { email: normalizedEmail, isEmailVerified: true };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.employeeSetPassword.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Send the organization's welcome message to an employee who
   * has just created their account: in-app, and by email. Sent once per
   * employee, and never allowed to fail the account creation.
   */
  private async sendWelcomeMessage(
    employee: EmployeeDocument,
    organization: {
      _id?: unknown;
      name: string;
      onboarding?: {
        welcomeMessageEnabled?: boolean;
        welcomeMessage?: string | null;
      } | null;
    },
  ): Promise<void> {
    try {
      const message = organization.onboarding?.welcomeMessage?.trim();
      if (!organization.onboarding?.welcomeMessageEnabled || !message) return;

      const employeeId = String(employee._id);
      if (!(await this.employeeRepository.claimWelcomeMessage(employeeId))) {
        return;
      }

      const organizationId = String(organization._id);
      const title = `Welcome to ${organization.name}`;

      await this.notificationService.dispatch({
        organizationId,
        type: NotificationType.ONBOARDING_WELCOME,
        subjectEmployeeId: employeeId,
        category: NotificationCategory.ONBOARDING,
        title,
        message,
        createdByUserId: employeeId,
        createdByEmail: employee.email,
        actor: { name: organization.name },
        entity: { type: NotificationEntityType.ONBOARDING, id: employeeId },
        action: {
          type: NotificationActionType.VIEW,
          resolution: NotificationResolution.NONE,
        },
        recipientEmails: [employee.email],
        includeAdmins: false,
      });

      if (
        (await this.notificationService.emailsEnabled(organizationId)) &&
        (
          await this.notificationService.emailAllowed(
            NotificationType.ONBOARDING_WELCOME,
            { employeeEmails: [employee.email] },
          )
        ).employeeEmails.length > 0
      ) {
        await this.emailService.emailDispatcher({
          to: employee.email,
          from: 'Foundation HR <no-reply@foundationhr.com>',
          ...buildEmail(
            'JN-08',
            { welcome_message: message },
            {
              firstName: employee.firstName,
              company: organization.name,
              canTurnOff: true,
              steps: (employee.employeeOnboardingSteps ?? [])
                .filter((step) => !step.isCompleted)
                .map((step) => step.stepName),
            },
          ),
        });
      }
    } catch (error: unknown) {
      this.logger.error(
        `Failed to send welcome message to employee ${String(employee._id)}`,
        error as Error,
      );
    }
  }

  /**
   * @Responsibility: Mirror a password hash onto the invitee's admin user record
   *
   * An invitee who also holds an admin identity must end up with the same
   * password on both records, so that a later reset or sign-in agrees across
   * the pair. No-op when the email has no admin user record.
   *
   * @param email - Lowercased email of the invitee
   * @param hashedPassword - The bcrypt hash to store
   */
  private async syncPasswordToAdminUser(
    email: string,
    hashedPassword: string,
  ): Promise<void> {
    try {
      const adminUser = await this.userRepository.findUser({ email });

      if (!adminUser) return;

      await this.userRepository.updateUser(
        { _id: adminUser._id.toString() },
        {
          password: hashedPassword,
          isEmailVerified: true,
          resetToken: null,
        },
      );

      this.logger.log(`Password synced to admin record for: ${email}`);
    } catch (error) {
      this.logger.error(
        `Failed to sync password to admin record for: ${email}`,
        error,
      );
    }
  }

  /**
   * @Responsibility: Load the onboarding payload for the authenticated employee
   *
   * @param email - Authenticated user's email
   * @returns The persisted onboarding data, completed steps and progress
   *
   * @throws {404} Employee not found
   * @throws {403} Invite has not been accepted yet
   */
  async getOnboarding(email: string): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);

      return {
        ...this.buildOnboardingPayload(employee),
        lineManagerId: employee.lineManagerId ?? null,
        lineManager: await this.resolveLineManager(employee),
      };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.getOnboarding.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Retrieve an organization's onboarding settings. The three
   * documentation categories and the employer-issued documents start empty and
   * grow as the organization adds documents.
   *
   * @param organizationId - The organization to retrieve settings for
   *
   * @throws {404} Organization not found
   */
  async getOnboardingRequirements(organizationId: string) {
    try {
      const organization =
        (await this.organizationRepository.findOrg({ _id: organizationId })) ??
        AppResponse.error({
          message: 'Organization not found',
          status: HttpStatus.NOT_FOUND,
        });

      return organization?.onboarding;

      // const settings = organization!.onboarding ?? DEFAULT_ONBOARDING_SETTINGS;

      // return settings;
    } catch (error: any) {
      error.location = `SettingsDomainOrganisationService.${this.getOnboardingRequirements.name}`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Save step 1 (Basic information) — personal details, home
   * address and academic info. Supports partial saves ("Save & exit").
   *
   * @param email - Authenticated user's email
   * @param dto - personalDetails, homeAddress, academicInfo (all optional)
   * @returns The updated onboarding payload
   *
   * @throws {404} Employee not found
   * @throws {403} Invite has not been accepted yet
   */
  async saveOnboardingBasicInformation(
    email: string,
    onboardingBasicInformationDto: OnboardingBasicInformationDto,
    user?: ICurrentUser,
  ): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);
      const {
        documents: submittedDocuments,
        personalDetails,
        homeAddress,
        academicInfo,
      } = onboardingBasicInformationDto;
      const saved = this.toPlainEmployee(employee);
      // Merged into what is saved, so a partial save keeps the other fields.
      const sections = {
        personalDetails: this.buildSectionUpdate(
          saved.personalDetails,
          personalDetails as Partial<PersonalDetails> | undefined,
          ['dateOfBirth'],
        ),
        homeAddress: this.buildSectionUpdate(saved.homeAddress, homeAddress),
        academicInfo: this.buildSectionUpdate(saved.academicInfo, academicInfo),
      };
      const documents = await this.resolveOnboardingDocuments(
        employee,
        submittedDocuments,
      );

      await this.employeeRepository.updateById(employee._id.toString(), {
        // Only the known sections: spreading the body would let an employee set
        // their own salary, status or organization.
        ...Object.fromEntries(
          Object.entries(sections).filter(([, value]) => value !== undefined),
        ),
        ...(documents !== undefined ? { documents } : {}),
        ...this.buildOnboardingUpdate(
          employee,
          OnboardingStep.BASIC_INFORMATION,
        ),
        ...this.completeOnboardingRequirement(
          employee,
          'Employee completes personal details',
        ),
      });

      await this.notifyOnboardingProfileUpdate(
        employee,
        'basic information',
        user,
      );

      return 'Onboarding basic information saved';
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveOnboardingBasicInformation.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Let an employee edit their own name, gender, phone and
   * home address from account settings. These are the same fields onboarding
   * saves, not a copy, so the change shows wherever the profile is shown.
   * Anything not sent, and every other personalDetails and homeAddress field
   * (birthday, nationality, country, state ...), is left as it is.
   *
   * @param email - Authenticated user's email
   * @param changes - firstName and lastName; optional middleName (blank clears
   * it), personalDetails.sex and .phone, homeAddress.address
   * @returns The same shape as GET /employees/onboarding/retrieve
   *
   * @throws {404} Employee not found
   * @throws {403} Invite has not been accepted yet
   */
  async updateOwnPersonalInfo(
    email: string,
    changes: {
      firstName: string;
      lastName: string;
      middleName?: string | null;
      personalDetails?: { sex?: Sex; phone?: string };
      homeAddress?: { address?: string };
    },
  ): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);
      const plain: Record<string, any> =
        typeof (employee as any).toObject === 'function'
          ? employee.toObject()
          : { ...employee };

      const update: Record<string, any> = {
        firstName: changes.firstName,
        lastName: changes.lastName,
      };
      if (changes.middleName !== undefined) {
        update.middleName = changes.middleName?.trim() || null;
      }
      if (changes.personalDetails?.sex || changes.personalDetails?.phone) {
        update.personalDetails = {
          ...(plain.personalDetails ?? {}),
          ...(changes.personalDetails.sex
            ? { sex: changes.personalDetails.sex }
            : {}),
          ...(changes.personalDetails.phone
            ? { phone: changes.personalDetails.phone }
            : {}),
        };
      }
      if (changes.homeAddress?.address) {
        update.homeAddress = {
          ...(plain.homeAddress ?? {}),
          address: changes.homeAddress.address,
        };
      }

      const saved = await this.employeeRepository.updateById(
        employee._id.toString(),
        update,
      );

      return {
        ...this.buildOnboardingPayload(saved ?? employee),
        lineManagerId: employee.lineManagerId ?? null,
        lineManager: await this.resolveLineManager(employee),
      };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.updateOwnPersonalInfo.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Save the employee's uploaded onboarding documents. The
   * list sent replaces the saved one, with the names and types as sent.
   *
   * @param email - Authenticated user email
   * @param dto - documents array to persist
   * @returns The saved documents
   *
   * @throws {404} Employee not found
   * @throws {400} No documents list was sent
   */
  async saveOnboardingDocuments(
    email: string,
    onboardingDocumentsDto: OnboardingDocumentsDto,
    user?: ICurrentUser,
  ): Promise<unknown> {
    try {
      // Without this an empty body would erase every saved document.
      if (!onboardingDocumentsDto.documents) {
        AppResponse.error({
          message: 'Documents are required.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const employee = await this.resolveOnboardingEmployee(email);
      const documents = await this.resolveOnboardingDocuments(
        employee,
        onboardingDocumentsDto.documents,
      );

      await this.employeeRepository.updateById(employee._id.toString(), {
        documents,
        ...this.completeOnboardingRequirement(
          employee,
          'Employee uploads required documents',
        ),
      });

      await this.notifyOnboardingProfileUpdate(employee, 'documents', user);

      return 'Onboarding documents saved';
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveOnboardingDocuments.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Save step 3 (Associated contacts) — emergency contact,
   * guarantor and dependant records. The array replaces the persisted list.
   *
   * @param email - Authenticated user's email
   * @param dto - contacts array (optional, supports empty saves)
   * @returns The updated onboarding payload
   *
   * @throws {404} Employee not found
   * @throws {403} Invite has not been accepted yet
   */
  async saveOnboardingAssociatedContacts(
    email: string,
    onboardingContactsDto: OnboardingContactsDto,
    user?: ICurrentUser,
  ): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);
      const { contacts } = onboardingContactsDto;

      await this.employeeRepository.updateById(employee._id.toString(), {
        ...(contacts
          ? {
              contacts: contacts.map((contact) =>
                this.buildContactUpdate(contact),
              ),
            }
          : {}),
        ...this.buildOnboardingUpdate(
          employee,
          OnboardingStep.ASSOCIATED_CONTACTS,
        ),
        ...this.completeOnboardingRequirement(
          employee,
          'Employee provides emergency contact',
        ),
      });

      await this.notifyOnboardingProfileUpdate(
        employee,
        'associated contacts',
        user,
      );

      return 'Onboarding contacts saved';
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveOnboardingAssociatedContacts.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Save step 4 (Finance information) — bank, pension and tax
   * details. Completing this final step marks the employee as active.
   *
   * @param email - Authenticated user's email
   * @param dto - bankDetails, pensionDetails, taxDetails (all optional)
   * @returns The updated onboarding payload
   *
   * @throws {404} Employee not found
   * @throws {403} Invite has not been accepted yet
   */
  async saveOnboardingFinanceInformation(
    email: string,
    onboardingFinanceInformationDto: OnboardingFinanceInformationDto,
    user?: ICurrentUser,
  ): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);
      const { bankDetails, pensionDetails, taxDetails } =
        onboardingFinanceInformationDto;

      await this.employeeRepository.updateEmployee(
        { _id: employee._id.toString() },
        {
          ...(bankDetails || pensionDetails || taxDetails
            ? {
                financeInformation: this.buildFinanceInformationUpdate(
                  this.toPlainEmployee(employee).financeInformation,
                  {
                    bankDetails,
                    pensionDetails,
                    taxDetails,
                  } as Partial<FinanceInformation>,
                ),
              }
            : {}),
          ...this.buildOnboardingUpdate(
            employee,
            OnboardingStep.FINANCE_INFORMATION,
          ),
          ...this.completeOnboardingRequirement(
            employee,
            'Employee provides finance information',
          ),
        },
      );

      await this.notifyOnboardingProfileUpdate(
        employee,
        'finance information',
        user,
      );

      return 'Onboarding finance information saved';
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveOnboardingFinanceInformation.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Notify admins that an employee submitted an onboarding
   * section for review.
   *
   * @param employee - The onboarding employee
   * @param section - The submitted section label
   * @param user - The authenticated employee user
   * @returns {Promise<void>}
   */
  private async notifyOnboardingProfileUpdate(
    employee: EmployeeDocument,
    section: string,
    user?: ICurrentUser,
  ): Promise<void> {
    const employeeName = this.getEmployeeDisplayName(employee);
    const organizationId = employee.organizationId;

    if (!organizationId) {
      return;
    }

    await this.notificationService.dispatch({
      organizationId,
      type: NotificationType.ONBOARDING_PROFILE_UPDATED,
      subjectEmployeeId: String(employee._id),
      category: NotificationCategory.ONBOARDING,
      message: `${employeeName} updated their onboarding ${section}`,
      createdByUserId: user?.userId ?? String(employee._id),
      createdByEmail: user?.email ?? employee.email ?? '',
      actor: {
        id: String(employee._id),
        name: employeeName,
        avatarUrl: employee.avatarUrl ?? null,
      },
      entity: {
        type: NotificationEntityType.EMPLOYEE,
        id: String(employee._id),
      },
      action: {
        type: NotificationActionType.APPROVE,
        resolution: NotificationResolution.PENDING,
      },
      metadata: { section },
      excludeUserIds: user?.userId ? [user.userId] : [],
    });
  }

  /**
   * @Responsibility: Resolve a display name for an employee.
   *
   * @param employee - The employee record
   * @returns {string}
   */
  private getEmployeeDisplayName(employee: {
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

  /**
   * @Responsibility: Resolve the employee behind an authenticated onboarding
   * request by email and verify their invite has been accepted
   */
  private async resolveOnboardingEmployee(
    email: string,
  ): Promise<EmployeeDocument> {
    const normalizedEmail = email?.trim().toLowerCase();

    const employee =
      (await this.employeeRepository.findByEmail(normalizedEmail)) ??
      AppResponse.error({
        message: `Employee not found`,
        status: HttpStatus.NOT_FOUND,
      });

    if (!employee.hasJoinedOrg) {
      AppResponse.error({
        message: `Please accept your invitation before completing onboarding`,
        status: HttpStatus.FORBIDDEN,
      });
    }

    return employee;
  }

  /**
   * @Responsibility: Read an employee record as a plain object, so its nested
   * sections can be spread into an update.
   */
  private toPlainEmployee(employee: EmployeeDocument): EmployeeDocument {
    return typeof (employee as any).toObject === 'function'
      ? (employee.toObject() as EmployeeDocument)
      : employee;
  }

  /**
   * @Responsibility: Mark a single completion requirement on the system
   * "Self-enrolment" onboarding step as completed. When the last incomplete
   * requirement is marked, the step itself is marked completed.
   *
   * @param employee - The employee whose onboarding step to update
   * @param requirementStep - The requirement step name to mark complete
   * @returns The partial update to apply, or null when the step/requirement
   * does not exist
   */
  private completeOnboardingRequirement(
    employee: EmployeeDocument,
    requirementStep: string,
  ): Record<string, any> | null {
    const steps = employee.employeeOnboardingSteps ?? [];
    const stepIndex = steps.findIndex(
      (step) => step.stepName === 'Self-enrolment',
    );

    if (stepIndex === -1) {
      return null;
    }

    const step = steps[stepIndex];
    const requirements = step.completionRequirements ?? [];
    const reqIndex = requirements.findIndex((r) => r.step === requirementStep);

    if (reqIndex === -1) {
      return null;
    }

    const now = new Date();
    const updatedRequirements = requirements.map((r, i) => {
      if (i !== reqIndex) {
        return r;
      }
      return {
        ...r,
        isCompleted: true,
        completedAt: r.completedAt ?? now,
      };
    });

    const allCompleted = updatedRequirements.every((r) => r.isCompleted);

    const updatedSteps = steps.map((s, i) => {
      if (i !== stepIndex) {
        return s;
      }
      return {
        ...s,
        completionRequirements: updatedRequirements,
        ...(allCompleted && !s.isCompleted
          ? { isCompleted: true, completedAt: s.completedAt ?? now }
          : {}),
      };
    });

    return { employeeOnboardingSteps: updatedSteps };
  }

  /**
   * @Responsibility: Normalise uploaded onboarding documents for saving. They
   * are not checked against the organization's configured document types.
   *
   * @param employee - The onboarding employee
   * @param documents - Submitted documents, or undefined to leave them unchanged
   * @returns Normalised documents, or undefined when none were submitted
   */
  private async resolveOnboardingDocuments(
    employee: EmployeeDocument,
    documents?: OnboardingDocumentDto[],
  ): Promise<EmployeeUploadedDocument[] | undefined> {
    if (documents === undefined) {
      return undefined;
    }

    // const organization =
    //   (await this.organizationRepository.findOrg({
    //     _id: employee.organizationId,
    //   })) ??
    //   AppResponse.error({
    //     message: 'Organization not found',
    //     status: HttpStatus.NOT_FOUND,
    //   });

    // const configuredDocuments =
    //   organization.onboarding?.personalIdentificationDocuments ?? [];
    // const documentNames = new Map(
    //   configuredDocuments.map((document) => [document.id, document.label]),
    // );

    return documents.map((document) => {
      // const name = documentNames.get(document.type);

      // if (!name) {
      //   AppResponse.error({
      //     message: `Document type "${document.type}" is not configured for onboarding`,
      //     status: HttpStatus.BAD_REQUEST,
      //   });
      // }

      return {
        name: document.name as string,
        uploadedBy: document.uploadedBy,
        type: document.type,
        uploadDate: new Date(document.uploadDate),
        url: document.url,
      };
    });
  }

  /**
   * @Responsibility: Compute the onboarding progression update for a completed
   * step, and finalize (completedAt + ACTIVE) when the last step is done
   */
  private buildOnboardingUpdate(
    employee: EmployeeDocument,
    step: OnboardingStep,
  ): Record<string, any> {
    const completed = [...(employee.onboarding?.completedSteps ?? [])];
    if (!completed.includes(step)) {
      completed.push(step);
    }

    const update: Record<string, any> = {
      'onboarding.startedAt': employee.onboarding?.startedAt ?? new Date(),
      'onboarding.completedSteps': completed,
    };

    if (
      step === OnboardingStep.FINANCE_INFORMATION &&
      !employee.onboarding?.completedAt &&
      this.isOnboardingComplete(completed)
    ) {
      update['onboarding.completedAt'] = new Date();
      update.status = EmployeeStatus.ACTIVE;
    }

    return update;
  }

  /**
   * @Responsibility: Report whether all onboarding steps have been completed
   */
  private isOnboardingComplete(steps: OnboardingStep[]): boolean {
    const required = Object.values(OnboardingStep);
    return required.every((step) => steps.includes(step as OnboardingStep));
  }

  /**
   * @Responsibility: Map completed steps to the design's progress percentages
   * (basic 20% -> contacts 60% -> finance 100%)
   */
  private computeProgress(steps: OnboardingStep[]): number {
    if (steps.includes(OnboardingStep.BASIC_INFORMATION)) {
      if (steps.includes(OnboardingStep.FINANCE_INFORMATION)) return 100;
      if (steps.includes(OnboardingStep.ASSOCIATED_CONTACTS)) return 60;
      return 20;
    }
    return 0;
  }

  /**
   * @Responsibility: Shape the persisted employee into the onboarding payload
   * returned to the frontend
   */
  private buildOnboardingPayload(
    employee: EmployeeDocument,
  ): Record<string, any> {
    const completedSteps = employee.onboarding?.completedSteps ?? [];

    const contract: Record<string, any> = {
      employeeType: employee.employeeType,
      contractDetails: employee.contractDetails ?? null,
    };
    this.stripContractDetails(contract);

    return {
      ...contract,
      employeeId: employee._id?.toString(),
      firstName: employee.firstName ?? null,
      lastName: employee.lastName ?? null,
      middleName: employee.middleName ?? null,
      email: employee.email,
      employeeType: employee.employeeType ?? null,
      employmentDate: employee.employmentDate ?? null,
      personalDetails: employee.personalDetails ?? null,
      homeAddress: employee.homeAddress ?? null,
      academicInfo: employee.academicInfo ?? null,
      contacts: employee.contacts ?? [],
      documents: employee.documents ?? [],
      financeInformation: employee.financeInformation ?? null,
      completedSteps,
      progress: this.computeProgress(completedSteps),
      status: employee.status,
    };
  }

  /**
   * @Responsibility: Contractor details only belong on contractors, so drop
   * the key from every other employee's response.
   */
  private stripContractDetails(record: Record<string, any>): void {
    if (record.employeeType !== EmployeeType.CONTRACTOR) {
      delete record.contractDetails;
    }
  }

  /**
   * @Responsibility: Validate the contractDetails sent on create/update and
   * put the value to save on the payload. An update is merged over the stored
   * details before it is checked, so a partial edit works. Once a Foundation
   * HR contract is signed, its body and final contract can no longer change.
   *
   * @throws {400} Not a contractor, or the details break the contract rules
   */
  private applyContractDetails(
    payload: Record<string, any>,
    dto: CreateEmployeeDto,
    employeeType: EmployeeType | string | null | undefined,
    existing: Record<string, any> | null | undefined,
  ): void {
    const incoming = dto.contractDetails;
    if (incoming === undefined) return;

    if (employeeType !== EmployeeType.CONTRACTOR) {
      AppResponse.error({
        message: 'Contract details can only be set for a contractor.',
        status: HttpStatus.BAD_REQUEST,
      });
    }
    if (incoming === null || typeof incoming !== 'object') {
      AppResponse.error({
        message: 'Contract details must be an object.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const stored = existing
      ? ((existing as any).toObject?.() ?? { ...existing })
      : null;
    const merged: Record<string, any> = { ...(stored ?? {}), ...incoming };

    if (merged.contractOption === ContractOption.FOUNDATION_HR) {
      const signed =
        stored?.contractOption === ContractOption.FOUNDATION_HR
          ? (stored.finalContract ?? null)
          : null;
      // Only the signature sets it, never the request.
      if (!stored && incoming.finalContract) {
        AppResponse.error({
          message:
            'The final contract is set when the contractor signs, so it must be empty.',
          status: HttpStatus.BAD_REQUEST,
        });
      }
      merged.finalContract = signed;
      if (signed) merged.contractBody = stored.contractBody;
    } else if (merged.contractOption === ContractOption.NONE) {
      merged.contractBody = null;
      merged.finalContract = merged.finalContract ?? null;
    }
    if (merged.contractBody === undefined) merged.contractBody = null;
    if (merged.finalContract === undefined) merged.finalContract = null;

    const { error, value } = contractDetailsSchema.validate(merged, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      AppResponse.error({
        message: error.details.map((d) => d.message).join(' '),
        status: HttpStatus.BAD_REQUEST,
      });
    }

    payload.contractDetails = value;
  }

  /**
   * @Responsibility: Save the contract the contractor signed during onboarding
   * as the contract of record.
   *
   * @throws {400} Not a contractor, not a Foundation HR contract, or already signed
   */
  async saveOnboardingContract(
    email: string,
    dto: OnboardingContractDto,
  ): Promise<unknown> {
    try {
      const employee = await this.resolveOnboardingEmployee(email);
      const details = employee.contractDetails;

      if (
        employee.employeeType !== EmployeeType.CONTRACTOR ||
        !details ||
        details.contractOption !== ContractOption.FOUNDATION_HR
      ) {
        AppResponse.error({
          message: 'There is no Foundation HR contract to sign.',
          status: HttpStatus.BAD_REQUEST,
        });
      }
      if (details!.finalContract) {
        AppResponse.error({
          message: 'This contract has already been signed.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const { error, value } = contractFileSchema
        .required()
        .validate(dto?.finalContract, {
          abortEarly: false,
          stripUnknown: true,
        });
      if (error) {
        AppResponse.error({
          message: error.details.map((d) => d.message).join(' '),
          status: HttpStatus.BAD_REQUEST,
        });
      }

      await this.employeeRepository.updateById(employee._id.toString(), {
        'contractDetails.finalContract': value,
      });

      return {
        ...((details as any).toObject?.() ?? details),
        finalContract: value,
      };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.saveOnboardingContract.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Coerce empty/blank values to null for clean persistence
   */
  private normalize(value: any): any {
    if (value === undefined || value === null || value === '') return null;
    return value;
  }

  /**
   * @Responsibility: Build a partial employee payload from a create/update DTO,
   * skipping fields that were not provided so partial updates never wipe other
   * persisted values, and coercing blank strings to null for clean persistence
   */
  private buildEmployeePayload(dto: CreateEmployeeDto): Record<string, any> {
    const payload: Record<string, any> = {};

    const pickString = (key: keyof CreateEmployeeDto, value: any) => {
      if (value === undefined) return;
      payload[String(key)] = this.normalize(value);
    };

    pickString('employeeType', dto.employeeType);
    pickString('firstName', dto.firstName);
    pickString('lastName', dto.lastName);
    pickString('middleName', dto.middleName);
    pickString('employeeId', dto.employeeId);
    pickString('contractDuration', dto.contractDuration);
    pickString('jobType', dto.jobType);
    pickString('workMode', dto.workMode);
    pickString('probationPeriod', dto.probationPeriod);
    pickString('departmentCode', dto.departmentCode);
    pickString('jobTitleCode', dto.jobTitleCode);
    pickString('supervisorId', dto.supervisorId);
    pickString('lineManagerId', dto.lineManagerId);

    if (
      dto.employmentDate !== undefined &&
      dto.employmentDate !== null &&
      dto.employmentDate !== ''
    ) {
      payload.employmentDate = new Date(dto.employmentDate);
    }

    if (dto.salary !== undefined && dto.salary !== null) {
      payload.salary = dto.salary;
    }

    if (
      dto.salaryCurrency !== undefined &&
      dto.salaryCurrency !== null &&
      dto.salaryCurrency !== ''
    ) {
      payload.salaryCurrency = dto.salaryCurrency;
    }

    return payload;
  }

  /**
   * @Responsibility: Build an update payload that combines the scalar employee
   * fields with the profile sections (personal details, home address, academic
   * info, finance information and contacts). Nested objects are merged into the
   * persisted values so partial section updates never wipe existing fields,
   * while contacts are treated as a replacement list.
   */
  private buildEmployeeUpdatePayload(
    dto: UpdateEmployeeDto,
    employee: EmployeeDocument,
  ): Record<string, any> {
    const payload = this.buildEmployeePayload(dto);

    const personalDetails = this.buildSectionUpdate(
      employee.personalDetails,
      dto.personalDetails,
      ['dateOfBirth'],
    );
    if (personalDetails !== undefined) {
      payload.personalDetails = personalDetails;
    }

    const homeAddress = this.buildSectionUpdate(
      employee.homeAddress,
      dto.homeAddress,
    );
    if (homeAddress !== undefined) {
      payload.homeAddress = homeAddress;
    }

    const academicInfo = this.buildSectionUpdate(
      employee.academicInfo,
      dto.academicInfo,
    );
    if (academicInfo !== undefined) {
      payload.academicInfo = academicInfo;
    }

    const financeInformation = this.buildFinanceInformationUpdate(
      employee.financeInformation,
      dto.financeInformation,
    );
    if (financeInformation !== undefined) {
      payload.financeInformation = financeInformation;
    }

    if (dto.contacts !== undefined) {
      payload.contacts = dto.contacts
        ? dto.contacts.map((contact) => this.buildContactUpdate(contact))
        : [];
    }

    if (dto.documents !== undefined) {
      payload.documents = dto.documents
        ? dto.documents.map((document) => this.buildDocumentUpdate(document))
        : [];
    }

    return payload;
  }

  /**
   * @Responsibility: Merge an incoming profile section into its persisted
   * counterpart, normalizing blank strings and coercing configured date fields.
   */
  private buildSectionUpdate<T extends Record<string, any>>(
    existing: T | null | undefined,
    incoming: Partial<T> | null | undefined,
    dateFields: string[] = [],
  ): Record<string, any> | null | undefined {
    if (incoming === undefined) {
      return undefined;
    }

    if (incoming === null) {
      return null;
    }

    const merged: Record<string, any> = existing ? { ...existing } : {};

    for (const [key, value] of Object.entries(incoming)) {
      if (value === undefined) {
        continue;
      }

      merged[key] = dateFields.includes(key)
        ? this.normalizeDate(value)
        : typeof value === 'string'
          ? this.normalize(value)
          : value;
    }

    return merged;
  }

  /**
   * @Responsibility: Merge finance information one level deep so updates to a
   * single subsection (bank, pension or tax) preserve the others.
   */
  private buildFinanceInformationUpdate(
    existing: FinanceInformation | null | undefined,
    incoming: Partial<FinanceInformation> | null | undefined,
  ): Record<string, any> | null | undefined {
    if (incoming === undefined) {
      return undefined;
    }

    if (incoming === null) {
      return null;
    }

    const merged: Record<string, any> = existing ? { ...existing } : {};
    const sections = ['bankDetails', 'pensionDetails', 'taxDetails'] as const;

    for (const section of sections) {
      const sectionUpdate = this.buildSectionUpdate(
        existing?.[section],
        incoming[section] ?? undefined,
      );
      if (sectionUpdate !== undefined) {
        merged[section] = sectionUpdate;
      }
    }

    return merged;
  }

  private buildDocumentUpdate(
    document: NonNullable<UpdateEmployeeDto['documents']>[number],
  ): Record<string, any> {
    const payload: Record<string, any> = {};

    for (const [key, value] of Object.entries(document)) {
      if (value === undefined) {
        continue;
      }

      if (key === 'uploadDate') {
        payload[key] = this.normalizeDate(value);
      } else if (typeof value === 'string') {
        payload[key] = this.normalize(value);
      } else {
        payload[key] = value;
      }
    }

    return payload;
  }

  private buildContactUpdate(
    contact: NonNullable<UpdateEmployeeDto['contacts']>[number],
  ): Record<string, any> {
    const payload: Record<string, any> = {};

    for (const [key, value] of Object.entries(contact)) {
      if (value === undefined) {
        continue;
      }
      payload[key] = typeof value === 'string' ? this.normalize(value) : value;
    }

    return payload;
  }

  private normalizeDate(value: any): Date | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    return value instanceof Date ? value : new Date(value);
  }

  /**
   * @Responsibility: Build and dispatch the employee invitation email
   */
  private async dispatchInvite(
    email: any,
    inviteExpiresAt: Date,
    organizationDetails: any,
    firstName?: string | null,
  ): Promise<void> {
    const encryptedEmail = this.employeeUtility.encrypt(email);
    const frontendUrl = this.configService.get<string>('FRONTEND_URL');
    const inviteLink = `${frontendUrl}/auth/create-account/employee?orgSlug=${organizationDetails?.slug}&eId=${encryptedEmail}`;
    const expiryDate = inviteExpiresAt
      ? new Date(inviteExpiresAt)
      : new Date(Date.now() + INVITE_LINK_TTL_MS);

    const payload: MailDispatcherDto = {
      to: email,
      from: 'Foundation HR <no-reply@foundationhr.com>',
      ...buildEmail(
        'AC-04',
        {
          email,
          invite_end: dateAndTime(expiryDate, organizationDetails?.timezone),
        },
        {
          firstName,
          company: organizationDetails?.name,
          buttonUrl: inviteLink,
        },
      ),
    };

    await this.emailService.brevoEmailDispatcher(payload);
  }

  /**
   * @Responsibility: Retrieve employees in batches with free-text search,
   * filters, sorting and pagination
   *
   * @param query - Search/filter/sort/page parameters
   * @returns Paginated result: items, total, page, pageSize, totalPages
   */
  async listEmployees(
    query: ListEmployeeQuery,
  ): Promise<PaginatedResult<unknown>> {
    try {
      const batch = query?.batch ?? 1;
      const limit = query?.limit ?? 10;

      const filters: ListEmployeeFilters = {
        search: query.search?.trim() || undefined,
        departmentCode: query.departmentCode?.trim() || undefined,
        jobTitleCode: query.jobTitleCode?.trim() || undefined,
        jobType: query.jobType,
        status: query.status,
        excludeStatuses: query.excludeStatuses,
        location: query.location?.trim() || undefined,
        supervisorId: query.supervisorId?.trim() || undefined,
        lineManagerId: query.lineManagerId?.trim() || undefined,
        employeeIds: query.employeeIds,
        organizationId: query.organizationId,
        onLeaveIds: await this.onLeaveIdsFor(query.organizationId),
      };
      const onLeaveSet = new Set(filters.onLeaveIds);

      const sort = this.buildSort(
        query.sortBy ?? 'createdAt',
        query.sortDir ?? 'desc',
      );

      const { items, total } = await this.employeeRepository.paginatedQuery(
        filters,
        sort,
        batch,
        limit,
      );

      const [departments, jobTitles] = query.organizationId
        ? await Promise.all([
            this.organizationDepartmentRepository.findByOrganization(
              query.organizationId,
            ),
            this.jobTitleRepository.findByOrganization(
              query.organizationId,
              'code name',
            ),
          ])
        : [[], []];
      const departmentNames = new Map(
        departments.map((department) => [department.code, department.name]),
      );
      const jobTitleNames = new Map(
        jobTitles.map((jobTitle) => [jobTitle.code, jobTitle.name]),
      );

      const updatedItems = await Promise.all(
        items.map(async (employee) => {
          const item = await this.enrichEmployee(employee);
          for (const field of LIST_HIDDEN_FIELDS) delete item[field];
          this.stripContractDetails(item);

          return {
            ...item,
            status: this.effectiveStatus(
              item.status,
              String(item._id),
              onLeaveSet,
            ),
            department: departmentNames.get(item.departmentCode) ?? null,
            jobTitle: jobTitleNames.get(item.jobTitleCode) ?? null,
            // The state they live in, not the stored `location` field.
            location: item.homeAddress?.state ?? null,
            // State and country are stored on the home address.
            personalDetails: {
              state: item.homeAddress?.state ?? null,
              country: item.homeAddress?.country ?? null,
              stateOfOrigin: item.personalDetails?.stateOfOrigin ?? null,
              nationality: item.personalDetails?.nationality ?? null,
            },
          };
        }),
      );

      return { data: updatedItems, count: total };
    } catch (error: any) {
      error.location = `EmployeeServices.${this.listEmployees.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: The employee list as colleagues may see it, limited to
   * work contact details
   *
   * @param query - Same filters, sorting and pagination as the employee list
   * @returns {Promise<PaginatedResult<EmployeeDirectoryEntry>>}
   *
   * @throws {403} The caller belongs to no organization
   */
  async listEmployeeDirectory(
    query: ListEmployeeQuery,
  ): Promise<PaginatedResult<EmployeeDirectoryEntry>> {
    // Without an organization the list would span every company.
    if (!query.organizationId) {
      AppResponse.error({
        message: 'You do not belong to an organization.',
        status: HttpStatus.FORBIDDEN,
      });
    }

    // Sorting on a hidden field would reveal how its values rank.
    const sortBy = DIRECTORY_SORT_FIELDS.includes(query.sortBy ?? '')
      ? query.sortBy
      : undefined;
    // Pending employees stay out of the directory unless asked for.
    const { data, count } = await this.listEmployees({
      ...query,
      sortBy,
      excludeStatuses: [EmployeeStatus.PENDING],
    });

    return {
      count,
      data: (data as Record<string, any>[]).map((employee) => ({
        _id: String(employee._id),
        firstName: employee.firstName ?? null,
        middleName: employee.middleName ?? null,
        lastName: employee.lastName ?? null,
        email: employee.email ?? null,
        avatarUrl: employee.avatarUrl ?? null,
        employeeId: employee.employeeId ?? null,
        departmentCode: employee.departmentCode ?? null,
        jobTitleCode: employee.jobTitleCode ?? null,
        supervisorId: employee.supervisorId ?? null,
        supervisor: employee.supervisor ?? null,
        lineManagerId: employee.lineManagerId ?? null,
        lineManager: employee.lineManager ?? null,
        location: employee.location ?? null,
        status: employee.status,
      })),
    };
  }

  /**
   * @Responsibility: Retrieve a flat list of an organization's employees with
   * their supervisor relationship. Each record includes the employee's
   * department and job title, plus the id of their supervisor (null for roots).
   * The caller is responsible for any tree formatting.
   *
   * @param organizationId - Organization to build the hierarchy for
   * @returns {Promise<any[]>}
   */
  async getOrganisationHierarchy(organizationId: string): Promise<any[]> {
    try {
      // An MSS admin's chart only covers their direct reports.
      const employees = await MssContext.filterEmployees(
        await this.employeeRepository.findByOrganization(
          organizationId,
          '_id firstName lastName employeeUniqueId avatarUrl departmentCode jobTitleCode supervisorId lineManagerId',
          [EmployeeStatus.PENDING],
        ),
      );

      return employees.map((employee) => {
        const obj = (employee as any).toObject();
        return {
          _id: obj._id,
          firstName: obj.firstName,
          lastName: obj.lastName,
          employeeUniqueId: obj.employeeUniqueId,
          avatarUrl: obj.avatarUrl ?? null,
          departmentCode: obj.departmentCode ?? null,
          jobTitleCode: obj.jobTitleCode ?? null,
          supervisorId: obj.supervisorId ?? null,
          lineManagerId: obj.lineManagerId ?? null,
        };
      });
    } catch (error: any) {
      error.location = `EmployeeServices.${this.getOrganisationHierarchy.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Suspend an employee. A suspended employee cannot sign in
   * or use the API; their sessions end immediately.
   *
   * @throws {403} Caller is not an admin, or targets themselves
   * @throws {404} Employee not found in this organization
   * @throws {400} Employee is not active
   */
  async suspendEmployee(
    employeeId: string,
    organizationId: string,
    actor: ICurrentUser,
  ): Promise<EmployeeDocument> {
    return this.changeAccessStatus(
      employeeId,
      organizationId,
      actor,
      EmployeeStatus.SUSPENDED,
    );
  }

  /**
   * @Responsibility: Reactivate a suspended employee (status back to active).
   *
   * @throws {403} Caller is not an admin
   * @throws {404} Employee not found in this organization
   * @throws {400} Employee is not suspended
   */
  async reactivateEmployee(
    employeeId: string,
    organizationId: string,
    actor: ICurrentUser,
  ): Promise<EmployeeDocument> {
    return this.changeAccessStatus(
      employeeId,
      organizationId,
      actor,
      EmployeeStatus.ACTIVE,
    );
  }

  private async changeAccessStatus(
    employeeId: string,
    organizationId: string,
    actor: ICurrentUser,
    target: EmployeeStatus.SUSPENDED | EmployeeStatus.ACTIVE,
  ): Promise<EmployeeDocument> {
    try {
      if (!actor?.adminUserId) {
        AppResponse.error({
          message: 'Only admins can suspend or reactivate employees',
          status: HttpStatus.FORBIDDEN,
        });
      }
      if (!isValidObjectId(employeeId)) {
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const employee = await this.employeeRepository.findOne({
        _id: employeeId,
        organizationId,
      });
      if (!employee) {
        AppResponse.error({
          message: 'Employee not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      const suspending = target === EmployeeStatus.SUSPENDED;
      if (suspending && String(employee!._id) === actor.employeeId) {
        AppResponse.error({
          message: 'You cannot suspend yourself',
          status: HttpStatus.FORBIDDEN,
        });
      }
      if (suspending) {
        if (
          employee!.status !== EmployeeStatus.ACTIVE &&
          employee!.status !== EmployeeStatus.ON_LEAVE
        ) {
          AppResponse.error({
            message:
              employee!.status === EmployeeStatus.SUSPENDED
                ? 'Employee is already suspended'
                : `Only active employees can be suspended (current status: ${employee!.status})`,
            status: HttpStatus.BAD_REQUEST,
          });
        }
      } else if (employee!.status !== EmployeeStatus.SUSPENDED) {
        AppResponse.error({
          message: 'Only suspended employees can be reactivated',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      // Clearing refresh tokens ends every session a suspended employee has.
      const updated = await this.employeeRepository.updateById(
        employeeId,
        suspending ? { status: target, refreshTokens: [] } : { status: target },
      );
      return updated!;
    } catch (error: any) {
      error.location = `EmployeeServices.${this.changeAccessStatus.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Set or clear an employee's supervisor, a company admin
   *
   * @param employeeId - Mongo id of the employee
   * @param supervisorId - The admin's user id, or null to unassign
   * @param organizationId - Organization scope for the assignment
   * @returns The updated employee
   *
   * @throws {404} Employee or supervisor not found
   */
  async updateSupervisor(
    employeeId: string,
    supervisorId: string | null,
    organizationId: string,
  ): Promise<EmployeeDocument> {
    try {
      const employee = await this.employeeRepository.findOne({
        _id: employeeId,
        organizationId,
      });
      if (!employee) {
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });
      }

      await this.assertSupervisor(supervisorId, organizationId);

      const updated = await this.employeeRepository.updateById(employeeId, {
        supervisorId: supervisorId || null,
      });
      return updated!;
    } catch (error: any) {
      error.location = `EmployeeServices.${this.updateSupervisor.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Reassign an employee's line manager (reporting line).
   * The manager is referenced by employee Mongo id. Passing a null
   * lineManagerId makes the employee the root of the hierarchy (e.g. the CEO).
   *
   * @param employeeId - Mongo id of the employee being reassigned
   * @param lineManagerId - Mongo id of the new line manager, or null to unassign
   * @param organizationId - Organization scope for the assignment
   * @returns The updated employee
   *
   * @throws {400} Self-assignment or circular reporting line
   * @throws {404} Employee or line manager not found
   */
  async updateLineManager(
    employeeId: string,
    lineManagerId: string | null,
    organizationId: string,
  ): Promise<EmployeeDocument> {
    try {
      const where: QueryFilter<EmployeeDocument> = {
        _id: employeeId,
        ...(organizationId ? { organizationId } : {}),
      };

      const employee = await this.employeeRepository.findOne(where);

      if (!employee) {
        AppResponse.error({
          message: `Employee not found`,
          status: HttpStatus.NOT_FOUND,
        });
      }

      if (!lineManagerId) {
        const updated = await this.employeeRepository.updateById(employeeId, {
          lineManagerId: null,
        });
        this.logger.log(
          `Unassigned line manager for employee ${employeeId} (org ${organizationId})`,
        );
        return updated!;
      }

      if (lineManagerId === employeeId) {
        AppResponse.error({
          message: `An employee cannot be their own line manager`,
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const manager = await this.employeeRepository.findOne({
        _id: lineManagerId,
        ...(organizationId ? { organizationId } : {}),
      });

      if (!manager) {
        AppResponse.error({
          message: `Line manager not found`,
          status: HttpStatus.NOT_FOUND,
        });
      }

      const cycleDetected = await this.hasCycle(
        lineManagerId,
        employeeId,
        organizationId,
      );

      if (cycleDetected) {
        AppResponse.error({
          message: `Reassigning this line manager would create a circular reporting line`,
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const updated = await this.employeeRepository.updateById(employeeId, {
        lineManagerId,
      });

      this.logger.log(
        `Reassigned line manager of employee ${employeeId} to ${lineManagerId}`,
      );
      return updated!;
    } catch (error: any) {
      error.location = `EmployeeServices.${this.updateLineManager.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /**
   * @Responsibility: Walk the line manager chain starting at the given employee
   * and report whether it would loop back to the employee being reassigned
   */
  private async hasCycle(
    startEmployeeId: string,
    targetEmployeeId: string,
    organizationId: string,
    visited: string[] = [],
  ): Promise<boolean> {
    if (startEmployeeId === targetEmployeeId) {
      return true;
    }

    if (visited.includes(startEmployeeId)) {
      return true;
    }

    const employee = await this.employeeRepository.findOne({
      _id: startEmployeeId,
      ...(organizationId ? { organizationId } : {}),
    });

    const nextManagerId = employee?.lineManagerId ?? null;

    if (!nextManagerId) {
      return false;
    }

    return this.hasCycle(nextManagerId, targetEmployeeId, organizationId, [
      ...visited,
      startEmployeeId,
    ]);
  }

  /**
   * @Responsibility: Build a Mongo sort specifier, resolving the UI's sortable
   * 'name' alias to firstName+lastName
   */
  private buildSort(sortBy: string, sortDir: string): Record<string, 1 | -1> {
    const direction = sortDir === 'asc' ? 1 : -1;

    if (sortBy === 'name') {
      return { firstName: direction, lastName: direction };
    }

    // `location` is shown from the home address state, so sort on that.
    return {
      [sortBy === 'location' ? 'homeAddress.state' : sortBy]: direction,
    };
  }
}
