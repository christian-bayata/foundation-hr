import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AppResponse } from '../../../common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AccountService } from './account.service';
import { AccountType } from './enum/account.enum';
import { AVATAR_MAX_BYTES } from './account.constants';
import {
  AdminPersonalInfoDto,
  EmployeePersonalInfoDto,
} from './dto/personal-info.dto';
import { UpdateNotificationPreferencesDto } from './dto/notification-preferences.dto';

const { success } = AppResponse;

const avatarUpload = () =>
  FileInterceptor('file', { limits: { fileSize: AVATAR_MAX_BYTES } });

/**
 * Account settings. Personal info, picture and notification preferences are
 * per account type, so each has an admin and an employee path; the path picks
 * the record. Password, 2-step verification and devices are the shared login
 * and live under /auth.
 */
@Controller('account')
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  @Patch('/admin/personal-info')
  async updateAdminPersonalInfo(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: AdminPersonalInfoDto,
  ) {
    const data = await this.accountService.updateAdminPersonalInfo(user, dto);

    return success('Personal info updated successfully', 200, data);
  }

  @Patch('/employee/personal-info')
  async updateEmployeePersonalInfo(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: EmployeePersonalInfoDto,
  ) {
    const data = await this.accountService.updateEmployeePersonalInfo(
      user,
      dto,
    );

    return success('Personal info updated successfully', 200, data);
  }

  @Post('/admin/avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(avatarUpload())
  async uploadAdminAvatar(
    @CurrentUser() user: ICurrentUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const data = await this.accountService.uploadAvatar(
      user,
      AccountType.ADMIN,
      file,
    );

    return success('Profile picture updated successfully', 200, data);
  }

  @Post('/employee/avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(avatarUpload())
  async uploadEmployeeAvatar(
    @CurrentUser() user: ICurrentUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const data = await this.accountService.uploadAvatar(
      user,
      AccountType.EMPLOYEE,
      file,
    );

    return success('Profile picture updated successfully', 200, data);
  }

  @Get('/admin/notification-preferences')
  async getAdminNotificationPreferences(@CurrentUser() user: ICurrentUser) {
    const data = await this.accountService.getNotificationPreferences(
      user,
      AccountType.ADMIN,
    );

    return success(
      'Notification preferences retrieved successfully',
      200,
      data,
    );
  }

  @Patch('/admin/notification-preferences')
  async updateAdminNotificationPreferences(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    const data = await this.accountService.updateNotificationPreferences(
      user,
      AccountType.ADMIN,
      dto,
    );

    return success('Notification preferences updated successfully', 200, data);
  }

  @Get('/employee/notification-preferences')
  async getEmployeeNotificationPreferences(@CurrentUser() user: ICurrentUser) {
    const data = await this.accountService.getNotificationPreferences(
      user,
      AccountType.EMPLOYEE,
    );

    return success(
      'Notification preferences retrieved successfully',
      200,
      data,
    );
  }

  @Patch('/employee/notification-preferences')
  async updateEmployeeNotificationPreferences(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    const data = await this.accountService.updateNotificationPreferences(
      user,
      AccountType.EMPLOYEE,
      dto,
    );

    return success('Notification preferences updated successfully', 200, data);
  }
}
