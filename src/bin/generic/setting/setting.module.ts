import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Role, RoleSchema } from './access-control/entity/role.schema';
import {
  UserRole,
  UserRoleSchema,
} from './access-control/entity/user-role.schema';
import { SettingController } from './setting.controller';
import { SettingService } from './setting.service';
import { SettingsDomainAccessControlService } from './domain/settings.domain.access-control.service';
import { SettingsDomainOrganisationService } from './domain/settings.domain.organisation.service';
import { OrganisationController } from './organisation/organisation.controller';
import { NotificationsController } from './notifications/notifications.controller';
import { EmployeeProfilesController } from './employee-profiles/employee-profiles.controller';
import { OnboardingController } from './onboarding/onboarding.controller';
import { RequestManagementController } from './request-management/request-management.controller';
import { LeaveManagementController } from './leave-management/leave-management.controller';
import { OffboardingController } from './offboarding/offboarding.controller';
import { RoleRepository } from './access-control/repository/role.repository';
import { HeadOfDepartmentService } from './access-control/head-of-department.service';
import { RoleUpgradeService } from './access-control/role-upgrade.service';
import { UserRoleRepository } from './access-control/repository/user-role.repository';
import { InviteeUserRepository } from './access-control/repository/invitee-user.repository';
import { Invoice, InvoiceSchema } from './organisation/entity/invoice.schema';
import { InvoiceRepository } from './organisation/repository/invoice.repository';
import {
  OrganizationPolicy,
  OrganizationPolicySchema,
} from './organisation/entity/organization-policy.schema';
import { OrganizationPolicyRepository } from './organisation/repository/organization-policy.repository';
import { EmailModule } from '../../../email/email.module';
import { OrganizationModule } from '../../core_hr/organization/organization.module';
import { EmployeeModule } from '../../core_hr/employee/employee.module';
import { FileUploadModule } from '../../../file-upload/file-upload.module';
import { User, UserSchema } from '../auth/entity/user.schema';
import { AuthUtility } from '../auth/auth.utility';
import { JobTitleRepository } from '../../core_hr/organization/repository/job-title.repository';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import {
  JobTitle,
  JobTitleSchema,
} from '../../core_hr/organization/entity/job-title.schema';
import {
  Employee,
  EmployeeSchema,
} from '../../core_hr/employee/entity/employee.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Role.name, schema: RoleSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: User.name, schema: UserSchema },
      { name: Invoice.name, schema: InvoiceSchema },
      { name: OrganizationPolicy.name, schema: OrganizationPolicySchema },
      { name: JobTitle.name, schema: JobTitleSchema },
      { name: Employee.name, schema: EmployeeSchema },
    ]),
    EmailModule,
    OrganizationModule,
    forwardRef(() => EmployeeModule),
    FileUploadModule,
  ],
  controllers: [
    SettingController,
    OrganisationController,
    NotificationsController,
    EmployeeProfilesController,
    OnboardingController,
    RequestManagementController,
    LeaveManagementController,
    OffboardingController,
  ],
  providers: [
    SettingService,
    SettingsDomainAccessControlService,
    SettingsDomainOrganisationService,
    HeadOfDepartmentService,
    RoleUpgradeService,
    RoleRepository,
    UserRoleRepository,
    InviteeUserRepository,
    InvoiceRepository,
    JobTitleRepository,
    EmployeeRepository,
    AuthUtility,
    JobTitleRepository,
    OrganizationPolicyRepository,
    EmployeeRepository,
  ],
  exports: [
    HeadOfDepartmentService,
    SettingService,
    SettingsDomainAccessControlService,
    SettingsDomainOrganisationService,
  ],
})
export class SettingModule {}
