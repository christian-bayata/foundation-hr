import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { RequiresModule } from '../../../common/decorators/requires-module.decorator';
import { PermissionModule } from '../../generic/auth/enum/module.enum';
import { AppResponse, JoiValidationPipe, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { MssContext } from '../../../common/mss/mss-context';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { inviteIdParamSchema } from '../employee/dto/employee.schemas';
import { DashboardService } from './dashboard.service';
import { EmployeeActivitiesQueryDto } from './dto/dashboard.dto';

/** One employee's activity history: the same items the dashboard feed returns. */
@RequiresModule(PermissionModule.TALENT_MANAGEMENT)
@Controller('employees')
@UseGuards(JwtAuthGuard, RoleGuard)
export class EmployeeActivitiesController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('/:employeeId/activities/retrieve')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  async retrieveEmployeeActivities(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
    @Query() query: EmployeeActivitiesQueryDto,
  ) {
    await MssContext.assertEmployee(employeeId);
    const data = await this.dashboardService.getEmployeeActivities(
      user.organizationId!,
      employeeId,
      query,
    );

    return AppResponse.success(
      'Employee activities retrieved successfully',
      200,
      data,
    );
  }
}
