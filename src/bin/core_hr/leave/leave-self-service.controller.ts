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
import {
  CancelLeaveRequestDto,
  CreateLeaveRequestDto,
  ListMyLeaveRequestsQueryDto,
  MyLeaveSummaryQueryDto,
  RetrieveLeaveRequestDto,
  UpdateLeaveRequestDto,
} from './dto/leave.dto';
import { LeaveService } from './leave.service';

const ESS_ROLES = [
  SystemRole.EMPLOYEE,
  SystemRole.HR_ADMIN,
  SystemRole.COMPANY_OWNER,
];

@Controller('leave')
@UseGuards(JwtAuthGuard, RoleGuard)
export class LeaveSelfServiceController {
  constructor(private readonly leaveService: LeaveService) {}

  @Post('requests/add')
  @Roles(...ESS_ROLES)
  async createRequest(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: CreateLeaveRequestDto,
  ) {
    const data = await this.leaveService.createRequest(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success(
      'Leave request submitted successfully',
      201,
      data,
    );
  }

  @Get('requests/your/retrieve/all')
  @Roles(...ESS_ROLES)
  async retrieveMyRequests(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListMyLeaveRequestsQueryDto,
  ) {
    const data = await this.leaveService.listMyRequests(
      user.organizationId!,
      user,
      query,
    );
    return AppResponse.success(
      'Leave requests retrieved successfully',
      200,
      data,
    );
  }

  @Get('requests/your/retrieve/single')
  @Roles(...ESS_ROLES)
  async retrieveMyRequest(
    @CurrentUser() user: ICurrentUser,
    @Query() dto: RetrieveLeaveRequestDto,
  ) {
    const data = await this.leaveService.retrieveMyRequest(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success(
      'Leave request retrieved successfully',
      200,
      data,
    );
  }

  @Patch('requests/update')
  @Roles(...ESS_ROLES)
  @HttpCode(HttpStatus.OK)
  async updateRequest(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: UpdateLeaveRequestDto,
  ) {
    const data = await this.leaveService.updateMyRequest(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Leave request updated successfully', 200, data);
  }

  @Patch('requests/cancel')
  @Roles(...ESS_ROLES)
  @HttpCode(HttpStatus.OK)
  async cancelRequest(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: CancelLeaveRequestDto,
  ) {
    const data = await this.leaveService.cancelMyRequest(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Leave request cancelled successfully', 200, data);
  }

  @Get('categories/retrieve/all')
  @Roles(...ESS_ROLES)
  async retrieveLeaveCategories(@CurrentUser() user: ICurrentUser) {
    const data = await this.leaveService.listLeaveCategories(
      user.organizationId!,
    );
    return AppResponse.success(
      'Leave categories retrieved successfully',
      200,
      data,
    );
  }

  @Get('settings/retrieve')
  @Roles(...ESS_ROLES)
  async retrieveLeaveSettings(@CurrentUser() user: ICurrentUser) {
    const data = await this.leaveService.getMyLeaveSettings(
      user.organizationId!,
    );
    return AppResponse.success(
      'Leave settings retrieved successfully',
      200,
      data,
    );
  }

  @Get('summary/your/retrieve')
  @Roles(...ESS_ROLES)
  async retrieveMySummary(
    @CurrentUser() user: ICurrentUser,
    @Query() query: MyLeaveSummaryQueryDto,
  ) {
    const data = await this.leaveService.getMySummary(
      user.organizationId!,
      user,
      query,
    );
    return AppResponse.success('Leave summary retrieved successfully', 200, data);
  }
}
