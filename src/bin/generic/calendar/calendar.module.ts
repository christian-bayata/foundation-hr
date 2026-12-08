import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmployeeModule } from '../../core_hr/employee/employee.module';
import {
  CalendarEvent,
  CalendarEventSchema,
} from './entity/calendar-event.schema';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { CalendarEventRepository } from './repository/calendar-event.repository';
import {
  UserRole,
  UserRoleSchema,
} from '../setting/access-control/entity/user-role.schema';
import { UserRoleRepository } from '../setting/access-control/repository/user-role.repository';
import {
  Organization,
  OrganizationSchema,
} from '../../core_hr/organization/entity/organization.schema';
import { OrganizationRepository } from '../../core_hr/organization/repository/organization.repository';
import { UserRepository } from '../auth/repository/user.repository';
import { User, UserSchema } from '../auth/entity/user.schema';
import {
  JobTitle,
  JobTitleSchema,
} from '../../core_hr/organization/entity/job-title.schema';
import { JobTitleRepository } from '../../core_hr/organization/repository/job-title.repository';
import { EmailModule } from '../../../email/email.module';
import { NotificationModule } from '../notification/notification.module';
import { CalendarDirectoryService } from './calendar-directory.service';
import { CalendarReminderService } from './calendar-reminder.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CalendarEvent.name, schema: CalendarEventSchema },
      { name: UserRole.name, schema: UserRoleSchema },
      { name: Organization.name, schema: OrganizationSchema },
      { name: User.name, schema: UserSchema },
      { name: JobTitle.name, schema: JobTitleSchema },
    ]),
    EmployeeModule,
    EmailModule,
    NotificationModule,
  ],
  controllers: [CalendarController],
  providers: [
    CalendarService,
    CalendarEventRepository,
    UserRoleRepository,
    OrganizationRepository,
    UserRepository,
    JobTitleRepository,
    CalendarDirectoryService,
    CalendarReminderService,
  ],
  exports: [CalendarService],
})
export class CalendarModule {}
