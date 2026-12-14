import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventModule } from '../../../event/event.module';
import { Notification, NotificationSchema } from './entity/notification.schema';
import {
  NotificationDelivery,
  NotificationDeliverySchema,
} from './entity/notification-delivery.schema';
import { Role, RoleSchema } from '../setting/access-control/entity/role.schema';
import {
  UserRole,
  UserRoleSchema,
} from '../setting/access-control/entity/user-role.schema';
import {
  Organization,
  OrganizationSchema,
} from '../../core_hr/organization/entity/organization.schema';
import { User, UserSchema } from '../auth/entity/user.schema';
import { RoleRepository } from '../setting/access-control/repository/role.repository';
import { UserRoleRepository } from '../setting/access-control/repository/user-role.repository';
import { OrganizationRepository } from '../../core_hr/organization/repository/organization.repository';
import { UserRepository } from '../auth/repository/user.repository';
import { NotificationRepository } from './repository/notification.repository';
import { NotificationDeliveryRepository } from './repository/notification-delivery.repository';
import { NotificationService } from './notification.service';
import { NotificationPreferenceService } from './notification-preference.service';
import { NotificationController } from './notification.controller';
import { AdminNotificationController } from './admin-notification.controller';

import {
  Employee,
  EmployeeSchema,
} from '../../core_hr/employee/entity/employee.schema';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: NotificationDelivery.name, schema: NotificationDeliverySchema },
      { name: Role.name, schema: RoleSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: Organization.name, schema: OrganizationSchema },
      { name: User.name, schema: UserSchema },
      { name: Employee.name, schema: EmployeeSchema },
    ]),
    EventModule,
  ],
  controllers: [NotificationController, AdminNotificationController],
  providers: [
    NotificationService,
    NotificationPreferenceService,
    NotificationRepository,
    NotificationDeliveryRepository,
    RoleRepository,
    UserRoleRepository,
    OrganizationRepository,
    UserRepository,
    EmployeeRepository,
  ],
  exports: [NotificationService, NotificationPreferenceService],
})
export class NotificationModule {}
