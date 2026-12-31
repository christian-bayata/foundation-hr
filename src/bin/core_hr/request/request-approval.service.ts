import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { QueryFilter } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import { InfoAccess } from '../../generic/auth/enum/info-access.enum';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { grantsAccess } from '../../generic/setting/access-control/enum/admin-status.enum';
import { RoleRepository } from '../../generic/setting/access-control/repository/role.repository';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import { RequestTypeDirection } from '../../generic/setting/request-management/enum/request-management.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { RequestTypeConfig } from './entity/request-flow.schema';
import {
  EmployeeRequest,
  EmployeeRequestDocument,
  RequestAutomaticMark,
  RequestAutoReason,
  RequestStepSnapshot,
  RequestWaitingOnSnapshot,
} from './entity/request.schema';
import { RequestStepActionKind } from './enum/request-flow.enum';
import { EmployeeRequestStepStatus } from './enum/request.enum';
import {
  ApprovalRouteRepository,
  RequestSettingsRepository,
} from './repository/request-flow.repository';
import { DEFAULT_VISIBILITY_POLICY } from './util/visibility-policy';
import type { VisibilityPolicy } from './util/visibility-policy';

export interface RoleInfo {
  id: string;
  name: string;
  isSystemRole: boolean;
  parentSystemRole: SystemRole | null;
  infoAccess: InfoAccess;
}

/** The steps of one role a person may act on, and for which employees. */
export interface StepGrant {
  roleId: string;
  roleName: string;
  /** Null means every employee. */
  employeeIds: string[] | null;
  /** HR standing in for an HOD on the HOD's own requests. */
  standIn?: boolean;
}

/** What one identity may do with requests. */
export interface RequestActor {
  userId: string;
  employeeId: string | null;
  roles: RoleInfo[];
  /** Employees who report to this person. */
  reportIds: string[];
  isHrAdmin: boolean;
  /** Derived from `roles` and `reportIds` when missing. */
  grants?: StepGrant[];
  /** Everyone in this person's own department, them included. */
  departmentIds?: string[];
}

interface Subject {
  employeeId: string;
  lineManagerId: string | null;
  supervisorId: string | null;
  departmentCode?: string | null;
}

type MongoFilter = QueryFilter<EmployeeRequestDocument>;

export const ACKNOWLEDGEMENT_STEP_ID = 'employee_acknowledgement';

/**
 * Who may raise, see and approve a request, and which steps complete without
 * anyone having to act.
 */
@Injectable()
export class RequestApprovalService {
  constructor(
    @Inject(RoleRepository)
    private readonly roleRepository: RoleRepository,
    @Inject(UserRoleRepository)
    private readonly userRoleRepository: UserRoleRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(ApprovalRouteRepository)
    private readonly routeRepository: ApprovalRouteRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly departmentRepository: OrganizationDepartmentRepository,
  ) {}

  async roles(organizationId: string): Promise<RoleInfo[]> {
    const roles = await this.roleRepository.findByOrganization(organizationId);
    return roles.map((role) => ({
      id: String(role._id),
      name: role.name,
      isSystemRole: role.isSystemRole,
      parentSystemRole: role.parentSystemRole ?? null,
      infoAccess: role.infoAccess,
    }));
  }

  /**
   * The signed-in identity. In employee mode the user id is the employee id,
   * so only the Employee role applies.
   */
  async actor(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<RequestActor> {
    const employeeId = user.employeeId ?? null;
    const adminUserId = user.userId === employeeId ? null : user.userId;
    return this.buildActor(
      organizationId,
      user.userId,
      adminUserId,
      employeeId,
    );
  }

  /** Everything a person holds, whichever account they raised from. */
  private async person(
    organizationId: string,
    userId: string,
  ): Promise<RequestActor> {
    const employee = await this.employeeRepository.findById(userId);
    if (employee) {
      const admin = await this.userRepository.findUser(
        { email: employee.email },
        '_id',
      );
      return this.buildActor(
        organizationId,
        userId,
        admin ? String(admin._id) : null,
        String(employee._id),
      );
    }

    const admin = await this.userRepository.findUser({ _id: userId }, 'email');
    const own = admin
      ? await this.employeeRepository.findOne({
          email: admin.email,
          organizationId,
        })
      : null;
    return this.buildActor(
      organizationId,
      userId,
      userId,
      own ? String(own._id) : null,
    );
  }

  private async buildActor(
    organizationId: string,
    userId: string,
    adminUserId: string | null,
    employeeId: string | null,
  ): Promise<RequestActor> {
    const all = await this.roles(organizationId);
    const held = new Set<string>();

    if (adminUserId) {
      const assignments =
        await this.userRoleRepository.findByUserAndOrganization(
          adminUserId,
          organizationId,
        );
      for (const assignment of assignments.filter(grantsAccess)) {
        const role = assignment.roleId as unknown as { _id?: unknown };
        if (role?._id) held.add(String(role._id));
      }
      if (
        await this.organizationRepository.isOwner(organizationId, adminUserId)
      ) {
        const owner = this.systemRole(all, SystemRole.COMPANY_OWNER);
        if (owner) held.add(owner.id);
      }
    }
    if (employeeId) {
      const employeeRole = this.systemRole(all, SystemRole.EMPLOYEE);
      if (employeeRole) held.add(employeeRole.id);
    }

    const roles = all.filter((role) => held.has(role.id));
    const actor: RequestActor = {
      userId,
      employeeId,
      roles,
      reportIds: await this.reportIds(organizationId, adminUserId, employeeId),
      isHrAdmin: roles.some(
        (role) =>
          role.parentSystemRole === SystemRole.HR_ADMIN ||
          role.parentSystemRole === SystemRole.COMPANY_OWNER,
      ),
    };
    // An admin token may not say which employee they are; nobody may approve
    // their own request either way.
    const own =
      employeeId ??
      (adminUserId && roles.length > 0
        ? await this.employeeOf(organizationId, adminUserId).then((item) =>
            item ? String(item._id) : null,
          )
        : null);
    actor.departmentIds = roles.some(
      (role) => role.infoAccess === InfoAccess.DEPARTMENT,
    )
      ? await this.colleagueIds(organizationId, own)
      : [];
    actor.grants = await this.grants(
      organizationId,
      actor,
      all,
      adminUserId,
      own,
    );
    return actor;
  }

  /**
   * The steps this person may act on:
   * - Line Manager: whoever has them as `supervisorId`, whatever role they hold.
   *   An employee without one falls back to the Line Manager in `lineManagerId`.
   * - HOD: their department, except themselves. HR acts on an HOD's own requests.
   * - other roles they hold, limited by the role's info access.
   */
  private async grants(
    organizationId: string,
    actor: RequestActor,
    all: RoleInfo[],
    adminUserId: string | null,
    ownEmployeeId: string | null,
  ): Promise<StepGrant[]> {
    const others = (ids: string[]) => ids.filter((id) => id !== ownEmployeeId);
    const isAdmin = actor.roles.some(
      (role) => role.parentSystemRole !== SystemRole.EMPLOYEE,
    );

    const grants: StepGrant[] = [];
    for (const role of all) {
      const holds = actor.roles.includes(role);
      const grant = (employeeIds: string[] | null, standIn = false) =>
        grants.push({
          roleId: role.id,
          roleName: role.name,
          employeeIds,
          ...(standIn ? { standIn } : {}),
        });

      if (this.isStep(role, SystemRole.DEPT_MANAGER)) {
        if (!adminUserId || !isAdmin) continue;
        const reports = await this.employeeRepository.findIds({
          organizationId,
          $or: [
            { supervisorId: adminUserId },
            ...(holds && ownEmployeeId
              ? [{ supervisorId: null, lineManagerId: ownEmployeeId }]
              : []),
          ],
        });
        if (reports.length > 0 || holds) grant(others(reports));
      } else if (this.isStep(role, SystemRole.HEAD_OF_DEPARTMENT)) {
        if (!adminUserId) continue;
        if (holds) {
          const codes = (await this.departments(organizationId))
            .filter((item) => item.headOfDepartmentId === adminUserId)
            .map((item) => item.code);
          grant(
            codes.length > 0
              ? others(
                  await this.employeeRepository.findIds({
                    organizationId,
                    departmentCode: { $in: codes },
                  }),
                )
              : [],
          );
        }
        if (
          actor.isHrAdmin &&
          (await this.hrHolders(organizationId, all)).includes(adminUserId)
        ) {
          grant(await this.headEmployeeIds(organizationId, role), true);
        }
      } else if (holds) {
        grant(
          role.infoAccess === InfoAccess.DIRECT_REPORTS_ONLY
            ? actor.reportIds
            : role.infoAccess === InfoAccess.DEPARTMENT
              ? others(actor.departmentIds ?? [])
              : null,
        );
      }
    }
    return grants;
  }

  /** The built-in role whose step is routed by reporting line or department. */
  private isStep(role: RoleInfo, key: SystemRole): boolean {
    return role.isSystemRole && role.parentSystemRole === key;
  }

  private async departments(organizationId: string) {
    return (
      (await this.departmentRepository.findByOrganization(organizationId)) ?? []
    );
  }

  /** Everyone in the same department as an employee. */
  private async colleagueIds(
    organizationId: string,
    employeeId: string | null,
  ): Promise<string[]> {
    const own = employeeId
      ? await this.employeeRepository.findById(employeeId)
      : null;
    return own?.departmentCode
      ? this.employeeRepository.findIds({
          organizationId,
          departmentCode: own.departmentCode,
        })
      : [];
  }

  /** Active holders of a role, by user id. */
  private async holders(
    organizationId: string,
    roleIds: string[],
  ): Promise<string[]> {
    const assignments =
      await this.userRoleRepository.findByOrganization(organizationId);
    return assignments
      .filter(grantsAccess)
      .filter((assignment) => roleIds.includes(String(assignment.roleId)))
      .map((assignment) => assignment.userId);
  }

  /** Who acts for HR: the HR Admins, or the owner when there are none. */
  private async hrHolders(
    organizationId: string,
    roles: RoleInfo[],
  ): Promise<string[]> {
    const admins = await this.holders(
      organizationId,
      roles
        .filter((role) => role.parentSystemRole === SystemRole.HR_ADMIN)
        .map((role) => role.id),
    );
    if (admins.length > 0) return [...new Set(admins)];
    const owner = await this.ownerId(organizationId);
    return owner ? [owner] : [];
  }

  private async ownerId(organizationId: string): Promise<string | null> {
    const organization = await this.organizationRepository.findOrg(
      { _id: organizationId },
      'ownerId',
    );
    return organization?.ownerId ? String(organization.ownerId) : null;
  }

  /** The employee behind an admin account, linked by email. */
  private async employeeOf(organizationId: string, userId: string) {
    const admin = await this.userRepository.findUser({ _id: userId }, 'email');
    return admin
      ? this.employeeRepository.findOne({ email: admin.email, organizationId })
      : null;
  }

  /** The employee records of every current HOD. */
  private async headEmployeeIds(
    organizationId: string,
    role: RoleInfo,
  ): Promise<string[]> {
    const holders = await this.holders(organizationId, [role.id]);
    const heads = (await this.departments(organizationId))
      .map((item) => item.headOfDepartmentId)
      .filter((id): id is string => !!id && holders.includes(id));
    const records = await Promise.all(
      heads.map((id) => this.employeeOf(organizationId, id)),
    );
    return records.flatMap((item) => (item ? [String(item._id)] : []));
  }

  private grantsOf(actor: RequestActor): StepGrant[] {
    return (
      actor.grants ??
      actor.roles.map((role) => ({
        roleId: role.id,
        roleName: role.name,
        employeeIds:
          role.infoAccess === InfoAccess.DIRECT_REPORTS_ONLY
            ? actor.reportIds
            : role.infoAccess === InfoAccess.DEPARTMENT
              ? (actor.departmentIds ?? [])
              : null,
      }))
    );
  }

  /** The grant that lets the actor act on a role's step for this employee. */
  grantFor(
    actor: RequestActor,
    roleId: string,
    subjectEmployeeId: string,
  ): StepGrant | undefined {
    return this.grantsOf(actor).find(
      (grant) =>
        grant.roleId === roleId &&
        (!grant.employeeIds || grant.employeeIds.includes(subjectEmployeeId)),
    );
  }

  /** Every role whose steps the actor may act on for someone. */
  stepRoleIds(actor: RequestActor): string[] {
    return [
      ...new Set([
        ...actor.roles.map((role) => role.id),
        ...this.grantsOf(actor).map((grant) => grant.roleId),
      ]),
    ];
  }

  private async reportIds(
    organizationId: string,
    adminUserId: string | null,
    employeeId: string | null,
  ): Promise<string[]> {
    const managedBy = [
      ...(adminUserId ? [{ supervisorId: adminUserId }] : []),
      ...(employeeId ? [{ lineManagerId: employeeId }] : []),
    ];
    if (managedBy.length === 0) return [];
    return this.employeeRepository.findIds({
      organizationId,
      $or: managedBy,
    });
  }

  systemRole(roles: RoleInfo[], key: SystemRole): RoleInfo | undefined {
    return (
      roles.find(
        (role) => role.isSystemRole && role.parentSystemRole === key,
      ) ?? roles.find((role) => role.parentSystemRole === key)
    );
  }

  /** May act on this role's steps for the employee. */
  canActAs(
    actor: RequestActor,
    roleId: string,
    subjectEmployeeId: string,
  ): boolean {
    return !!this.grantFor(actor, roleId, subjectEmployeeId);
  }

  /** The admin user ids who can act on a role step for this employee. */
  async eligibleHolders(
    organizationId: string,
    role: RoleInfo,
    subject: Subject,
  ): Promise<string[]> {
    if (this.isStep(role, SystemRole.DEPT_MANAGER) && subject.supervisorId) {
      return this.supervisorOf(organizationId, subject);
    }
    if (this.isStep(role, SystemRole.HEAD_OF_DEPARTMENT)) {
      return this.headOf(organizationId, role, subject);
    }

    const holders = new Set(await this.holders(organizationId, [role.id]));
    if (role.parentSystemRole === SystemRole.COMPANY_OWNER) {
      const owner = await this.ownerId(organizationId);
      if (owner) holders.add(owner);
    }
    if (role.infoAccess === InfoAccess.DEPARTMENT) {
      const colleagues: string[] = [];
      for (const userId of holders) {
        const own = await this.employeeOf(organizationId, userId);
        if (
          own?.departmentCode &&
          own.departmentCode === subject.departmentCode &&
          String(own._id) !== subject.employeeId
        ) {
          colleagues.push(userId);
        }
      }
      return colleagues;
    }
    if (role.infoAccess !== InfoAccess.DIRECT_REPORTS_ONLY) {
      return [...holders];
    }

    const managers: string[] = [];
    for (const userId of holders) {
      if (userId === subject.supervisorId) {
        managers.push(userId);
        continue;
      }
      if (!subject.lineManagerId) continue;
      const own = await this.employeeOf(organizationId, userId);
      if (own && String(own._id) === subject.lineManagerId) {
        managers.push(userId);
      }
    }
    return managers;
  }

  /** The person in `supervisorId`, whatever role they hold, while an admin. */
  private async supervisorOf(
    organizationId: string,
    subject: Subject,
  ): Promise<string[]> {
    const userId = subject.supervisorId!;
    const assignments =
      await this.userRoleRepository.findByOrganization(organizationId);
    const active =
      assignments.some(
        (assignment) =>
          assignment.userId === userId && grantsAccess(assignment),
      ) || (await this.ownerId(organizationId)) === userId;
    if (!active) return [];
    const own = await this.employeeOf(organizationId, userId);
    return own && String(own._id) === subject.employeeId ? [] : [userId];
  }

  /**
   * The HOD of the employee's department. HR acts on the HOD's own requests, so
   * nobody approves their own.
   */
  private async headOf(
    organizationId: string,
    role: RoleInfo,
    subject: Subject,
  ): Promise<string[]> {
    const department = subject.departmentCode
      ? (await this.departments(organizationId)).find(
          (item) => item.code === subject.departmentCode,
        )
      : undefined;
    const headId = department?.headOfDepartmentId;
    if (
      !headId ||
      !(await this.holders(organizationId, [role.id])).includes(headId)
    ) {
      return [];
    }
    const own = await this.employeeOf(organizationId, headId);
    return own && String(own._id) === subject.employeeId
      ? this.hrHolders(organizationId, await this.roles(organizationId))
      : [headId];
  }

  async subject(employeeId: string): Promise<Subject> {
    const employee = await this.employeeRepository.findById(employeeId);
    return {
      employeeId,
      lineManagerId: employee?.lineManagerId ?? null,
      supervisorId: employee?.supervisorId ?? null,
      departmentCode: employee?.departmentCode ?? null,
    };
  }

  async visibleTo(
    organizationId: string,
  ): Promise<VisibilityPolicy['restrictedVisibleTo']> {
    const settings = await this.settingsRepository.ensure(organizationId);
    const stored = settings.visibilityPolicy?.restrictedVisibleTo;
    return Array.isArray(stored) && stored.length > 0
      ? [...stored]
      : DEFAULT_VISIBILITY_POLICY.restrictedVisibleTo;
  }

  /**
   * The route's steps for a request type, followed by the employee's
   * acknowledgement when the request is about them. Null when the type has no
   * route.
   */
  async buildRouteSteps(
    config: RequestTypeConfig,
    employeeId: string | null,
    startedAt: Date,
    slaDays: number,
  ): Promise<{
    id: string;
    name: string;
    steps: RequestStepSnapshot[];
  } | null> {
    if (!config.routeId) return null;
    const route = await this.routeRepository.findById(
      config.organizationId,
      config.routeId,
    );
    if (!route) return null;

    const roles = await this.roles(config.organizationId);
    const dueAt = new Date(startedAt);
    dueAt.setDate(dueAt.getDate() + slaDays);

    const steps = route.approverRoleIds.map((roleId, index) =>
      this.step({
        stepId: roleId,
        order: index + 1,
        responsibleParty:
          roles.find((role) => role.id === roleId)?.name ?? 'Approver',
        action: RequestStepActionKind.APPROVE,
        approverRoleId: roleId,
        dueAt,
      }),
    );
    if (config.direction === RequestTypeDirection.TO_EMPLOYEE) {
      steps.push(
        this.step({
          stepId: ACKNOWLEDGEMENT_STEP_ID,
          order: steps.length + 1,
          responsibleParty: 'Employee acknowledgement',
          action: RequestStepActionKind.ACCEPT,
          assigneeRole: SystemRole.EMPLOYEE,
          assigneeEmployeeId: employeeId,
          dueAt,
        }),
      );
    }
    return { id: String(route._id), name: route.name, steps };
  }

  private step(
    values: Partial<RequestStepSnapshot> & { stepId: string; order: number },
  ): RequestStepSnapshot {
    return {
      responsibleParty: null,
      status: EmployeeRequestStepStatus.PENDING,
      startedAt: null,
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
      approverRoleId: null,
      autoReason: null,
      ...values,
    };
  }

  /**
   * Moves the request to the next step that needs a person, completing or
   * skipping the ones that do not. Changes `steps` in place. `active` is null
   * when nothing is left to do.
   */
  async advance(
    request: Pick<
      EmployeeRequest,
      | 'organizationId'
      | 'employeeId'
      | 'createdBy'
      | 'visibility'
      | 'typeDirection'
    >,
    steps: RequestStepSnapshot[],
    now: Date,
  ): Promise<{
    active: RequestStepSnapshot | null;
    automatic: RequestAutomaticMark[];
  }> {
    const automatic: RequestAutomaticMark[] = [];
    let context:
      | {
          roles: RoleInfo[];
          visibleTo: VisibilityPolicy['restrictedVisibleTo'];
          subject: Subject;
          raiser: RequestActor | null;
        }
      | undefined;

    for (const step of [...steps].sort((a, b) => a.order - b.order)) {
      if (
        step.status !== EmployeeRequestStepStatus.PENDING &&
        step.status !== EmployeeRequestStepStatus.IN_PROGRESS
      ) {
        continue;
      }

      context ??= {
        roles: await this.roles(request.organizationId),
        visibleTo: await this.visibleTo(request.organizationId),
        subject: await this.subject(request.employeeId),
        raiser: request.createdBy?.userId
          ? await this.person(request.organizationId, request.createdBy.userId)
          : null,
      };
      const { roles, visibleTo, subject, raiser } = context;
      const restricted = request.visibility?.restricted === true;
      const acknowledgement = step.stepId === ACKNOWLEDGEMENT_STEP_ID;
      let reason: RequestAutoReason | null = null;

      if (step.approverRoleId) {
        const role = roles.find((item) => item.id === step.approverRoleId);
        if (
          restricted &&
          !visibleTo.includes('approvers') &&
          // HR admins can always see a request, so their step stays.
          role?.parentSystemRole !== SystemRole.HR_ADMIN
        ) {
          reason = 'restricted';
        } else if (
          raiser &&
          this.canActAs(raiser, step.approverRoleId, request.employeeId)
        ) {
          reason = 'approved_by_raiser';
        } else if (
          !role ||
          (await this.eligibleHolders(request.organizationId, role, subject))
            .length === 0
        ) {
          reason = 'no_eligible_approver';
        }
      } else if (
        acknowledgement &&
        restricted &&
        !visibleTo.includes('employee')
      ) {
        reason = 'restricted';
      }

      if (!reason) {
        step.status = EmployeeRequestStepStatus.IN_PROGRESS;
        step.startedAt = step.startedAt ?? now;
        return { active: step, automatic };
      }

      step.status =
        reason === 'no_eligible_approver'
          ? EmployeeRequestStepStatus.CLOSED
          : acknowledgement
            ? EmployeeRequestStepStatus.ACCEPTED
            : EmployeeRequestStepStatus.APPROVED;
      step.autoReason = reason;
      step.completedAt = now;
      step.dueAt = null;
      step.actedByName =
        reason === 'approved_by_raiser' ? 'Approved by the raiser' : 'System';
      automatic.push({
        kind: acknowledgement ? 'acknowledgement' : 'approval',
        stepId: step.stepId,
        roleId: step.approverRoleId ?? null,
        label: step.responsibleParty,
        reason,
        at: now,
      });
    }

    return { active: null, automatic };
  }

  waitingOn(
    request: Pick<EmployeeRequest, 'createdBy'>,
    step: RequestStepSnapshot | null,
  ): RequestWaitingOnSnapshot | null {
    if (!step) return null;
    const byRole = Boolean(step.approverRoleId);
    const party = byRole || step.assigneeEmployeeId ? null : request.createdBy;
    return {
      userId: step.assigneeUserId ?? party?.userId ?? null,
      employeeId: step.assigneeEmployeeId ?? party?.employeeId ?? null,
      name: byRole ? step.responsibleParty : (party?.name ?? null),
      role: byRole
        ? step.responsibleParty
        : (step.assigneeRole ?? step.responsibleParty ?? null),
      roleId: step.approverRoleId ?? null,
      stepId: step.stepId,
      stepOrder: step.order,
      delegatedFromUserId: step.delegatedFromUserId ?? null,
    };
  }

  /** @throws {403} The actor may not act on this step. */
  assertCanAct(
    actor: RequestActor,
    request: EmployeeRequest,
    step: RequestStepSnapshot | null,
  ): void {
    if (!step) return;
    const allowed = step.approverRoleId
      ? this.canActAs(actor, step.approverRoleId, request.employeeId)
      : step.stepId === ACKNOWLEDGEMENT_STEP_ID
        ? actor.employeeId === request.employeeId
        : true;
    if (!allowed) {
      AppResponse.error({
        message: 'You cannot act on the current step of this request',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  async canView(
    request: EmployeeRequest,
    actor: RequestActor,
  ): Promise<boolean> {
    if (
      request.createdBy?.userId === actor.userId ||
      request.raisedBy?.userId === actor.userId ||
      actor.isHrAdmin
    ) {
      return true;
    }

    const restricted = request.visibility?.restricted === true;
    const visibleTo = restricted
      ? await this.visibleTo(request.organizationId)
      : null;

    if (actor.employeeId && request.employeeId === actor.employeeId) {
      return (
        !visibleTo ||
        visibleTo.includes('employee') ||
        request.typeDirection === RequestTypeDirection.FROM_EMPLOYEE
      );
    }

    const systemRoles = actor.roles.map((role) => role.parentSystemRole);
    const involved = (request.steps ?? []).some(
      (step) =>
        step.actedByUserId === actor.userId ||
        step.assigneeUserId === actor.userId ||
        (step.approverRoleId
          ? this.canActAs(actor, step.approverRoleId, request.employeeId)
          : !!step.assigneeRole &&
            step.assigneeRole !== SystemRole.EMPLOYEE &&
            systemRoles.includes(step.assigneeRole as SystemRole)),
    );
    return involved && (!visibleTo || visibleTo.includes('approvers'));
  }

  /** The restricted requests an actor may list; null when they see them all. */
  async listFilter(
    organizationId: string,
    actor: RequestActor,
  ): Promise<MongoFilter | null> {
    if (actor.isHrAdmin) return null;

    const visibleTo = await this.visibleTo(organizationId);
    const raised = [
      { 'createdBy.userId': actor.userId },
      { 'raisedBy.userId': actor.userId },
    ];
    const open: Record<string, unknown>[] = [
      { 'visibility.restricted': { $ne: true } },
      ...raised,
    ];
    const self = actor.employeeId;
    if (self) {
      open.push(
        visibleTo.includes('employee')
          ? { employeeId: self }
          : {
              employeeId: self,
              typeDirection: RequestTypeDirection.FROM_EMPLOYEE,
            },
      );
    }
    if (visibleTo.includes('approvers')) {
      // The employee a request is about does not count as its approver.
      const others = self ? { employeeId: { $ne: self } } : {};
      open.push(
        ...this.roleClauses(actor, 'steps.approverRoleId').map((clause) => ({
          $and: [clause, others],
        })),
        { $and: [{ 'steps.assigneeUserId': actor.userId }, others] },
      );
    }

    return { $or: open } as MongoFilter;
  }

  /** Matches steps (or `waitingOn`) held by one of the actor's roles. */
  roleClauses(
    actor: RequestActor,
    path: 'steps.approverRoleId' | 'waitingOn.roleId',
  ): Record<string, unknown>[] {
    const everyone: string[] = [];
    const limited = new Map<string[], string[]>();
    for (const { roleId, employeeIds } of this.grantsOf(actor)) {
      if (!employeeIds) everyone.push(roleId);
      else {
        limited.set(employeeIds, [...(limited.get(employeeIds) ?? []), roleId]);
      }
    }
    return [
      { [path]: { $in: everyone } },
      ...[...limited].map(([employeeIds, roleIds]) => ({
        [path]: { $in: roleIds },
        employeeId: { $in: employeeIds },
      })),
    ];
  }

  /** Ids to leave out of notifications: an employee who may not see it. */
  async hiddenRecipientIds(request: EmployeeRequest): Promise<string[]> {
    if (
      request.visibility?.restricted !== true ||
      request.typeDirection === RequestTypeDirection.FROM_EMPLOYEE ||
      request.createdBy?.employeeId === request.employeeId
    ) {
      return [];
    }
    const visibleTo = await this.visibleTo(request.organizationId);
    return visibleTo.includes('employee') ? [] : [request.employeeId];
  }

  /** The signature a hidden employee cannot give, if the letter asks for it. */
  async restrictedSignature(
    request: EmployeeRequest,
    signatoryRoleIds: string[],
    at: Date,
  ): Promise<RequestAutomaticMark | null> {
    if ((await this.hiddenRecipientIds(request)).length === 0) return null;
    const role = this.systemRole(
      await this.roles(request.organizationId),
      SystemRole.EMPLOYEE,
    );
    if (!role || !signatoryRoleIds.includes(role.id)) return null;
    return {
      kind: 'signature',
      stepId: null,
      roleId: role.id,
      label: role.name,
      reason: 'restricted',
      at,
    };
  }

  /** @throws {403} The actor may not raise this type for this employee. */
  assertCanRaise(
    config: RequestTypeConfig,
    actor: RequestActor,
    employeeId: string,
  ): void {
    const roles = actor.roles.filter((role) =>
      config.raiserRoleIds.includes(role.id),
    );
    let message: string | null = null;

    if (!config.enabled) {
      message = 'This request type is turned off';
    } else if (roles.length === 0) {
      message = 'Your role cannot raise this request type';
    } else if (config.direction === RequestTypeDirection.FROM_EMPLOYEE) {
      if (actor.employeeId !== employeeId) {
        message = 'You can only raise this request for yourself';
      }
    } else if (
      !roles.some((role) =>
        role.infoAccess === InfoAccess.DIRECT_REPORTS_ONLY
          ? actor.reportIds.includes(employeeId)
          : role.infoAccess === InfoAccess.DEPARTMENT
            ? (actor.departmentIds ?? []).includes(employeeId)
            : true,
      )
    ) {
      message = roles.some((role) => role.infoAccess === InfoAccess.DEPARTMENT)
        ? 'You can only raise this request for people in your department'
        : 'You can only raise this request for your direct reports';
    }

    if (message) {
      AppResponse.error({ message, status: HttpStatus.FORBIDDEN });
    }
  }
}
