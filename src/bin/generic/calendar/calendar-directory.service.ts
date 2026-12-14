import { Inject, Injectable } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { EmployeeStatus } from '../../core_hr/employee/enum/employee.enum';
import { SystemRole } from '../auth/enum/role.enum';
import { RoleDocument } from '../setting/access-control/entity/role.schema';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import { JobTitleRepository } from '../../core_hr/organization/repository/job-title.repository';
import { OrganizationRepository } from '../../core_hr/organization/repository/organization.repository';
import { UserRepository } from '../auth/repository/user.repository';
import { UserRoleRepository } from '../setting/access-control/repository/user-role.repository';
import { CalendarPerson } from './interface/calendar.interface';
import { grantsAccess } from '../setting/access-control/enum/admin-status.enum';

@Injectable()
export class CalendarDirectoryService {
  constructor(
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(UserRoleRepository)
    private readonly userRoleRepository: UserRoleRepository,
  ) {}

  /** Owners and HR admins oversee every meeting in the organization. */
  async isCalendarAdmin(
    organizationId: string,
    userId: string,
  ): Promise<boolean> {
    if (await this.organizationRepository.isOwner(organizationId, userId)) {
      return true;
    }

    const assignments = await this.userRoleRepository.findByUserAndOrganization(
      userId,
      organizationId,
    );

    return assignments.filter(grantsAccess).some((assignment) => {
      const role = assignment.roleId as unknown as RoleDocument;

      return (
        role?.parentSystemRole === SystemRole.COMPANY_OWNER ||
        role?.parentSystemRole === SystemRole.HR_ADMIN
      );
    });
  }

  async jobTitleNames(organizationId: string): Promise<Map<string, string>> {
    const jobTitles = await this.jobTitleRepository.findByOrganization(
      organizationId,
      'code name',
    );

    return new Map(jobTitles.map((title) => [title.code, title.name]));
  }

  /**
   * Looks up invitee ids, which are employee ids or the user ids of admins.
   * Ids that do not belong to the organization are left out of the result.
   */
  async resolve(
    organizationId: string,
    ids: string[],
  ): Promise<Map<string, CalendarPerson>> {
    const people = new Map<string, CalendarPerson>();

    if (ids.length === 0) {
      return people;
    }

    const [employees, jobTitles] = await Promise.all([
      this.employeeRepository.findByOrganization(
        organizationId,
        'firstName lastName email avatarUrl jobTitleCode status',
      ),
      this.jobTitleNames(organizationId),
    ]);

    const byId = new Map(
      employees.map((employee) => [String(employee._id), employee]),
    );
    const byEmail = new Map(
      employees.map((employee) => [employee.email?.toLowerCase(), employee]),
    );
    const titleOf = (code?: string | null) =>
      code ? (jobTitles.get(code) ?? null) : null;

    for (const id of new Set(ids)) {
      const employee = byId.get(id);

      if (employee) {
        people.set(id, {
          firstName: employee.firstName ?? 'Unknown',
          lastName: employee.lastName ?? 'Employee',
          avatar: employee.avatarUrl ?? null,
          avatarUrl: employee.avatarUrl ?? null,
          jobTitle: titleOf(employee.jobTitleCode),
          email: employee.email ?? null,
          isEmployeeRecord: true,
          isTerminated: employee.status === EmployeeStatus.TERMINATED,
        });
        continue;
      }

      if (!isValidObjectId(id)) {
        continue;
      }

      const user = await this.userRepository.findUser(
        { _id: id },
        'firstName lastName email',
      );

      if (!user || !(await this.isAdminOf(organizationId, id))) {
        continue;
      }

      // An admin who is also on the payroll keeps their photo and job title.
      const record = byEmail.get(user.email?.toLowerCase());

      people.set(id, {
        firstName: user.firstName ?? 'Unknown',
        lastName: user.lastName ?? 'User',
        avatar: record?.avatarUrl ?? null,
        avatarUrl: record?.avatarUrl ?? null,
        jobTitle: titleOf(record?.jobTitleCode),
        email: user.email ?? null,
        isEmployeeRecord: false,
        isTerminated: false,
      });
    }

    return people;
  }

  private async isAdminOf(
    organizationId: string,
    userId: string,
  ): Promise<boolean> {
    if (await this.organizationRepository.isOwner(organizationId, userId)) {
      return true;
    }

    const assignments = await this.userRoleRepository.findByUserAndOrganization(
      userId,
      organizationId,
    );

    return assignments.length > 0;
  }
}
