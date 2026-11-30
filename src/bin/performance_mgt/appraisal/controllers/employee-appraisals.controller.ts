import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../common';
import type { CurrentUser as ICurrentUser } from '../../../../common';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { RequiresSystemSettings } from '../../../../common/decorators/requires-system-settings.decorator';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../../common/guards/role.guard';
import { SystemRole } from '../../../generic/auth/enum/role.enum';
import { AppraisalsService } from '../services/appraisals.service';
import { ListMyAppraisalsQueryDto } from '../dto/list-my-appraisals-query.dto';

@Controller('performance-management/appraisals/my')
@UseGuards(JwtAuthGuard, RoleGuard)
@RequiresSystemSettings()
export class EmployeeAppraisalsController {
  constructor(private readonly appraisalsService: AppraisalsService) {}

  @Get('all')
  @Roles(SystemRole.EMPLOYEE)
  async listMyAppraisals(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListMyAppraisalsQueryDto,
  ) {
    return this.appraisalsService.listMyAppraisals(
      user.organizationId!,
      user,
      query,
    );
  }

  @Get('summary/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMySummary(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListMyAppraisalsQueryDto,
  ) {
    return this.appraisalsService.getMySummary(
      user.organizationId!,
      user,
      query,
    );
  }

  @Get('options/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyOptions(@CurrentUser() user: ICurrentUser) {
    return this.appraisalsService.getMyOptions(user.organizationId!);
  }

  @Get('retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyAppraisal(
    @CurrentUser() user: ICurrentUser,
    @Query('appraisalId') appraisalId: string,
  ) {
    return this.appraisalsService.getMyAppraisal(
      user.organizationId!,
      user,
      appraisalId,
    );
  }

  @Get('scorecard/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyScorecard(
    @CurrentUser() user: ICurrentUser,
    @Query('appraisalId') appraisalId: string,
  ) {
    return this.appraisalsService.getMyScorecard(
      user.organizationId!,
      user,
      appraisalId,
    );
  }

  @Get('behavioural-assessment/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyBehavioural(
    @CurrentUser() user: ICurrentUser,
    @Query('appraisalId') appraisalId: string,
  ) {
    return this.appraisalsService.getMyBehavioural(
      user.organizationId!,
      user,
      appraisalId,
    );
  }

  @Get('reviews/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyReviews(
    @CurrentUser() user: ICurrentUser,
    @Query('appraisalId') appraisalId: string,
  ) {
    return this.appraisalsService.getMyReviews(
      user.organizationId!,
      user,
      appraisalId,
    );
  }

  @Get('history/retrieve')
  @Roles(SystemRole.EMPLOYEE)
  async getMyHistory(@CurrentUser() user: ICurrentUser) {
    return this.appraisalsService.getMyHistory(
      user.organizationId!,
      user,
    );
  }
}
