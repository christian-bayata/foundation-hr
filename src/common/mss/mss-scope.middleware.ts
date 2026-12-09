import { Injectable, NestMiddleware } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { InfoAccess } from '../../bin/generic/auth/enum/info-access.enum';
import { grantsAccess } from '../../bin/generic/setting/access-control/enum/admin-status.enum';
import { Organization } from '../../bin/core_hr/organization/entity/organization.schema';
import { Employee } from '../../bin/core_hr/employee/entity/employee.schema';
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
   * An MSS admin is an admin (not the owner) whose every active role has
   * infoAccess "direct_reports_only". Anyone else is unrestricted.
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
        (role) => role?.infoAccess === InfoAccess.DIRECT_REPORTS_ONLY,
      );
    if (!restricted) return null;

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
}
