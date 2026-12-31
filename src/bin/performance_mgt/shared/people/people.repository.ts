import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, isValidObjectId, Model } from 'mongoose';
import { Employee } from '../../../core_hr/employee/entity/employee.schema';
import { ExitTracking } from '../../../core_hr/offboarding/entity/exit-tracking.schema';
import { EmployeeRequest } from '../../../core_hr/request/entity/request.schema';
import { EmployeeRequestStatus } from '../../../core_hr/request/enum/request.enum';
import { JobTitle } from '../../../core_hr/organization/entity/job-title.schema';
import { OrganizationDepartment } from '../../../core_hr/organization/entity/organization-department.schema';
import { Organization } from '../../../core_hr/organization/entity/organization.schema';
import { User } from '../../../generic/auth/entity/user.schema';
import { UserRole } from '../../../generic/setting/access-control/entity/user-role.schema';

const EMPLOYEE_FIELDS =
  'firstName lastName email employeeId employeeType departmentCode jobTitleCode supervisorId lineManagerId status jobType employmentDate probationPeriod avatarUrl personalDetails.sex';

/** Read-only access to the core HR records performance management relies on. */
@Injectable()
export class PeopleRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  private model(name: string): Model<any> {
    return this.connection.model(name) as unknown as Model<any>;
  }

  employees(organizationId: string): Promise<any[]> {
    return this.model(Employee.name)
      .find({ organizationId })
      .select(EMPLOYEE_FIELDS)
      .lean()
      .exec();
  }

  async findEmployeeFor(
    organizationId: string,
    employeeId: string | undefined,
    email: string,
  ): Promise<any | null> {
    const where =
      employeeId && isValidObjectId(employeeId)
        ? { _id: employeeId }
        : { email: email?.toLowerCase() };
    return this.model(Employee.name)
      .findOne({ ...where, organizationId })
      .select('firstName lastName email departmentCode')
      .lean()
      .exec();
  }

  /** Everyone else in an employee's department. */
  async colleagueIds(
    organizationId: string,
    employee: { _id: unknown; departmentCode?: string | null },
  ): Promise<string[]> {
    if (!employee.departmentCode) return [];
    const people = await this.model(Employee.name)
      .find({
        organizationId,
        departmentCode: employee.departmentCode,
        _id: { $ne: employee._id },
      })
      .select('_id')
      .lean<any[]>()
      .exec();
    return people.map((person) => String(person._id));
  }

  departments(organizationId: string): Promise<any[]> {
    return this.model(OrganizationDepartment.name)
      .find({ organizationId })
      .lean()
      .exec();
  }

  jobTitles(organizationId: string): Promise<any[]> {
    return this.model(JobTitle.name)
      .find({ organizationId })
      .select('code name')
      .lean()
      .exec();
  }

  /** Every admin account of the organization, the owner included. */
  async admins(organizationId: string): Promise<any[]> {
    const [assignments, organization] = await Promise.all([
      this.model(UserRole.name)
        .find({ organizationId })
        .select('userId')
        .lean<any[]>()
        .exec(),
      this.model(Organization.name)
        .findById(organizationId)
        .select('ownerId')
        .lean<any>()
        .exec(),
    ]);
    const ids = [
      ...new Set([
        ...assignments.map((a) => String(a.userId)),
        String(organization?.ownerId ?? ''),
      ]),
    ];
    return this.model(User.name)
      .find({ _id: { $in: ids.filter((id) => isValidObjectId(id)) } })
      .select('firstName lastName email')
      .lean()
      .exec();
  }

  /** Employees with an exit under way. A cancelled or rejected exit does not count. */
  async leavingEmployeeIds(organizationId: string): Promise<string[]> {
    const exits = await this.model(ExitTracking.name)
      .find({ organizationId, completedAt: null })
      .select('employeeId requestId')
      .lean<any[]>()
      .exec();
    if (!exits.length) return [];
    const stopped = await this.model(EmployeeRequest.name)
      .find({
        organizationId,
        _id: {
          $in: exits
            .map((exit) => exit.requestId)
            .filter((id) => isValidObjectId(id)),
        },
        status: {
          $in: [
            EmployeeRequestStatus.CANCELLED,
            EmployeeRequestStatus.REJECTED,
          ],
        },
      })
      .select('_id')
      .lean<any[]>()
      .exec();
    const ended = new Set(stopped.map((request) => String(request._id)));
    return exits
      .filter((exit) => !ended.has(String(exit.requestId)))
      .map((exit) => String(exit.employeeId));
  }

  /** When each person who has left finished their exit. */
  async lastDays(organizationId: string): Promise<Map<string, Date>> {
    const exits = await this.model(ExitTracking.name)
      .find({ organizationId, completedAt: { $ne: null } })
      .select('employeeId completedAt')
      .sort({ completedAt: 1 })
      .lean<any[]>()
      .exec();
    return new Map(
      exits.map((exit) => [String(exit.employeeId), exit.completedAt]),
    );
  }

  async isOwner(organizationId: string, userId: string): Promise<boolean> {
    return Boolean(
      await this.model(Organization.name).exists({
        _id: organizationId,
        ownerId: userId,
      }),
    );
  }

  findAssignments(organizationId: string, userId: string): Promise<any[]> {
    return this.model(UserRole.name)
      .find({ organizationId, userId })
      .populate('roleId')
      .lean<any[]>()
      .exec();
  }

  allAssignments(organizationId: string): Promise<any[]> {
    return this.model(UserRole.name)
      .find({ organizationId })
      .populate('roleId')
      .lean<any[]>()
      .exec();
  }

  async ownerId(organizationId: string): Promise<string | null> {
    const organization = await this.model(Organization.name)
      .findById(organizationId)
      .select('ownerId')
      .lean<any>()
      .exec();
    return organization?.ownerId ? String(organization.ownerId) : null;
  }

  async findUser(userId: string): Promise<{ name: string } | null> {
    if (!isValidObjectId(userId)) return null;
    const user = await this.model(User.name)
      .findById(userId)
      .select('firstName lastName')
      .lean<any>()
      .exec();
    return user
      ? { name: [user.firstName, user.lastName].filter(Boolean).join(' ') }
      : null;
  }

  async organizationName(organizationId: string): Promise<string | null> {
    const organization = await this.model(Organization.name)
      .findById(organizationId)
      .select('name')
      .lean<any>()
      .exec();
    return organization?.name ?? null;
  }
}
