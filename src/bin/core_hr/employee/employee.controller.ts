import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { RequiresModule } from '../../../common/decorators/requires-module.decorator';
import { PermissionModule } from '../../generic/auth/enum/module.enum';
import { Throttle } from '@nestjs/throttler';
import { AppResponse, JoiValidationPipe, Public, Roles } from '../../../common';
import { RoleGuard } from '../../../common/guards/role.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { CurrentUser as ICurrentUser, IRequest } from '../../../common';
import { EmployeeService } from './employee.service';
import { EmployeeChangeService } from './employee-change.service';
import {
  EmployeeActivitiesQueryDto,
  RoleChangeDto,
  SalaryChangeDto,
} from './dto/employee-change.dto';
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
} from './dto/create-employee.dto';
import {
  OnboardingBasicInformationDto,
  OnboardingDocumentsDto,
} from './dto/onboarding-basic-info.dto';
import { OnboardingContactsDto } from './dto/onboarding-contacts.dto';
import { OnboardingFinanceInformationDto } from './dto/onboarding-finance.dto';
import {
  EmployeeAcceptInviteDto,
  InviteEmployeesDto,
} from './dto/invite-employees.dto';
import { EmployeeSetPasswordDto } from './dto/set-password.dto';
import { setPasswordSchema } from './dto/set-password.schema';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
} from './dto/create-employee.schema';
import {
  onboardingBasicInformationSchema,
  onboardingDocumentsSchema,
} from './dto/onboarding-basic-info.schema';
import { onboardingContactsSchema } from './dto/onboarding-contacts.schema';
import { onboardingFinanceInformationSchema } from './dto/onboarding-finance.schema';
import {
  inviteEmployeesSchema,
  inviteIdParamSchema,
  listEmployeeQuerySchema,
} from './dto/employee.schemas';
import { ListEmployeesQueryDto } from './dto/list-employees.dto';
import { MssContext } from '../../../common/mss/mss-context';
import { SystemRole } from '../../generic/auth/enum/role.enum';

@RequiresModule(PermissionModule.TALENT_MANAGEMENT)
@Controller('employees')
@UseGuards(JwtAuthGuard, RoleGuard)
export class EmployeeController {
  constructor(
    private readonly employeeService: EmployeeService,
    private readonly employeeChangeService: EmployeeChangeService,
  ) {}

  @Post('/create')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @UsePipes(new JoiValidationPipe(createEmployeeSchema))
  async createEmployee(
    @Req() req: IRequest,
    @Body() createEmployeeDto: CreateEmployeeDto,
  ) {
    createEmployeeDto.req = req;
    await this.scopeSupervisor(createEmployeeDto, true);
    const data = await this.employeeService.createEmployee(createEmployeeDto);

    return AppResponse.success(
      'Employee draft created successfully',
      201,
      data,
    );
  }

  @Get('/retrieve/all')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  // @UsePipes(new JoiValidationPipe(listEmployeeQuerySchema))
  async listEmployees(
    @Req() req: IRequest,
    @Query() query: ListEmployeesQueryDto,
  ) {
    const scope = await MssContext.scope();
    const data = await this.employeeService.listEmployees({
      ...query,
      // An MSS admin only sees their direct reports.
      ...(scope ? { supervisorId: scope.supervisorId } : {}),
      organizationId: req.user?.organizationId,
    });

    return AppResponse.success('Employees retrieved successfully', 200, data);
  }

  // Head count by status (same access as the list): a single call for the
  // dashboard's status chart.
  @Get('/status-summary')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  async getStatusSummary(@CurrentUser() user: ICurrentUser) {
    const data = await this.employeeService.getStatusSummary(
      user.organizationId!,
    );

    return AppResponse.success(
      'Status summary retrieved successfully',
      200,
      data,
    );
  }

  // For any signed-in member of the organization: only work contact details.
  @Get('/directory/retrieve/all')
  async listEmployeeDirectory(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListEmployeesQueryDto,
  ) {
    const data = await this.employeeService.listEmployeeDirectory({
      ...query,
      organizationId: user.organizationId,
    });

    return AppResponse.success('Employees retrieved successfully', 200, data);
  }

  @Get('/retrieve/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  async getEmployee(
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
  ) {
    await MssContext.assertEmployee(employeeId);
    const data = await this.employeeService.getEmployee(employeeId);

    return AppResponse.success('Employee retrieved successfully', 200, data);
  }

  @Get('/:employeeId/activities/retrieve')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  async getEmployeeActivities(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
    @Query() query: EmployeeActivitiesQueryDto,
  ) {
    await MssContext.assertEmployee(employeeId);
    const data = await this.employeeChangeService.listActivities(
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

  @Post('/role-change/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  async changeRole(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
    @Body() dto: RoleChangeDto,
  ) {
    await MssContext.assertEmployee(employeeId);
    await this.employeeChangeService.changeRole(
      user.organizationId!,
      employeeId,
      dto,
      user,
    );
    const data = await this.employeeService.getEmployee(employeeId);

    return AppResponse.success(
      dto.isPromotion
        ? 'Employee promoted successfully'
        : 'Employee role changed successfully',
      200,
      data,
    );
  }

  @Post('/salary-change/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  async changeSalary(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
    @Body() dto: SalaryChangeDto,
  ) {
    await MssContext.assertEmployee(employeeId);
    await this.employeeChangeService.changeSalary(
      user.organizationId!,
      employeeId,
      dto,
      user,
    );
    const data = await this.employeeService.getEmployee(employeeId);

    return AppResponse.success('Employee salary changed successfully', 200, data);
  }

  @Post('/save-draft/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  async saveDraft(
    @Req() req: IRequest,
    @Param('employeeId', new JoiValidationPipe(inviteIdParamSchema))
    employeeId: string,
    @Body(new JoiValidationPipe(updateEmployeeSchema))
    createEmployeeDto: CreateEmployeeDto,
  ) {
    createEmployeeDto.req = req;
    await MssContext.assertEmployee(employeeId);
    await this.scopeSupervisor(createEmployeeDto, false);
    const data = await this.employeeService.saveDraft(
      employeeId,
      createEmployeeDto,
    );

    return AppResponse.success('Employee draft saved successfully', 200, data);
  }

  @Patch('/update')
  @Roles(
    SystemRole.COMPANY_OWNER,
    SystemRole.HR_ADMIN,
    SystemRole.HR_OPS,
    SystemRole.DEPT_MANAGER,
    SystemRole.EMPLOYEE,
  )
  @HttpCode(HttpStatus.OK)
  async editEmployeeDetails(
    @CurrentUser() user: ICurrentUser,
    @Query('employeeId')
    employeeId: string,
    @Body() updateEmployeeDto: UpdateEmployeeDto,
  ) {
    // Editing your own record is self-service, not an admin action.
    if (employeeId !== user.employeeId) {
      await MssContext.assertEmployee(employeeId);
      await this.scopeSupervisor(updateEmployeeDto, false);
    }
    const data = await this.employeeService.updateEmployeeDetails(
      employeeId,
      updateEmployeeDto,
      user,
    );

    return AppResponse.success(
      'Employee details updated successfully',
      200,
      data,
    );
  }

  @Patch('/suspend/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  async suspendEmployee(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId') employeeId: string,
  ) {
    await MssContext.assertEmployee(employeeId);
    const data = await this.employeeService.suspendEmployee(
      employeeId,
      user.organizationId as string,
      user,
    );

    return AppResponse.success('Employee suspended successfully', 200, data);
  }

  @Patch('/reactivate/:employeeId')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  async reactivateEmployee(
    @CurrentUser() user: ICurrentUser,
    @Param('employeeId') employeeId: string,
  ) {
    await MssContext.assertEmployee(employeeId);
    const data = await this.employeeService.reactivateEmployee(
      employeeId,
      user.organizationId as string,
      user,
    );

    return AppResponse.success('Employee reactivated successfully', 200, data);
  }

  @Post('/invite')
  @Roles(SystemRole.COMPANY_OWNER, SystemRole.HR_ADMIN)
  @HttpCode(HttpStatus.OK)
  @UsePipes(new JoiValidationPipe(inviteEmployeesSchema))
  async inviteEmployees(
    @Req() req: IRequest,
    @Body() inviteEmployeesDto: InviteEmployeesDto,
  ) {
    const data = await this.employeeService.inviteEmployees(
      inviteEmployeesDto.invitees,
      req.user?.organizationId,
      req.user,
    );

    return AppResponse.success('Employees invited successfully', 200, data);
  }

  @Public()
  @Post('/invite/accept')
  @HttpCode(HttpStatus.OK)
  async employeeAcceptInvite(
    @Query('orgSlug') orgSlug: string,
    @Body() employeeAcceptInviteDto: EmployeeAcceptInviteDto,
  ) {
    employeeAcceptInviteDto.orgSlug = orgSlug;
    const data = await this.employeeService.employeeAcceptInvite(
      employeeAcceptInviteDto,
    );

    return AppResponse.success('Employee accepted invite', 200, data);
  }

  @Public()
  @Post('/invite/set-password')
  @HttpCode(HttpStatus.OK)
  // @UsePipes(new JoiValidationPipe(setPasswordSchema))
  async employeeSetPassword(
    @Query('orgSlug') orgSlug: string,
    @Body() employeeSetPasswordDto: EmployeeSetPasswordDto,
  ) {
    employeeSetPasswordDto.orgSlug = orgSlug;
    const data = await this.employeeService.employeeSetPassword(
      employeeSetPasswordDto,
    );

    return AppResponse.success('Password set successfully', 200, data);
  }

  @Get('/onboarding/retrieve')
  async getOnboarding(@CurrentUser() user: ICurrentUser) {
    const data = await this.employeeService.getOnboarding(user.email);

    return AppResponse.success(
      'Onboarding data retrieved successfully',
      200,
      data,
    );
  }

  // Employees read this on their onboarding documents page.
  @Get('onboarding/requirements/retrieve')
  async retrieveOnboardingSettings(@CurrentUser() user: ICurrentUser) {
    const data = await this.employeeService.getOnboardingRequirements(
      user.organizationId!,
    );
    return AppResponse.success(
      'Onboarding settings retrieved successfully',
      200,
      data,
    );
  }

  @Post('/onboarding/basic-information')
  @HttpCode(HttpStatus.OK)
  // @UsePipes(new JoiValidationPipe(onboardingBasicInformationSchema))
  async saveOnboardingBasicInformation(
    @CurrentUser() user: ICurrentUser,
    @Body() onboardingBasicInformationDto: OnboardingBasicInformationDto,
  ) {
    const data = await this.employeeService.saveOnboardingBasicInformation(
      user.email,
      onboardingBasicInformationDto,
      user,
    );

    return AppResponse.success(
      'Personal profile saved successfully',
      200,
      data,
    );
  }

  @Post('/onboarding/documents')
  @HttpCode(HttpStatus.OK)
  // @UsePipes(new JoiValidationPipe(onboardingDocumentsSchema))
  async saveOnboardingDocuments(
    @CurrentUser() user: ICurrentUser,
    @Body() onboardingDocumentsDto: OnboardingDocumentsDto,
  ) {
    const data = await this.employeeService.saveOnboardingDocuments(
      user.email,
      onboardingDocumentsDto,
      user,
    );

    return AppResponse.success(
      'Onboarding documents saved successfully',
      200,
      data,
    );
  }

  @Post('/onboarding/associated-contacts')
  @HttpCode(HttpStatus.OK)
  // @UsePipes(new JoiValidationPipe(onboardingContactsSchema))
  async saveOnboardingAssociatedContacts(
    @CurrentUser() user: ICurrentUser,
    @Body() onboardingContactsDto: OnboardingContactsDto,
  ) {
    const data = await this.employeeService.saveOnboardingAssociatedContacts(
      user.email,
      onboardingContactsDto,
      user,
    );

    return AppResponse.success(
      'Associated contacts saved successfully',
      200,
      data,
    );
  }

  @Post('/onboarding/finance-information')
  @HttpCode(HttpStatus.OK)
  // @UsePipes(new JoiValidationPipe(onboardingFinanceInformationSchema))
  async saveOnboardingFinanceInformation(
    @CurrentUser() user: ICurrentUser,
    @Body() onboardingFinanceInformationDto: OnboardingFinanceInformationDto,
  ) {
    const data = await this.employeeService.saveOnboardingFinanceInformation(
      user.email,
      onboardingFinanceInformationDto,
      user,
    );

    return AppResponse.success(
      'Finance information saved successfully',
      200,
      data,
    );
  }

  /**
   * Keep an MSS admin's writes inside their own team: a new employee goes under
   * them, and nobody can be handed to another supervisor.
   */
  private async scopeSupervisor(
    dto: { supervisorId?: string | null },
    assignOnCreate: boolean,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (!scope) return;

    if (assignOnCreate && dto.supervisorId === undefined) {
      dto.supervisorId = scope.supervisorId;
      return;
    }
    if (dto.supervisorId !== undefined) {
      await MssContext.assertOwnSupervisor(dto.supervisorId);
    }
  }
}
