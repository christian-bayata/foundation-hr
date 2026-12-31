import { Injectable, NestMiddleware } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { InfoAccess } from '../../bin/generic/auth/enum/info-access.enum';
import { grantsAccess } from '../../bin/generic/setting/access-control/enum/admin-status.enum';
import { Organization } from '../../bin/core_hr/organization/entity/organization.schema';
import { Employee } from '../../bin/core_hr/employee/entity/employee.schema';
import { User } from '../../bin/generic/auth/entity/user.schema';
import { UserRole } from '../../bin/generic/setting/access-control/entity/user-role.schema';
import { MssContext, MssScope } from './mss-context';

interface RequestUser {
  adminUserId?: string;
  employeeId?: string;
  organizationId?: string;
}

/**
 * Opens a per-request MSS context. Nothing is looked up here: the guards have
 * not authenticated the request yet, so the scope is worked out the first time
 * a service asks for it.
 */
@Injectable()
export class MssScopeMiddleware implements NestMiddleware {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  use(req: { user?: RequestUser }, _res: unknown, next: () => void): void {
    MssContext.run(() => this.resolve(req.user), next);
  }

  /**
   * An MSS admin is an admin (not the owner) none of whose active roles has
   * infoAccess "everyone". A "department" role covers the admin's department;
   * "direct_reports_only" covers who reports to them. Anyone else is
   * unrestricted.
   */
  private async resolve(user?: RequestUser): Promise<MssScope | null> {
    const adminId = user?.adminUserId;
    const organizationId = user?.organizationId;
    if (!adminId || !organizationId) return null;

    const isOwner = await this.connection
      .model(Organization.name)
      .exists({ _id: organizationId, ownerId: adminId });
    if (isOwner) return null;

    const assignments = await this.connection
      .model(UserRole.name)
      .find({ userId: adminId, organizationId })
      .populate('roleId')
      .lean<{ status?: string; roleId?: { infoAccess?: string } }[]>()
      .exec();

    const roles = assignments
      .filter((assignment) => grantsAccess(assignment as any))
      .map((assignment) => assignment.roleId)
      .filter(Boolean);
    const restricted =
      roles.length > 0 &&
      roles.every(
        (role) =>
          role?.infoAccess === InfoAccess.DIRECT_REPORTS_ONLY ||
          role?.infoAccess === InfoAccess.DEPARTMENT,
      );
    if (!restricted) return null;

    if (roles.some((role) => role?.infoAccess === InfoAccess.DEPARTMENT)) {
      return this.departmentScope(adminId, organizationId);
    }

    const reports = await this.connection
      .model(Employee.name)
      .find({ supervisorId: adminId, organizationId })
      .select('_id')
      .lean<{ _id: unknown }[]>()
      .exec();

    return {
      supervisorId: adminId,
      selfEmployeeId: user?.employeeId,
      employeeIds: reports.map((employee) => String(employee._id)),
    };
  }

  /** The admin's own employee record says which department they are in. */
  private async departmentScope(
    adminId: string,
    organizationId: string,
  ): Promise<MssScope> {
    const users = this.connection.model(User.name);
    const employees = this.connection.model(Employee.name);

    const admin = await users
      .findById(adminId)
      .select('email')
      .lean<{ email?: string }>()
      .exec();
    const own = admin?.email
      ? await employees
          .findOne({ email: admin.email, organizationId })
          .select('_id departmentCode')
          .lean<{ _id: unknown; departmentCode?: string | null }>()
          .exec()
      : null;
    const code = own?.departmentCode || null;
    const members = code
      ? await employees
          .find({ departmentCode: code, organizationId })
          .select('_id email supervisorId')
          .lean<
            { _id: unknown; email?: string; supervisorId?: string | null }[]
          >()
          .exec()
      : [];
    const accounts = members.length
      ? await users
          .find({ email: { $in: members.map((member) => member.email) } })
          .select('_id')
          .lean<{ _id: unknown }[]>()
          .exec()
      : [];

    return {
      supervisorId: adminId,
      selfEmployeeId: own ? String(own._id) : undefined,
      employeeIds: members.map((member) => String(member._id)),
      department: { code },
      supervisorIds: [
        ...accounts.map((account) => String(account._id)),
        // Someone's current line manager may be from elsewhere; saving the
        // form again must not fail.
        ...members.flatMap((member) => member.supervisorId ?? []),
      ],
    };
  }
}
