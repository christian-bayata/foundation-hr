import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/entity/user.schema';
import { UserRepository } from '../auth/repository/user.repository';
import { ActivityLogRepository } from './activity-log.repository';
import { ActivityLog, ActivityLogSchema } from './activity-log.schema';
import { ActivityLogService } from './activity-log.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActivityLog.name, schema: ActivityLogSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ActivityLogRepository, ActivityLogService, UserRepository],
  exports: [ActivityLogRepository, ActivityLogService],
})
export class ActivityLogModule {}
