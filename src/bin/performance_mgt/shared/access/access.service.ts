import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../../../common/interfaces/request.interface';
import { InfoAccess } from '../../../generic/auth/enum/info-access.enum';
import { PermissionModule } from '../../../generic/auth/enum/module.enum';
import { SystemRole } from '../../../generic/auth/enum/role.enum';
import { grantsAccess } from '../../../generic/setting/access-control/enum/admin-status.enum';
import { PeopleRepository } from '../people/people.repository';
import type { Actor } from './actor';

interface RoleGrant {
  parentSystemRole?: SystemRole | null;
  infoAccess?: InfoAccess;
  modulePermissions?: Map<string, any> | Record<string, any>;
}

const permission = (role: RoleGrant, action: 'view' | 'edit'): boolean => {
  const all = role.modulePermissions as any;
  const entry =
    all instanceof Map
      ? all.get(PermissionModule.PERFORMANCE_MANAGEMENT)
      : all?.[PermissionModule.PERFORMANCE_MANAGEMENT];
  return entry?.[action] === true;
};

/** The admin roles of a person that count, leaving out paused ones. */
const manageableRoles = (assignments: any[]): RoleGrant[] =>
  assignments
    .filter(grantsAccess)
    .filter(
      ({ roleId: role, systemSettings }) =>
        role &&
        role.parentSystemRole !== SystemRole.EMPLOYEE &&
        // An HR admin who opted out of settings does not manage the module.
        (role.parentSystemRole !== SystemRole.HR_ADMIN ||
          systemSettings !== false),
    )
    .map((item) => item.roleId as RoleGrant);

function rightsOf(owner: boolean, roles: RoleGrant[]) {
  const wide = roles.filter(
    (role) =>
      role.infoAccess !== InfoAccess.DIRECT_REPORTS_ONLY &&
      role.infoAccess !== InfoAccess.DEPARTMENT,
  );
  const isHrLead =
    owner ||
    roles.some((role) =>
      [SystemRole.HR_ADMIN, SystemRole.COMPANY_OWNER].includes(
        role.parentSystemRole as SystemRole,
      ),
    );
  const isAdmin = isHrLead || wide.some((role) => permission(role, 'edit'));
  return {
    isHrLead,
    isAdmin,
    isViewer: !isAdmin && wide.some((role) => permission(role, 'view')),
  };
}

@Injectable()
export class AccessService {
  constructor(private readonly people: PeopleRepository) {}

  /**
   * Admin rights come only from the admin account a request is made with, so
   * someone who is also an employee has none while acting as the employee. A
   * role limited to direct reports or to a department never sees the whole
   * organization, whatever module rights it carries: those people work through
   * their team, and an HOD also reads everyone in their department.
   */
  async resolve(user?: CurrentUser): Promise<Actor | null> {
    const organizationId = user?.organizationId;
    if (!user?.userId || !organizationId) return null;

    const employee = await this.people.findEmployeeFor(
      organizationId,
      user.employeeId,
      user.email,
    );
    const adminId = user.adminUserId ?? (user.employeeId ? null : user.userId);

    let owner = false;
    let roles: RoleGrant[] = [];
    let adminName: string | null = null;
    if (adminId) {
      const [isOwner, assignments, admin] = await Promise.all([
        this.people.isOwner(organizationId, adminId),
        this.people.findAssignments(organizationId, adminId),
        this.people.findUser(adminId),
      ]);
      owner = isOwner;
      adminName = admin?.name ?? null;
      roles = manageableRoles(assignments);
    }

    if (!employee && !owner && !roles.length) return null;

    const { isHrLead, isAdmin, isViewer } = rightsOf(owner, roles);
    const readsDepartment =
      !isAdmin &&
      !isViewer &&
      roles.some(
        (role) =>
          role.infoAccess === InfoAccess.DEPARTMENT && permission(role, 'view'),
      );
    const departmentPeople =
      readsDepartment && employee
        ? await this.people.colleagueIds(organizationId, employee)
        : null;

    return {
      id: employee ? String(employee._id) : adminId!,
      organizationId,
      name:
        (employee
          ? [employee.firstName, employee.lastName].filter(Boolean).join(' ')
          : adminName) || user.email,
      email: user.email,
      isEmployee: Boolean(employee),
      isAdmin,
      isViewer,
      isHrLead,
      ...(departmentPeople ? { departmentPeople } : {}),
      roleLabel: isAdmin
        ? 'Performance Admin'
        : isViewer
          ? 'Performance viewer'
          : 'Employee',
    };
  }

  /** The admin user ids of everyone who manages performance. */
  async managers(
    organizationId: string,
  ): Promise<{ admins: string[]; hrLeads: string[] }> {
    const [ownerId, assignments] = await Promise.all([
      this.people.ownerId(organizationId),
      this.people.allAssignments(organizationId),
    ]);
    const ids = new Set(assignments.map((item) => String(item.userId)));
    if (ownerId) ids.add(ownerId);
    const rights = [...ids].map((id) => ({
      id,
      ...rightsOf(
        id === ownerId,
        manageableRoles(
          assignments.filter((item) => String(item.userId) === id),
        ),
      ),
    }));
    return {
      admins: rights.filter((item) => item.isAdmin).map((item) => item.id),
      hrLeads: rights.filter((item) => item.isHrLead).map((item) => item.id),
    };
  }
}
