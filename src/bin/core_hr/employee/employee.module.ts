import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModule } from '../../../email/email.module';
import { NotificationModule } from '../../generic/notification/notification.module';
import { SettingModule } from '../../generic/setting/setting.module';
import { AuditLogModule } from '../../generic/audit-log/audit-log.module';
import { EmployeeController } from './employee.controller';
import { EmployeeService } from './employee.service';
import { EmployeeRepository } from './repository/employee.repository';
import { Employee, EmployeeSchema } from './entity/employee.schema';
import { EmployeeChangeService } from './employee-change.service';
import {
  EmployeeChange,
  EmployeeChangeSchema,
} from './entity/employee-change.schema';
import { EmployeeChangeRepository } from './repository/employee-change.repository';
import { EmployeeUtility } from './repository/employee.utility';
import {
  Organization,
  OrganizationSchema,
} from '../organization/entity/organization.schema';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { User, UserSchema } from '../../generic/auth/entity/user.schema';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import {
  Role,
  RoleSchema,
} from '../../generic/setting/access-control/entity/role.schema';
import {
  UserRole,
  UserRoleSchema,
} from '../../generic/setting/access-control/entity/user-role.schema';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import {
  JobTitle,
  JobTitleSchema,
} from '../organization/entity/job-title.schema';
import {
  OrganizationDepartment,
  OrganizationDepartmentSchema,
} from '../organization/entity/organization-department.schema';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';

import {
  LeaveRequest,
  LeaveRequestSchema,
} from '../leave/entity/leave-request.schema';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Employee.name, schema: EmployeeSchema },
      { name: EmployeeChange.name, schema: EmployeeChangeSchema },
      { name: Organization.name, schema: OrganizationSchema },
      { name: User.name, schema: UserSchema },
      { name: JobTitle.name, schema: JobTitleSchema },
      {
        name: OrganizationDepartment.name,
        schema: OrganizationDepartmentSchema,
      },
      { name: Role.name, schema: RoleSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
    ]),
    EmailModule,
    NotificationModule,
    AuditLogModule,
    forwardRef(() => SettingModule),
  ],
  controllers: [EmployeeController],
  providers: [
    EmployeeService,
    EmployeeRepository,
    EmployeeUtility,
    EmployeeChangeService,
    EmployeeChangeRepository,
    OrganizationRepository,
    UserRepository,
    UserRoleRepository,
    JobTitleRepository,
    OrganizationDepartmentRepository,
    LeaveRequestRepository,
  ],
  exports: [
    EmployeeService,
    EmployeeRepository,
    EmployeeChangeService,
    EmployeeChangeRepository,
  ],
})
export class EmployeeModule {}
