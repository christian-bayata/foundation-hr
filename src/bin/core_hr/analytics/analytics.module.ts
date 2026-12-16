import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmployeeModule } from '../employee/employee.module';
import {
  LeaveBalance,
  LeaveBalanceSchema,
} from '../leave/entity/leave-balance.schema';
import {
  LeaveRequest,
  LeaveRequestSchema,
} from '../leave/entity/leave-request.schema';
import { LeaveBalanceRepository } from '../leave/repository/leave-balance.repository';
import {
  LeaveCarryoverRecord,
  LeaveCarryoverRecordSchema,
} from '../leave/entity/leave-carryover.schema';
import { LeaveCarryoverRepository } from '../leave/repository/leave-carryover.repository';
import { LeaveCarryoverService } from '../leave/leave-carryover.service';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import {
  ExitTracking,
  ExitTrackingSchema,
} from '../offboarding/entity/exit-tracking.schema';
import { ExitTrackingRepository } from '../offboarding/repository/exit-tracking.repository';
import { OrganizationModule } from '../organization/organization.module';
import {
  EmployeeRequest,
  EmployeeRequestSchema,
} from '../request/entity/request.schema';
import { RequestRepository } from '../request/repository/request.repository';
import {
  UserRole,
  UserRoleSchema,
} from '../../generic/setting/access-control/entity/user-role.schema';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import { SettingModule } from '../../generic/setting/setting.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      { name: LeaveBalance.name, schema: LeaveBalanceSchema },
      { name: LeaveCarryoverRecord.name, schema: LeaveCarryoverRecordSchema },
      { name: EmployeeRequest.name, schema: EmployeeRequestSchema },
      { name: ExitTracking.name, schema: ExitTrackingSchema },
      { name: UserRole.name, schema: UserRoleSchema },
    ]),
    EmployeeModule,
    OrganizationModule,
    SettingModule,
  ],
  controllers: [AnalyticsController],
  providers: [
    AnalyticsService,
    LeaveRequestRepository,
    LeaveBalanceRepository,
    LeaveCarryoverRepository,
    LeaveCarryoverService,
    RequestRepository,
    ExitTrackingRepository,
    UserRoleRepository,
  ],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
