import { Controller, Get, UseGuards } from '@nestjs/common';
import { AppResponse, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { OffboardingService } from './offboarding.service';

const ESS_ROLES = [
  SystemRole.EMPLOYEE,
  SystemRole.HR_ADMIN,
  SystemRole.COMPANY_OWNER,
];

@Controller('offboarding')
@UseGuards(JwtAuthGuard, RoleGuard)
export class OffboardingSelfServiceController {
  constructor(private readonly offboardingService: OffboardingService) {}

  @Get('settings/retrieve')
  @Roles(...ESS_ROLES)
  async retrieveSettings(@CurrentUser() user: ICurrentUser) {
    const data = await this.offboardingService.getMyOffboardingSettings(
      user.organizationId!,
    );
    return AppResponse.success(
      'Off-boarding settings retrieved successfully',
      200,
      data,
    );
  }
}
