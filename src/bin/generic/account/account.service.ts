import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { extname } from 'path';
import { AppResponse } from '../../../common/response/app-response';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AuthService } from '../auth/auth.service';
import { UserRepository } from '../auth/repository/user.repository';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import { EmployeeService } from '../../core_hr/employee/employee.service';
import { FileUploadService } from '../../../file-upload/file-upload.service';
import { FileExtensionType } from '../../../file-upload/enum/file-upload.enum';
import { NotificationPreferenceService } from '../notification/notification-preference.service';
import {
  CATEGORY_KEYS,
  CHANNEL_KEYS,
} from '../notification/notification-preference.constants';
import { AccountType } from './enum/account.enum';
import { assertOnlyKeys } from './account.utility';
import {
  AdminPersonalInfoDto,
  EmployeePersonalInfoDto,
} from './dto/personal-info.dto';
import { UpdateNotificationPreferencesDto } from './dto/notification-preferences.dto';
import {
  AVATAR_EXTENSIONS,
  AVATAR_MIME_TYPES,
  AVATAR_MAX_BYTES,
} from './account.constants';

@Injectable()
export class AccountService {
  constructor(
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(UserRepository) private readonly userRepository: UserRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(EmployeeService) private readonly employeeService: EmployeeService,
    @Inject(FileUploadService)
    private readonly fileUploadService: FileUploadService,
    @Inject(NotificationPreferenceService)
    private readonly preferences: NotificationPreferenceService,
  ) {}

  /**
   * @Responsibility: Edit the admin's own name, gender, phone and home address.
   * Only the admin record changes; the employee record is not touched.
   *
   * @returns The updated adminData
   *
   * @throws {400} A field this endpoint does not edit (email, middleName ...)
   * @throws {403} The person has no admin account
   */
  async updateAdminPersonalInfo(
    user: ICurrentUser,
    dto: AdminPersonalInfoDto,
  ): Promise<unknown> {
    assertOnlyKeys(dto, [
      'firstName',
      'lastName',
      'sex',
      'phone',
      'homeAddress',
    ]);

    const admin = await this.findAdmin(user);

    await this.userRepository.updateUser(
      { _id: String(admin._id) },
      {
        firstName: dto.firstName,
        lastName: dto.lastName,
        homeAddress: dto.homeAddress,
        ...(dto.sex ? { sex: dto.sex } : {}),
        ...(dto.phone ? { phone: dto.phone } : {}),
      },
    );

    return this.authService.getAdminData(user.email);
  }

  /**
   * @Responsibility: Edit the employee's own name, gender, phone and home
   * address, on the same fields onboarding and HR use.
   *
   * @returns The same shape as GET /employees/onboarding/retrieve
   *
   * @throws {400} A field this endpoint does not edit (email, dateOfBirth ...)
   */
  async updateEmployeePersonalInfo(
    user: ICurrentUser,
    dto: EmployeePersonalInfoDto,
  ): Promise<unknown> {
    assertOnlyKeys(dto, [
      'firstName',
      'middleName',
      'lastName',
      'personalDetails',
      'homeAddress',
    ]);
    assertOnlyKeys(dto.personalDetails, ['sex', 'phone'], 'personalDetails.');
    assertOnlyKeys(dto.homeAddress, ['address'], 'homeAddress.');

    return this.employeeService.updateOwnPersonalInfo(user.email, dto);
  }

  /**
   * @Responsibility: Upload a profile picture and set it on the account's own
   * record: the admin's or the employee's, never both.
   *
   * @returns { avatarUrl }
   *
   * @throws {400} Missing file, or not a jpg, png or webp image
   */
  async uploadAvatar(
    user: ICurrentUser,
    accountType: AccountType,
    file: Express.Multer.File,
  ): Promise<{ avatarUrl: string }> {
    if (!file) {
      AppResponse.error({
        message: 'No file uploaded',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const extension = extname(file.originalname).slice(1).toLowerCase();
    if (
      !AVATAR_EXTENSIONS.includes(extension) ||
      !AVATAR_MIME_TYPES.includes(file.mimetype)
    ) {
      AppResponse.error({
        message: `Profile picture must be a jpg, png or webp image.`,
        status: HttpStatus.BAD_REQUEST,
      });
    }
    if (file.size > AVATAR_MAX_BYTES) {
      AppResponse.error({
        message: `Profile picture must be ${AVATAR_MAX_BYTES / (1024 * 1024)} MB or smaller.`,
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const accountId = await this.accountId(user, accountType);
    const { url } = (await this.fileUploadService.uploadFile(
      file,
      FileExtensionType.IMAGES,
    ))!;

    if (accountType === AccountType.ADMIN) {
      await this.userRepository.updateUser(
        { _id: accountId },
        { avatarUrl: url },
      );
    } else {
      await this.employeeRepository.updateById(accountId, { avatarUrl: url });
    }

    return { avatarUrl: url };
  }

  /** The account's notification preferences, every toggle present. */
  async getNotificationPreferences(
    user: ICurrentUser,
    accountType: AccountType,
  ) {
    return this.preferences.get(
      accountType,
      await this.accountId(user, accountType),
    );
  }

  /**
   * @Responsibility: Change some of the account's notification toggles
   *
   * @returns The full preferences
   *
   * @throws {400} A key that is not one of the channels or categories
   */
  async updateNotificationPreferences(
    user: ICurrentUser,
    accountType: AccountType,
    dto: UpdateNotificationPreferencesDto,
  ) {
    assertOnlyKeys(dto, ['channels', 'categories']);
    assertOnlyKeys(dto.channels, CHANNEL_KEYS, 'channels.');
    assertOnlyKeys(dto.categories, CATEGORY_KEYS, 'categories.');

    return this.preferences.update(
      accountType,
      await this.accountId(user, accountType),
      { channels: dto.channels, categories: dto.categories },
    );
  }

  private async findAdmin(user: ICurrentUser) {
    const admin = await this.userRepository.findUser(
      { email: (user.email ?? '').toLowerCase() },
      '_id',
    );

    if (!admin) {
      AppResponse.error({
        message: 'This account has no admin access.',
        status: HttpStatus.FORBIDDEN,
      });
    }

    return admin!;
  }

  /**
   * The id of the account an endpoint works on, found by email. The path says
   * which account type; the user-type header does not matter here.
   */
  private async accountId(
    user: ICurrentUser,
    accountType: AccountType,
  ): Promise<string> {
    if (accountType === AccountType.ADMIN) {
      return String((await this.findAdmin(user))._id);
    }

    const employee = await this.employeeRepository.findByEmail(
      (user.email ?? '').toLowerCase(),
    );
    if (!employee) {
      AppResponse.error({
        message: 'This account has no employee profile.',
        status: HttpStatus.FORBIDDEN,
      });
    }

    return String(employee!._id);
  }
}
