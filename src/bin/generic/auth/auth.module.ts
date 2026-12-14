import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { UserRepository } from './repository/user.repository';
import { User, UserSchema } from './entity/user.schema';
import { AuthUtility } from './auth.utility';
import { EmailModule } from '../../../email/email.module';
import { OrganizationModule } from '../../core_hr/organization/organization.module';
import { SettingModule } from '../setting/setting.module';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import {
  Employee,
  EmployeeSchema,
} from '../../core_hr/employee/entity/employee.schema';
import { EmployeeModule } from '../../core_hr/employee/employee.module';
import { LeaveModule } from '../../core_hr/leave/leave.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    ConfigModule,
    JwtModule.register({ global: true }),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Employee.name, schema: EmployeeSchema },
    ]),
    EmailModule,
    OrganizationModule,
    SettingModule,
    LeaveModule,
    EmployeeModule,
    NotificationModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    UserRepository,
    AuthUtility,
    EmployeeRepository,
  ],
  exports: [AuthService, TokenService, AuthUtility],
})
export class AuthModule {}
