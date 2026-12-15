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
    MongooseModule.forFeature([
      { name: ExitTracking.name, schema: ExitTrackingSchema },
      { name: UserRole.name, schema: UserRoleSchema },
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
    ExitTrackingRepository,
    UserRoleRepository,
    OrganizationRepository,
    OrganizationDepartmentRepository,
  ],
  exports: [OffboardingService],
})
export class OffboardingModule {}
