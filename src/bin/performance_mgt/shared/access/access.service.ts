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

@Injectable()
export class AccessService {
  constructor(private readonly people: PeopleRepository) {}

  /**
   * Admin rights come only from the admin account a request is made with, so
   * someone who is also an employee has none while acting as the employee. A
   * role limited to direct reports never sees the whole organization, whatever
   * module rights it carries: those people work through their team instead.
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
    let roles: { role: RoleGrant; systemSettings?: boolean }[] = [];
    let adminName: string | null = null;
    if (adminId) {
      const [isOwner, assignments, admin] = await Promise.all([
        this.people.isOwner(organizationId, adminId),
        this.people.findAssignments(organizationId, adminId),
        this.people.findUser(adminId),
      ]);
      owner = isOwner;
      adminName = admin?.name ?? null;
      roles = assignments
        .filter(grantsAccess)
        .map((item: any) => ({
          role: item.roleId as RoleGrant,
          systemSettings: item.systemSettings,
        }))
        .filter(
          (item) =>
            item.role && item.role.parentSystemRole !== SystemRole.EMPLOYEE,
        )
        // An HR admin who opted out of settings does not manage the module.
        .filter(
          (item) =>
            item.role.parentSystemRole !== SystemRole.HR_ADMIN ||
            item.systemSettings !== false,
        );
    }

    if (!employee && !owner && !roles.length) return null;

    const wide = roles.filter(
      (item) => item.role.infoAccess !== InfoAccess.DIRECT_REPORTS_ONLY,
    );
    const isHrLead =
      owner ||
      roles.some(({ role }) =>
        [SystemRole.HR_ADMIN, SystemRole.COMPANY_OWNER].includes(
          role.parentSystemRole as SystemRole,
        ),
      );
    const isAdmin =
      isHrLead || wide.some(({ role }) => permission(role, 'edit'));
    const isViewer =
      !isAdmin && wide.some(({ role }) => permission(role, 'view'));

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
      roleLabel: isAdmin
        ? 'Performance Admin'
        : isViewer
          ? 'Performance viewer'
          : 'Employee',
    };
  }
}
