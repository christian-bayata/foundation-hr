import {
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import { AuditLogService } from './audit-log.service';
import type { ListAuditLogQuery } from './audit-log.service';

@Injectable()
export class AuditLogViewGuard implements CanActivate {
  constructor(private readonly auditLogService: AuditLogService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user: ICurrentUser | undefined = context
      .switchToHttp()
      .getRequest().user;

    if (
      !user?.adminUserId ||
      !user.organizationId ||
      !(await this.auditLogService.canView(user.adminUserId, user.organizationId))
    ) {
      throw new ForbiddenException(
        'You do not have permission to view the audit log.',
      );
    }
    return true;
  }
}

@Controller('setting/access-control/audit-log')
@UseGuards(JwtAuthGuard, AuditLogViewGuard)
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get('retrieve')
  async retrieve(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListAuditLogQuery,
  ) {
    const data = await this.auditLogService.list(user.organizationId!, query);
    return AppResponse.success('Audit logs retrieved successfully', 200, data);
  }
}
