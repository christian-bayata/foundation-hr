import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RequiresModule } from '../../../common/decorators/requires-module.decorator';
import { PermissionModule } from '../../generic/auth/enum/module.enum';
import { AppResponse, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { ApprovalChainPreviewDto } from './dto/request-flow.dto';
import {
  ApproveRequestDto,
  IssuedFileBodyDto,
  SignRequestDto,
  DeclineRequestDto,
  DraftIdQueryDto,
  ListRequestsQueryDto,
  ListSelfServiceQueryDto,
  QueryRequestMessageDto,
  RequestIdDto,
  RequestIdQuery,
  ResendRequestDto,
  SaveRequestDraftDto,
  SelfServiceSendDto,
  SendRequestDto,
  UpdateRequestDraftDto,
} from './dto/requests.dto';
import { RequestFlowService } from './request-flow.service';
import { RequestsService } from './requests.service';

const ALL_ROLES = [
  SystemRole.COMPANY_OWNER,
  SystemRole.HR_ADMIN,
  SystemRole.HR_OPS,
  SystemRole.DEPT_MANAGER,
  SystemRole.HEAD_OF_DEPARTMENT,
  SystemRole.EMPLOYEE,
  SystemRole.IT_ADMIN,
  SystemRole.FINANCE,
];

const ADMIN_ROLES = ALL_ROLES.filter((role) => role !== SystemRole.EMPLOYEE);

@RequiresModule(PermissionModule.REQUESTS)
@Controller('requests')
@UseGuards(JwtAuthGuard, RoleGuard)
export class RequestsController {
  constructor(
    private readonly requestsService: RequestsService,
    private readonly requestFlowService: RequestFlowService,
  ) {}

  @Get('retrieve/all')
  @Roles(...ADMIN_ROLES)
  async list(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListRequestsQueryDto,
  ) {
    const data = await this.requestsService.list(
      user.organizationId!,
      user,
      query,
    );
    return AppResponse.success('Requests retrieved successfully', 200, data);
  }

  @Get('summary')
  @Roles(...ADMIN_ROLES)
  async summary(@CurrentUser() user: ICurrentUser) {
    const data = await this.requestsService.summary(user.organizationId!, user);
    return AppResponse.success(
      'Request summary retrieved successfully',
      200,
      data,
    );
  }

  @Post('send')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.CREATED)
  async send(@CurrentUser() user: ICurrentUser, @Body() dto: SendRequestDto) {
    const data = await this.requestsService.send(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Request sent successfully', 201, data);
  }

  @Post('draft/save')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.CREATED)
  async saveDraft(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: SaveRequestDraftDto,
  ) {
    const data = await this.requestsService.saveDraft(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Draft saved successfully', 201, data);
  }

  @Patch('draft/update')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async updateDraft(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: UpdateRequestDraftDto,
  ) {
    const data = await this.requestsService.updateDraft(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Draft updated successfully', 200, data);
  }

  @Get('draft/retrieve/single')
  @Roles(...ADMIN_ROLES)
  async getDraft(
    @CurrentUser() user: ICurrentUser,
    @Query() query: DraftIdQueryDto,
  ) {
    const data = await this.requestsService.getDraft(
      user.organizationId!,
      user,
      query.draftId,
    );
    return AppResponse.success('Draft retrieved successfully', 200, data);
  }

  @Delete('draft/delete')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async deleteDraft(
    @CurrentUser() user: ICurrentUser,
    @Query() query: DraftIdQueryDto,
  ) {
    const data = await this.requestsService.deleteDraft(
      user.organizationId!,
      user,
      query.draftId,
    );
    return AppResponse.success('Draft deleted successfully', 200, data);
  }

  @Get('retrieve/single')
  @Roles(...ADMIN_ROLES)
  async retrieve(
    @CurrentUser() user: ICurrentUser,
    @Query() query: RequestIdQuery,
  ) {
    const data = await this.requestsService.retrieve(
      user.organizationId!,
      user,
      query.requestId,
    );
    return AppResponse.success('Request retrieved successfully', 200, data);
  }

  @Post('approve')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async approve(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: ApproveRequestDto,
  ) {
    const data = await this.requestsService.approve(
      user.organizationId!,
      user,
      dto.requestId,
      dto.note,
      dto.issuedFile,
    );
    return AppResponse.success('Request approved successfully', 200, data);
  }

  @Post('sign')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async sign(@CurrentUser() user: ICurrentUser, @Body() dto: SignRequestDto) {
    const data = await this.requestsService.sign(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Request signed successfully', 200, data);
  }

  @Post('decline')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async decline(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: DeclineRequestDto,
  ) {
    const data = await this.requestsService.decline(
      user.organizationId!,
      user,
      dto.requestId,
      dto.reason,
      dto.message,
    );
    return AppResponse.success('Request declined successfully', 200, data);
  }

  @Post('withdraw')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async withdraw(@CurrentUser() user: ICurrentUser, @Body() dto: RequestIdDto) {
    const data = await this.requestsService.withdraw(
      user.organizationId!,
      user,
      dto.requestId,
      'admin',
    );
    return AppResponse.success('Request withdrawn successfully', 200, data);
  }

  @Post('nudge')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async nudge(@CurrentUser() user: ICurrentUser, @Body() dto: RequestIdDto) {
    const data = await this.requestsService.nudge(
      user.organizationId!,
      user,
      dto.requestId,
    );
    return AppResponse.success('Reminder sent successfully', 200, data);
  }

  @Patch('resend')
  @Roles(...ADMIN_ROLES)
  @HttpCode(HttpStatus.OK)
  async resend(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: ResendRequestDto,
  ) {
    const data = await this.requestsService.resend(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Request resent successfully', 200, data);
  }

  @Get('type/catalog/retrieve/all')
  @Roles(...ALL_ROLES)
  async getTypeCatalog(@CurrentUser() user: ICurrentUser) {
    const data = await this.requestFlowService.getTypeCatalog(
      user.organizationId!,
      user,
    );
    return AppResponse.success(
      'Request type catalog retrieved successfully',
      200,
      data,
    );
  }

  @Post('approval-chain/preview')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  async previewApprovalChain(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: ApprovalChainPreviewDto,
  ) {
    const data = await this.requestFlowService.previewApprovalChain(
      user.organizationId!,
      dto,
    );
    return AppResponse.success(
      'Approval chain preview retrieved successfully',
      200,
      data,
    );
  }
}

@RequiresModule(PermissionModule.REQUESTS)
@Controller('requests/self-service')
@UseGuards(JwtAuthGuard, RoleGuard)
export class RequestsSelfServiceController {
  constructor(private readonly requestsService: RequestsService) {}

  @Get('retrieve/all')
  @Roles(...ALL_ROLES)
  async list(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListSelfServiceQueryDto,
  ) {
    const data = await this.requestsService.selfList(
      user.organizationId!,
      user,
      query,
    );
    return AppResponse.success('Requests retrieved successfully', 200, data);
  }

  @Get('summary')
  @Roles(...ALL_ROLES)
  async summary(@CurrentUser() user: ICurrentUser) {
    const data = await this.requestsService.selfSummary(
      user.organizationId!,
      user,
    );
    return AppResponse.success(
      'Request summary retrieved successfully',
      200,
      data,
    );
  }

  @Get('retrieve/single')
  @Roles(...ALL_ROLES)
  async retrieve(
    @CurrentUser() user: ICurrentUser,
    @Query() query: RequestIdQuery,
  ) {
    const data = await this.requestsService.selfRetrieve(
      user.organizationId!,
      user,
      query.requestId,
    );
    return AppResponse.success('Request retrieved successfully', 200, data);
  }

  @Post('send')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.CREATED)
  async send(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: SelfServiceSendDto,
  ) {
    const data = await this.requestsService.selfSend(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Request sent successfully', 201, data);
  }

  @Post('accept')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  async accept(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: IssuedFileBodyDto,
  ) {
    const data = await this.requestsService.selfAccept(
      user.organizationId!,
      user,
      dto.requestId,
      dto.issuedFile,
    );
    return AppResponse.success('Request accepted successfully', 200, data);
  }

  @Post('sign')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  async sign(@CurrentUser() user: ICurrentUser, @Body() dto: SignRequestDto) {
    const data = await this.requestsService.selfSign(
      user.organizationId!,
      user,
      dto,
    );
    return AppResponse.success('Request signed successfully', 200, data);
  }

  @Post('query')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  async query(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: QueryRequestMessageDto,
  ) {
    const data = await this.requestsService.selfQuery(
      user.organizationId!,
      user,
      dto.requestId,
      dto.message,
    );
    return AppResponse.success('Request queried successfully', 200, data);
  }

  @Post('withdraw')
  @Roles(...ALL_ROLES)
  @HttpCode(HttpStatus.OK)
  async withdraw(@CurrentUser() user: ICurrentUser, @Body() dto: RequestIdDto) {
    const data = await this.requestsService.withdraw(
      user.organizationId!,
      user,
      dto.requestId,
      'ess',
    );
    return AppResponse.success('Request withdrawn successfully', 200, data);
  }
}
