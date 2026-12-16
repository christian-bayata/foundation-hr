import { Module } from '@nestjs/common';
import { ActivityLogModule } from '../../generic/activity-log/activity-log.module';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModule } from '../../../email/email.module';
import { EmployeeModule } from '../employee/employee.module';
import { RequestModule } from '../request/request.module';
import { SettingModule } from '../../generic/setting/setting.module';
import { NotificationModule } from '../../generic/notification/notification.module';
import {
  ExitTracking,
  ExitTrackingSchema,
} from './entity/exit-tracking.schema';
import { OffboardingController } from './offboarding.controller';
import { OffboardingSelfServiceController } from './offboarding-self-service.controller';
import { OffboardingService } from './offboarding.service';
import { DataRetentionService } from './data-retention.service';
import { FileUploadModule } from '../../../file-upload/file-upload.module';
import { Employee, EmployeeSchema } from '../employee/entity/employee.schema';
import {
  EmployeeRequest,
  EmployeeRequestSchema,
} from '../request/entity/request.schema';
import { User, UserSchema } from '../../generic/auth/entity/user.schema';
import { ExitTrackingRepository } from './repository/exit-tracking.repository';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import {
  UserRole,
  UserRoleSchema,
} from '../../generic/setting/access-control/entity/user-role.schema';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import {
  OrganizationDepartment,
  OrganizationDepartmentSchema,
} from '../organization/entity/organization-department.schema';
import {
  Organization,
  OrganizationSchema,
} from '../organization/entity/organization.schema';

@Module({
  imports: [
    FileUploadModule,
    MongooseModule.forFeature([
      { name: ExitTracking.name, schema: ExitTrackingSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: Employee.name, schema: EmployeeSchema },
      { name: EmployeeRequest.name, schema: EmployeeRequestSchema },
      { name: User.name, schema: UserSchema },
      { name: Organization.name, schema: OrganizationSchema },
      {
        name: OrganizationDepartment.name,
        schema: OrganizationDepartmentSchema,
      },
    ]),
    RequestModule,
    ActivityLogModule,
    EmployeeModule,
    SettingModule,
    NotificationModule,
    EmailModule,
  ],
  controllers: [OffboardingController, OffboardingSelfServiceController],
  providers: [
    OffboardingService,
    DataRetentionService,
    ExitTrackingRepository,
    UserRoleRepository,
    OrganizationRepository,
    OrganizationDepartmentRepository,
  ],
  exports: [OffboardingService],
})
export class OffboardingModule {}
