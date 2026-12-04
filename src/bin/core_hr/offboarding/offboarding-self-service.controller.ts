import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AppResponse, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { OffboardingService } from './offboarding.service';
import {
  ListYourExitRequestQueryDto,
  ResignExitRequestDto,
  RetrieveExitRequestDto,
  UpdateExitDocumentDto,
} from './dto/offboarding.dto';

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
   * The signed-in employee's own exit requests (resignations and exits an
   * admin started for them).
   */
  @Get('requests/your/retrieve/all')
  @Roles(...ESS_ROLES)
  async retrieveYourRequests(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListYourExitRequestQueryDto,
  ) {
    const data = await this.offboardingService.listYourRequests(
      user.organizationId!,
      user,
      query,
    );
    return AppResponse.success(
      'Exit requests retrieved successfully',
      200,
      data,
    );
  }

  /**
   * Details of one of the signed-in employee's own exit requests.
   */
  @Get('requests/your/retrieve/single')
  @Roles(...ESS_ROLES)
  async retrieveYourRequest(
    @CurrentUser() user: ICurrentUser,
    @Query() dto: RetrieveExitRequestDto,
  ) {
    const data = await this.offboardingService.retrieveYourRequest(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success(
      'Exit request retrieved successfully',
      200,
      data,
    );
  }

  /**
   * The signed-in employee updates a document on their own exit: uploads the
   * signed copy, marks it signed or done. Same body as the admin endpoint.
   */
  @Patch('requests/your/document/update')
  @Roles(...ESS_ROLES)
  @HttpCode(HttpStatus.OK)
  async updateYourDocument(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: UpdateExitDocumentDto,
  ) {
    const data = await this.offboardingService.updateYourDocument(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success(
      'Exit document updated successfully',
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
