import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { AppResponse } from '../../../../common/response/app-response';
import { EmployeeRepository } from '../../../core_hr/employee/repository/employee.repository';
import { OrganizationDepartmentRepository } from '../../../core_hr/organization/repository/organization-department.repository';
import { OrganizationRepository } from '../../../core_hr/organization/repository/organization.repository';
import { PermissionModule } from '../../auth/enum/module.enum';
import { SystemRole } from '../../auth/enum/role.enum';
import { RoleDocument } from './entity/role.schema';
import { UserRoleDocument } from './entity/user-role.schema';
import { AdminStatus, grantsAccess } from './enum/admin-status.enum';
import { InviteeUserRepository } from './repository/invitee-user.repository';
import { RoleRepository } from './repository/role.repository';
import { UserRoleRepository } from './repository/user-role.repository';

/** The errors the frontend reacts to by asking for a role. */
export const HOD_ERROR = {
  /** A department already has an HOD: send `replacedHeads`. */
  REPLACEMENT_REQUIRED: 'HOD_REPLACEMENT_REQUIRED',
  /** `previousHeadNewRoleId` is missing. */
  PREVIOUS_ROLE_REQUIRED: 'PREVIOUS_HOD_ROLE_REQUIRED',
  /** An HOD is changing department: send `newRoleId`. */
  NEW_ROLE_REQUIRED: 'HOD_NEW_ROLE_REQUIRED',
  /** Someone becoming HOD has direct reports: say who takes them over. */
  NEW_LINE_MANAGER_REQUIRED: 'NEW_LINE_MANAGER_REQUIRED',
} as const;

export interface ReplacedHead {
  userId: string;
  newRoleId: string;
}

/** Who takes over the direct reports of someone becoming HOD. */
export interface NewLineManager {
  userId: string;
  newLineManagerId: string;
}

interface DepartmentRef {
  _id: unknown;
  code: string;
  name: string;
  headOfDepartmentId?: string | null;
}

/** Someone about to become HOD. The id is null until their account exists. */
export interface HeadCandidate {
  userId: string | null;
  name: string;
  department: DepartmentRef | null;
}

export interface HeadPlan {
  appointments: {
    userId: string | null;
    department: DepartmentRef;
    previousId: string | null;
  }[];
  replacements: { userId: string; role: RoleDocument }[];
  /** Direct reports that move to a new line manager. */
  handovers: { fromId: string; to: { userId: string; email: string } }[];
}

export interface DepartmentMovePlan {
  userId: string;
  role: RoleDocument;
  heads: HeadPlan | null;
}

const SUPERVISING: (SystemRole | null)[] = [
  SystemRole.DEPT_MANAGER,
  SystemRole.HEAD_OF_DEPARTMENT,
];

/** What a database without transactions answers to a read and to a write. */
const NO_TRANSACTIONS =
  /^Transaction numbers are only allowed|does not support retryable writes/;

/** Only the built-in role makes someone HOD, not a custom role based on it. */
export const isHeadRole = (
  role?: Pick<RoleDocument, 'isSystemRole' | 'parentSystemRole'> | null,
): boolean =>
  role?.isSystemRole === true &&
  role.parentSystemRole === SystemRole.HEAD_OF_DEPARTMENT;

const roleOf = (assignment: UserRoleDocument) =>
  assignment.roleId as unknown as RoleDocument | null;

/**
 * Keeps two things in step: who holds the HOD system role, and
 * `headOfDepartmentId` on their department. A department has one HOD, and an
 * HOD holds no other role. Every change is planned (checked) before anything
 * is written.
 */
@Injectable()
export class HeadOfDepartmentService {
  constructor(
    @Inject(OrganizationDepartmentRepository)
    private readonly departments: OrganizationDepartmentRepository,
    @Inject(RoleRepository) private readonly roles: RoleRepository,
    @Inject(UserRoleRepository) private readonly userRoles: UserRoleRepository,
    @Inject(InviteeUserRepository)
    private readonly users: InviteeUserRepository,
    @Inject(EmployeeRepository)
    private readonly employees: EmployeeRepository,
    @Inject(OrganizationRepository)
    private readonly organizations: OrganizationRepository,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  isHeadRole(role?: Parameters<typeof isHeadRole>[0]): boolean {
    return isHeadRole(role);
  }

  /**
   * Runs the writes in one transaction, so a failure part way saves nothing.
   * `work` may run again after a conflict. A single local database has no
   * transactions; there the writes simply run.
   */
  async atomically<T>(work: () => Promise<T>): Promise<T> {
    let result: T;
    try {
      await this.connection.transaction(async () => {
        result = await work();
      });
    } catch (error: any) {
      // Raised by the first operation, so nothing has been written yet.
      if (NO_TRANSACTIONS.test(error?.message ?? '')) {
        return work();
      }
      throw error;
    }
    return result!;
  }

  async headRole(organizationId: string): Promise<RoleDocument> {
    const roles = (await this.roles.findSystemRoles(organizationId)) ?? [];
    return (
      roles.find((role) => this.isHeadRole(role)) ??
      this.fail('HOD role not found', HttpStatus.NOT_FOUND)
    );
  }

  async holdsHeadRole(
    organizationId: string,
    userId: string,
  ): Promise<boolean> {
    return (await this.held(organizationId, userId)).some((assignment) =>
      this.isHeadRole(roleOf(assignment)),
    );
  }

  /** The user behind each id, with the department of their employee record. */
  async candidates(
    organizationId: string,
    userIds: string[],
  ): Promise<HeadCandidate[]> {
    const users = await this.users.findByIds(
      userIds.filter((id) => Types.ObjectId.isValid(id)),
    );
    return Promise.all(
      userIds.map(async (userId) => {
        const user = users.find((item) => String(item._id) === userId);
        const employee = user
          ? await this.employees.findOne({ email: user.email, organizationId })
          : null;
        return {
          userId,
          name:
            [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
            user?.email ||
            'This person',
          department: await this.departmentByCode(
            organizationId,
            employee?.departmentCode,
          ),
        };
      }),
    );
  }

  async departmentByCode(
    organizationId: string,
    code?: string | null,
  ): Promise<DepartmentRef | null> {
    return code ? this.departments.findByCode(organizationId, code) : null;
  }

  /**
   * Checks that everyone can become HOD of the department they are in.
   *
   * @throws {400} Someone has no department, two share one, or someone with
   * direct reports has no valid new line manager
   * @throws {403} The actor would change their own role
   * @throws {409} A department has an HOD and no new role was given for them
   */
  async planHeads(
    organizationId: string,
    people: HeadCandidate[],
    replacedHeads: ReplacedHead[] = [],
    actorId?: string,
    newLineManagers: NewLineManager[] = [],
  ): Promise<HeadPlan> {
    const byDepartment = new Map<string, HeadCandidate>();
    for (const person of people) {
      if (!person.department) {
        this.fail(`${person.name} has no department, so they can't be HOD`);
      }
      const id = String(person.department!._id);
      const other = byDepartment.get(id);
      if (other) {
        this.fail(
          `${other.name} and ${person.name} are both in ${person.department!.name}. A department can have only one HOD.`,
        );
      }
      byDepartment.set(id, person);
    }

    const appointments: HeadPlan['appointments'] = [];
    for (const person of people) {
      const current = await this.currentHead(
        organizationId,
        person.department!,
      );
      appointments.push({
        userId: person.userId,
        department: person.department!,
        previousId: current && current !== person.userId ? current : null,
      });
    }

    const leaving = appointments.filter((item) => item.previousId);
    const roleFor = (userId: string) =>
      replacedHeads.find((item) => item.userId === userId)?.newRoleId;
    const missing = leaving.filter((item) => !roleFor(item.previousId!));
    if (missing.length > 0) {
      const names = await this.names(missing.map((item) => item.previousId!));
      const currentHeads = missing.map((item) => ({
        userId: item.previousId!,
        name: names.get(item.previousId!) ?? null,
        department: this.departmentView(item.department),
      }));
      AppResponse.error({
        message: `${currentHeads
          .map(
            (head) =>
              `${head.name ?? 'Someone'} is already HOD of ${head.department.name}`,
          )
          .join('. ')}. Choose a new role for them first.`,
        status: HttpStatus.CONFLICT,
        code: HOD_ERROR.REPLACEMENT_REQUIRED,
        data: { currentHeads },
      });
    }

    const replacements: HeadPlan['replacements'] = [];
    for (const { previousId } of leaving) {
      this.assertNotSelf(previousId!, actorId);
      replacements.push({
        userId: previousId!,
        role: await this.newRole(organizationId, roleFor(previousId!)!),
      });
    }
    const handovers = await this.planHandovers(
      organizationId,
      people,
      newLineManagers,
    );
    return { appointments, replacements, handovers };
  }

  /**
   * An HOD can't be anyone's line manager, so whoever reports to someone
   * becoming one needs a new line manager.
   */
  private async planHandovers(
    organizationId: string,
    people: HeadCandidate[],
    newLineManagers: NewLineManager[],
  ): Promise<HeadPlan['handovers']> {
    const userIds = people.flatMap((person) => person.userId ?? []);
    const counts = await this.employees.countReports(userIds, organizationId);
    const handovers: HeadPlan['handovers'] = [];
    const missing: {
      userId: string;
      name: string;
      directReportsCount: number;
    }[] = [];

    for (const { userId, name } of people) {
      const count = userId ? (counts.get(userId) ?? 0) : 0;
      if (!userId || count === 0) continue;
      const toId = newLineManagers.find(
        (item) => item.userId === userId,
      )?.newLineManagerId;
      if (toId) {
        if (userIds.includes(toId)) {
          this.fail(
            "The new line manager is becoming HOD too, so they can't take over direct reports",
          );
        }
        handovers.push({
          fromId: userId,
          to: await this.activeLineManager(organizationId, toId),
        });
      } else if (!(await this.holdsHeadRole(organizationId, userId))) {
        missing.push({ userId, name, directReportsCount: count });
      }
    }

    if (missing.length > 0) {
      AppResponse.error({
        message: `${missing
          .map(
            (item) =>
              `${item.name} has ${item.directReportsCount} direct report${item.directReportsCount === 1 ? '' : 's'}`,
          )
          .join('. ')}. Choose a new line manager for them first.`,
        status: HttpStatus.BAD_REQUEST,
        code: HOD_ERROR.NEW_LINE_MANAGER_REQUIRED,
        data: { people: missing },
      });
    }
    return handovers;
  }

  private async activeLineManager(
    organizationId: string,
    userId: string,
  ): Promise<{ userId: string; email: string }> {
    const [user] = Types.ObjectId.isValid(userId)
      ? await this.users.findByIds([userId])
      : [];
    const active = (await this.held(organizationId, userId)).some(
      (assignment) =>
        assignment.status === AdminStatus.ACTIVE &&
        roleOf(assignment)?.parentSystemRole === SystemRole.DEPT_MANAGER,
    );
    if (!user || !active) {
      this.fail('The new line manager must be an active Line Manager');
    }
    return { userId, email: user!.email };
  }

  /**
   * Names the new heads and moves the old ones to their new roles. The caller
   * then gives each new head the HOD role.
   *
   * @throws {409} Someone else changed one of the departments meanwhile
   */
  async applyHeads(organizationId: string, plan: HeadPlan): Promise<void> {
    const claimed: HeadPlan['appointments'] = [];
    for (const item of plan.appointments) {
      const { department, userId } = item;
      const done = await this.departments.setHead(
        organizationId,
        String(department._id),
        department.headOfDepartmentId ?? null,
        userId,
      );
      if (!done) {
        for (const { department: other, userId: id } of claimed) {
          await this.departments.setHead(
            organizationId,
            String(other._id),
            id,
            other.headOfDepartmentId ?? null,
          );
        }
        this.fail(
          `The HOD of ${department.name} has just changed. Please try again.`,
          HttpStatus.CONFLICT,
        );
      }
      claimed.push(item);
    }
    for (const { department, userId } of plan.appointments) {
      await this.departments.clearHead(
        organizationId,
        userId!,
        String(department._id),
      );
    }
    for (const { fromId, to } of plan.handovers) {
      await this.employees.moveReports(fromId, to, organizationId);
    }
    for (const { userId, role } of plan.replacements) {
      await this.setRole(organizationId, userId, role);
    }
  }

  /**
   * Gives an admin one role in place of whatever they held. The assignment
   * keeps its id, status and flags. Anyone leaving the HOD role stops being
   * head of their department.
   */
  async setRole(
    organizationId: string,
    userId: string,
    role: RoleDocument,
  ): Promise<UserRoleDocument | null> {
    const held = await this.held(organizationId, userId);
    if (!this.isHeadRole(role)) {
      await this.departments.clearHead(organizationId, userId);
    }
    if (held.length === 0) return null;

    const id = (assignment: UserRoleDocument) =>
      String(roleOf(assignment)?._id ?? assignment.roleId);
    // Keep the assignment already on this role, if any, so the unique index is
    // not violated.
    const kept =
      held.find((assignment) => id(assignment) === String(role._id)) ??
      held.find((assignment) => assignment.isCompanyAdmin) ??
      held.find((assignment) =>
        [SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN].includes(
          roleOf(assignment)?.parentSystemRole as SystemRole,
        ),
      ) ??
      held[0]!;
    const changed = held.filter(
      (assignment) => id(assignment) !== String(role._id),
    );

    for (const other of held) {
      if (other === kept) continue;
      await this.userRoles.remove(
        userId,
        new Types.ObjectId(id(other)),
        organizationId,
      );
    }
    const updated = await this.userRoles.updateById(String(kept._id), {
      roleId: role._id as Types.ObjectId,
      // Keeps them on the Company admin tab under a non-admin-tier role.
      isCompanyAdmin: true,
    });

    // Someone becoming HOD has already handed their reports over, and an HOD
    // from before that rule keeps theirs when they become a Line Manager.
    const keepsReports =
      SUPERVISING.includes(role.parentSystemRole) &&
      changed.every((assignment) =>
        SUPERVISING.includes(roleOf(assignment)?.parentSystemRole ?? null),
      );
    if (changed.length > 0 && !keepsReports) {
      await this.employees.clearSupervisor(userId, organizationId);
    }
    return updated;
  }

  /**
   * Changes or removes the HOD of one department.
   *
   * @throws {400} The person is not in the department, or the old HOD's new
   * role or the direct reports' new line manager is missing
   */
  async changeHead(
    organizationId: string,
    department: DepartmentRef,
    headId: string | null,
    previousHeadNewRoleId: string | undefined,
    actorId?: string,
    newLineManagerId?: string,
  ): Promise<() => Promise<void>> {
    const previous = await this.currentHead(organizationId, department);
    if (previous === headId) {
      return async () => {
        // A head who no longer holds the role is not an HOD.
        if (!headId && department.headOfDepartmentId) {
          await this.departments.clearHead(
            organizationId,
            department.headOfDepartmentId,
          );
        }
      };
    }

    let candidate: HeadCandidate | null = null;
    if (headId) {
      [candidate] = await this.candidates(organizationId, [headId]);
      if (String(candidate!.department?._id) !== String(department._id)) {
        this.fail(
          `${candidate!.name} is not in ${department.name}, so they can't be its HOD`,
        );
      }
      await this.assertAdmin(organizationId, headId, candidate!.name);
      this.assertNotSelf(headId, actorId);
    }
    if (previous && !previousHeadNewRoleId) {
      const name = (await this.names([previous])).get(previous) ?? null;
      AppResponse.error({
        message: `${name ?? 'Someone'} is HOD of ${department.name}. Choose a new role for them first.`,
        status: HttpStatus.BAD_REQUEST,
        code: HOD_ERROR.PREVIOUS_ROLE_REQUIRED,
        data: {
          currentHeads: [
            {
              userId: previous,
              name,
              department: this.departmentView(department),
            },
          ],
        },
      });
    }

    if (!headId) {
      this.assertNotSelf(previous!, actorId);
      const role = await this.newRole(organizationId, previousHeadNewRoleId!);
      return async () => {
        await this.setRole(organizationId, previous!, role);
      };
    }

    const role = await this.headRole(organizationId);
    const plan = await this.planHeads(
      organizationId,
      [candidate!],
      previous ? [{ userId: previous, newRoleId: previousHeadNewRoleId! }] : [],
      actorId,
      newLineManagerId ? [{ userId: headId, newLineManagerId }] : [],
    );
    return async () => {
      await this.applyHeads(organizationId, plan);
      await this.setRole(organizationId, headId, role);
    };
  }

  /**
   * What has to change when an employee moves department. Null unless they are
   * an HOD.
   *
   * @throws {400} No new role was given for the HOD
   * @throws {403} The actor may not change roles, or would change their own
   * @throws {409} They would become HOD of a department that has one
   */
  async planDepartmentMove(
    organizationId: string,
    employee: {
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      departmentCode?: string | null;
    },
    to: DepartmentRef | null,
    change: { newRoleId?: string; replacedHeads?: ReplacedHead[] },
    actorId?: string,
  ): Promise<DepartmentMovePlan | null> {
    const [user] = employee.email
      ? ((await this.users.findByEmails([employee.email.toLowerCase()])) ?? [])
      : [];
    const userId = user ? String(user._id) : null;
    if (!userId || !(await this.holdsHeadRole(organizationId, userId))) {
      return null;
    }

    const name =
      [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||
      employee.email!;
    if (!change.newRoleId) {
      const from = await this.departmentByCode(
        organizationId,
        employee.departmentCode,
      );
      AppResponse.error({
        message: `${name} is HOD${from ? ` of ${from.name}` : ''}. Choose a new role for them before changing their department.`,
        status: HttpStatus.BAD_REQUEST,
        code: HOD_ERROR.NEW_ROLE_REQUIRED,
        data: {
          userId,
          name,
          department: from ? this.departmentView(from) : null,
        },
      });
    }

    await this.assertCanChangeRoles(organizationId, actorId);
    this.assertNotSelf(userId, actorId);
    const role = await this.newRole(organizationId, change.newRoleId!, true);
    const heads = this.isHeadRole(role)
      ? await this.planHeads(
          organizationId,
          [{ userId, name, department: to }],
          change.replacedHeads,
          actorId,
        )
      : null;
    return { userId, role, heads };
  }

  async applyDepartmentMove(
    organizationId: string,
    plan: DepartmentMovePlan | null,
  ): Promise<void> {
    if (!plan) return;
    if (plan.heads) await this.applyHeads(organizationId, plan.heads);
    await this.setRole(organizationId, plan.userId, plan.role);
  }

  /** Called when someone loses the HOD role without getting another. */
  async clearHead(organizationId: string, userId: string): Promise<void> {
    await this.departments.clearHead(organizationId, userId);
  }

  // ------------------------------------------------------------- internals

  /** The department's head, if they still hold the HOD role. */
  async currentHead(
    organizationId: string,
    department: DepartmentRef,
  ): Promise<string | null> {
    const id = department.headOfDepartmentId;
    return id && (await this.holdsHeadRole(organizationId, String(id)))
      ? String(id)
      : null;
  }

  private async held(
    organizationId: string,
    userId: string,
  ): Promise<UserRoleDocument[]> {
    return (
      (await this.userRoles.findByUserAndOrganization(
        userId,
        organizationId,
      )) ?? []
    );
  }

  /** The role an HOD moves to. */
  private async newRole(
    organizationId: string,
    roleId: string,
    allowHead = false,
  ): Promise<RoleDocument> {
    const role = Types.ObjectId.isValid(roleId)
      ? await this.roles.findById(roleId)
      : null;
    if (!role || role.organizationId !== organizationId) {
      this.fail('The new role does not exist');
    }
    if (role!.parentSystemRole === SystemRole.COMPANY_OWNER) {
      this.fail('The Owner role cannot be assigned', HttpStatus.FORBIDDEN);
    }
    if (!allowHead && this.isHeadRole(role)) {
      this.fail('Choose a role other than HOD for the previous HOD');
    }
    return role!;
  }

  /** The owner's role never changes. */
  async assertNotOwner(organizationId: string, userId: string): Promise<void> {
    const held = await this.held(organizationId, userId);
    if (
      (await this.organizations.isOwner(organizationId, userId)) ||
      held.some(
        (item) => roleOf(item)?.parentSystemRole === SystemRole.COMPANY_OWNER,
      )
    ) {
      this.fail(
        'Cannot change the role of the Owner of this organization',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** Only an existing admin can be made HOD from the departments page. */
  private async assertAdmin(
    organizationId: string,
    userId: string,
    name: string,
  ): Promise<void> {
    await this.assertNotOwner(organizationId, userId);
    if ((await this.held(organizationId, userId)).length === 0) {
      this.fail(`${name} is not a company admin`, HttpStatus.NOT_FOUND);
    }
  }

  /** The same people who can change roles in Access control. */
  private async assertCanChangeRoles(
    organizationId: string,
    actorId?: string,
  ): Promise<void> {
    if (
      actorId &&
      ((await this.organizations.isOwner(organizationId, actorId)) ||
        (await this.held(organizationId, actorId))
          .filter(grantsAccess)
          .some((assignment) => {
            const role = roleOf(assignment);
            if (!role || role.parentSystemRole === SystemRole.EMPLOYEE) {
              return false;
            }
            if (role.parentSystemRole === SystemRole.HR_ADMIN) {
              return assignment.systemSettings !== false;
            }
            const modules = role.modulePermissions as unknown;
            const settings =
              modules instanceof Map
                ? modules.get(PermissionModule.SETTINGS)
                : (modules as Record<string, any> | undefined)?.[
                    PermissionModule.SETTINGS
                  ];
            return settings?.edit === true;
          }))
    ) {
      return;
    }
    this.fail(
      "You cannot change this person's role. Ask an HR Admin.",
      HttpStatus.FORBIDDEN,
    );
  }

  private assertNotSelf(userId: string, actorId?: string): void {
    if (actorId && userId === actorId) {
      this.fail('You cannot change your own role', HttpStatus.FORBIDDEN);
    }
  }

  private async names(userIds: string[]): Promise<Map<string, string>> {
    const users = await this.users.findByIds(userIds);
    return new Map(
      users.map((user) => [
        String(user._id),
        [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email,
      ]),
    );
  }

  private departmentView(department: DepartmentRef) {
    return {
      id: String(department._id),
      code: department.code,
      name: department.name,
    };
  }

  private fail(message: string, status = HttpStatus.BAD_REQUEST): never {
    return AppResponse.error({ message, status });
  }
}
