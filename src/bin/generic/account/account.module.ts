import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthModule } from '../auth/auth.module';
import { EmployeeModule } from '../../core_hr/employee/employee.module';
import { FileUploadModule } from '../../../file-upload/file-upload.module';
import { NotificationModule } from '../notification/notification.module';
import { User, UserSchema } from '../auth/entity/user.schema';
import { UserRepository } from '../auth/repository/user.repository';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    AuthModule,
    EmployeeModule,
    FileUploadModule,
    NotificationModule,
  ],
  controllers: [AccountController],
  providers: [AccountService, UserRepository],
})
export class AccountModule {}
