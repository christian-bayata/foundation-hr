import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { AppResponse } from '../../../common/response/app-response';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { RoleChangeDto, SalaryChangeDto } from './dto/employee-change.dto';
import { EmployeeChange } from './entity/employee-change.schema';
import {
  EmployeeChangeAction,
  EmployeeChangeType,
} from './enum/employee-change.enum';
import { isRealDate } from './employee-change.utility';
import { EmployeeChangeRepository } from './repository/employee-change.repository';
import { EmployeeRepository } from './repository/employee.repository';

@Injectable()
export class EmployeeChangeService {
  private readonly logger = new Logger(EmployeeChangeService.name);

  constructor(
    @Inject(EmployeeChangeRepository)
    private readonly changeRepository: EmployeeChangeRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly departmentRepository: OrganizationDepartmentRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
  ) {}

  /** Effective date of the employee's latest promotion, or null when never promoted. */
  lastPromotionDate(employeeId: string): Promise<string | null> {
    return this.changeRepository.latestPromotionDate(employeeId);
  }

  /**
   * @Responsibility: Move an employee to a new job title and department and log it
   * as a promotion or a role change.
   */
  async changeRole(
    organizationId: string,
    employeeId: string,
    dto: RoleChangeDto,
    user: ICurrentUser,
  ): Promise<void> {
    try {
      this.assertDate(dto.effectiveDate);
      const employee = await this.employeeOrFail(organizationId, employeeId);

      const [jobTitle, department] = await Promise.all([
        this.jobTitleRepository.findByCode(organizationId, dto.jobTitleCode),
        this.departmentRepository.findByCode(
          organizationId,
          dto.departmentCode,
        ),
      ]);
      if (!jobTitle) this.fail('That job title does not exist.');
      if (!department) this.fail('That department does not exist.');

      if (
        employee.jobTitleCode === dto.jobTitleCode &&
        employee.departmentCode === dto.departmentCode
      ) {
        this.fail(
          'The employee already has this job title and department. Choose a different one.',
        );
      }

      const from = await this.roleNames(
        organizationId,
        employee.jobTitleCode,
        employee.departmentCode,
      );
      const actor = await this.resolveActor(user);

      await this.employeeRepository.updateById(employeeId, {
        jobTitleCode: dto.jobTitleCode,
        departmentCode: dto.departmentCode,
      });

      const promoted = dto.isPromotion === true;
      await this.changeRepository.create({
        organizationId,
        employeeId,
        type: promoted
          ? EmployeeChangeType.PROMOTION
          : EmployeeChangeType.ROLE_CHANGE,
        action: promoted
          ? EmployeeChangeAction.PROMOTED
          : EmployeeChangeAction.CHANGED,
        from,
        to: { jobTitle: jobTitle!.name, department: department!.name },
        effectiveDate: dto.effectiveDate,
        reason: dto.reason?.trim() || null,
        actor,
      });
    } catch (error: any) {
      error.location = `EmployeeChangeService.${this.changeRole.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Save a new salary and log it as an increase or a decrease. */
  async changeSalary(
    organizationId: string,
    employeeId: string,
    dto: SalaryChangeDto,
    user: ICurrentUser,
  ): Promise<void> {
    try {
      this.assertDate(dto.effectiveDate);
      const employee = await this.employeeOrFail(organizationId, employeeId);

      const currency = dto.salaryCurrency ?? employee.salaryCurrency ?? null;
      const currencyChanged =
        dto.salaryCurrency !== undefined &&
        dto.salaryCurrency !== employee.salaryCurrency;
      if (employee.salary === dto.salary && !currencyChanged) {
        this.fail('The employee already earns this salary.');
      }

      const actor = await this.resolveActor(user);
      await this.employeeRepository.updateById(employeeId, {
        salary: dto.salary,
        ...(currencyChanged ? { salaryCurrency: dto.salaryCurrency } : {}),
      });

      await this.changeRepository.create({
        organizationId,
        employeeId,
        type: EmployeeChangeType.SALARY_CHANGE,
        action:
          dto.salary > (employee.salary ?? 0)
            ? EmployeeChangeAction.INCREASED
            : EmployeeChangeAction.DECREASED,
        from: {
          salary: employee.salary ?? null,
          ...(currencyChanged
            ? { salaryCurrency: employee.salaryCurrency ?? null }
            : {}),
        },
        to: { salary: dto.salary },
        salaryCurrency: currency,
        effectiveDate: dto.effectiveDate,
        reason: dto.reason?.trim() || null,
        actor,
      });
    } catch (error: any) {
      error.location = `EmployeeChangeService.${this.changeSalary.name} method`;
      AppResponse.error(error);
      throw error;
    }
  }

  /** Names for a job title and department code, falling back to the code itself. */
  private async roleNames(
    organizationId: string,
    jobTitleCode?: string | null,
    departmentCode?: string | null,
  ): Promise<{ jobTitle: string | null; department: string | null }> {
    const [jobTitle, department] = await Promise.all([
      jobTitleCode
        ? this.jobTitleRepository.findByCode(organizationId, jobTitleCode)
        : null,
      departmentCode
        ? this.departmentRepository.findByCode(organizationId, departmentCode)
        : null,
    ]);
    return {
      jobTitle: jobTitle?.name ?? jobTitleCode ?? null,
      department: department?.name ?? departmentCode ?? null,
    };
  }

  private async resolveActor(
    user: ICurrentUser,
  ): Promise<EmployeeChange['actor']> {
    try {
      if (user.adminUserId || !user.employeeId) {
        const id = user.adminUserId ?? user.userId;
        const admin = await this.userRepository.findUser(
          { _id: id },
          'firstName lastName',
        );
        return {
          userId: id,
          name:
            [admin?.firstName, admin?.lastName].filter(Boolean).join(' ') ||
            user.email ||
            'Unknown user',
        };
      }
      const employee = await this.employeeRepository.findById(user.employeeId);
      return {
        userId: user.employeeId,
        name:
          [employee?.firstName, employee?.lastName].filter(Boolean).join(' ') ||
          user.email ||
          'Unknown user',
      };
    } catch {
      return {
        userId: user.adminUserId ?? user.userId,
        name: user.email || 'Unknown user',
      };
    }
  }

  private async employeeOrFail(organizationId: string, employeeId: string) {
    const employee = isValidObjectId(employeeId)
      ? await this.employeeRepository.findOne({ _id: employeeId })
      : null;
    if (!employee || employee.organizationId !== organizationId) {
      AppResponse.error({
        message: 'Employee not found',
        status: HttpStatus.NOT_FOUND,
      });
    }
    return employee!;
  }

  private assertDate(value: string) {
    if (!isRealDate(value)) {
      this.fail('Effective date must be a real date in YYYY-MM-DD format.');
    }
  }

  private fail(message: string): never {
    return AppResponse.error({ message, status: HttpStatus.BAD_REQUEST });
  }
}
