import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AppResponse, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { OffboardingService } from './offboarding.service';
import { ResignExitRequestDto } from './dto/offboarding.dto';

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

  /**
   * An employee starts their own exit (resignation) with the same form an
   * admin uses: last working day, exit type and reason.
   */
  @Post('requests/resign')
  @Roles(...ESS_ROLES)
  @HttpCode(HttpStatus.CREATED)
  async resign(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: ResignExitRequestDto,
  ) {
    const data = await this.offboardingService.resign(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Resignation submitted successfully', 201, data);
  }
}
