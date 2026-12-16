import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MssScopeMiddleware } from './common/mss/mss-scope.middleware';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnalyticsModule } from './bin/core_hr/analytics/analytics.module';
import { AuthModule } from './bin/generic/auth/auth.module';
import { AccountModule } from './bin/generic/account/account.module';
import { AuditLogModule } from './bin/generic/audit-log/audit-log.module';
import { CalendarModule } from './bin/generic/calendar/calendar.module';
import { DashboardModule } from './bin/core_hr/dashboard/dashboard.module';
import { EmployeeModule } from './bin/core_hr/employee/employee.module';
import { LeaveModule } from './bin/core_hr/leave/leave.module';
import { NotificationModule } from './bin/generic/notification/notification.module';
import { OffboardingModule } from './bin/core_hr/offboarding/offboarding.module';
import { OnboardingModule } from './bin/core_hr/onboarding/onboarding.module';
import { RequestModule } from './bin/core_hr/request/request.module';
import { SettingModule } from './bin/generic/setting/setting.module';
import { FileUploadModule } from './file-upload/file-upload.module';
import { EventModule } from './event/event.module';
import { HttpExceptionFilter } from './common';
import { GoalSettingModule } from './bin/performance_mgt/goal-setting/goal-settings.module';
import { AppraisalModule } from './bin/performance_mgt/appraisal/appraisal.module';
import { CalibrationModule } from './bin/performance_mgt/calibration/calibration.module';
import { FeedbackModule } from './bin/performance_mgt/360-feedback/360-feedback.module';

// export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    AnalyticsModule,
    AuthModule,
    AccountModule,
    AuditLogModule,
    CalendarModule,
    DashboardModule,
    EmployeeModule,
    EventModule,
    LeaveModule,
    NotificationModule,
    OffboardingModule,
    OnboardingModule,
    GoalSettingModule,
    AppraisalModule,
    CalibrationModule,
    FeedbackModule,
    RequestModule,
    SettingModule,
    FileUploadModule,
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => ({
        uri: config.get<string>('DATABASE_URL'),
      }),
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // { provide: APP_GUARD, useClass: RoleGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MssScopeMiddleware).forRoutes('*');
  }
}
