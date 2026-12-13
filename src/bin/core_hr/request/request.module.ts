import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmployeeModule } from '../employee/employee.module';
import { OrganizationModule } from '../organization/organization.module';
import { SettingModule } from '../../generic/setting/setting.module';
import { NotificationModule } from '../../generic/notification/notification.module';
import {
  EmployeeRequest,
  EmployeeRequestSchema,
} from './entity/request.schema';
import {
  ApprovalRoute,
  ApprovalRouteSchema,
  RequestActivity,
  RequestActivitySchema,
  RequestCounter,
  RequestCounterSchema,
  RequestDocument,
  RequestDocumentSchema,
  RequestSettings,
  RequestSettingsSchema,
  RequestTypeConfig,
  RequestTypeConfigSchema,
  RequestViewLog,
  RequestViewLogSchema,
} from './entity/request-flow.schema';
import {
  RequestsController,
  RequestsSelfServiceController,
} from './requests.controller';
import { RequestsService } from './requests.service';
import { RequestRecordRepository } from './repository/request-record.repository';
import {
  RequestRecord,
  RequestRecordSchema,
} from './entity/request-record.schema';
import { EmailModule } from '../../../email/email.module';
import { RequestFlowSettingsController } from './request-flow-settings.controller';
import { RequestService } from './request.service';
import { RequestFlowService } from './request-flow.service';
import { RequestRepository } from './repository/request.repository';
import {
  ApprovalRouteRepository,
  RequestActivityRepository,
  RequestCounterRepository,
  RequestDocumentRepository,
  RequestSettingsRepository,
  RequestTypeConfigRepository,
  RequestViewLogRepository,
} from './repository/request-flow.repository';
import { RequestFormValidatorService } from './form/request-form-validator.service';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { User, UserSchema } from '../../generic/auth/entity/user.schema';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import {
  UserRole,
  UserRoleSchema,
} from '../../generic/setting/access-control/entity/user-role.schema';

import { RequestLetterService } from './request-letter.service';
import { RequestApprovalService } from './request-approval.service';
import { RequestDefaultsService } from './request-defaults.service';
import { RoleRepository } from '../../generic/setting/access-control/repository/role.repository';
import {
  Role,
  RoleSchema,
} from '../../generic/setting/access-control/entity/role.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EmployeeRequest.name, schema: EmployeeRequestSchema },
      { name: ApprovalRoute.name, schema: ApprovalRouteSchema },
      { name: RequestActivity.name, schema: RequestActivitySchema },
      { name: RequestDocument.name, schema: RequestDocumentSchema },
      { name: RequestViewLog.name, schema: RequestViewLogSchema },
      { name: RequestTypeConfig.name, schema: RequestTypeConfigSchema },
      { name: RequestSettings.name, schema: RequestSettingsSchema },
      { name: RequestCounter.name, schema: RequestCounterSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: User.name, schema: UserSchema },
      { name: Role.name, schema: RoleSchema },
      { name: RequestRecord.name, schema: RequestRecordSchema },
    ]),
    EmployeeModule,
    OrganizationModule,
    SettingModule,
    NotificationModule,
    EmailModule,
  ],
  controllers: [
    RequestsController,
    RequestsSelfServiceController,
    RequestFlowSettingsController,
  ],
  providers: [
    RequestService,
    RequestFlowService,
    RequestRepository,
    ApprovalRouteRepository,
    RequestActivityRepository,
    RequestDocumentRepository,
    RequestViewLogRepository,
    RequestTypeConfigRepository,
    RequestSettingsRepository,
    RequestCounterRepository,
    UserRoleRepository,
    UserRepository,
    RequestFormValidatorService,
    RequestLetterService,
    RoleRepository,
    RequestApprovalService,
    RequestDefaultsService,
    RequestsService,
    RequestRecordRepository,
  ],
  exports: [RequestService, RequestFlowService, RequestRepository],
})
export class RequestModule {}
