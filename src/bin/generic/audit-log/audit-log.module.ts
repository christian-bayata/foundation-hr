import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { AuditLog, AuditLogSchema } from './audit-log.schema';
import { AuditLogController, AuditLogViewGuard } from './audit-log.controller';
import { AuditLogMiddleware } from './audit-log.middleware';
import { AuditLogService } from './audit-log.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }]),
    JwtModule.register({}),
  ],
  controllers: [AuditLogController],
  providers: [AuditLogService, AuditLogViewGuard],
  exports: [AuditLogService],
})
export class AuditLogModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuditLogMiddleware).forRoutes('*');
  }
}
