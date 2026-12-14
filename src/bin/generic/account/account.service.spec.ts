import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import { AccountService } from './account.service';
import { AccountType } from './enum/account.enum';

type Fn = (...args: any[]) => Promise<any>;

const EMAIL = 'jobi@foundation.com';
const ADMIN_ID = '64f1b2c3d4e5f678901234ad';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ae';
const user: any = { userId: ADMIN_ID, email: 'Jobi@Foundation.com' };

const file = (over: Record<string, any> = {}): any => ({
  originalname: 'me.png',
  mimetype: 'image/png',
  size: 1024,
  buffer: Buffer.from('x'),
  ...over,
});

describe('AccountService', () => {
  let service: AccountService;
  let authService: { getAdminData: jest.Mock<Fn> };
  let userRepository: { findUser: jest.Mock<Fn>; updateUser: jest.Mock<Fn> };
  let employeeRepository: {
    findByEmail: jest.Mock<Fn>;
    updateById: jest.Mock<Fn>;
  };
  let employeeService: { updateOwnPersonalInfo: jest.Mock<Fn> };
  let fileUploadService: { uploadFile: jest.Mock<Fn> };
  let preferences: { get: jest.Mock<Fn>; update: jest.Mock<Fn> };

  beforeEach(() => {
    authService = {
      getAdminData: jest.fn<Fn>().mockResolvedValue({ firstName: 'Jobi' }),
    };
    userRepository = {
      findUser: jest.fn<Fn>().mockResolvedValue({ _id: ADMIN_ID }),
      updateUser: jest.fn<Fn>().mockResolvedValue(null),
    };
    employeeRepository = {
      findByEmail: jest.fn<Fn>().mockResolvedValue({ _id: EMPLOYEE_ID }),
      updateById: jest.fn<Fn>().mockResolvedValue(null),
    };
    employeeService = {
      updateOwnPersonalInfo: jest.fn<Fn>().mockResolvedValue({ ok: true }),
    };
    fileUploadService = {
      uploadFile: jest.fn<Fn>().mockResolvedValue({ url: 'https://img/a.png' }),
    };
    preferences = {
      get: jest.fn<Fn>().mockResolvedValue({ channels: {}, categories: {} }),
      update: jest.fn<Fn>().mockResolvedValue({ channels: {}, categories: {} }),
    };
    service = new AccountService(
      authService as any,
      userRepository as any,
      employeeRepository as any,
      employeeService as any,
      fileUploadService as any,
      preferences as any,
    );
  });

  describe('updateAdminPersonalInfo', () => {
    const dto: any = {
      firstName: 'Jobi',
      lastName: 'Daniels',
      sex: 'male',
      phone: '+234-9068075097',
      homeAddress: '15 Okunola-Aina St, Lagos',
    };

    it('edits the admin record only and returns the updated adminData', async () => {
      const result = await service.updateAdminPersonalInfo(user, dto);

      expect(userRepository.findUser).toHaveBeenCalledWith(
        { email: EMAIL },
        '_id',
      );
      expect(userRepository.updateUser).toHaveBeenCalledWith(
        { _id: ADMIN_ID },
        {
          firstName: 'Jobi',
          lastName: 'Daniels',
          homeAddress: '15 Okunola-Aina St, Lagos',
          sex: 'male',
          phone: '+234-9068075097',
        },
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
      expect(authService.getAdminData).toHaveBeenCalledWith(user.email);
      expect(result).toEqual({ firstName: 'Jobi' });
    });

    it.each([
      ['email', { email: 'x@y.com' }],
      ['middleName', { middleName: 'Ade' }],
      ['avatarUrl', { avatarUrl: 'https://x' }],
    ])('rejects %s', async (field, extra) => {
      await expect(
        service.updateAdminPersonalInfo(user, { ...dto, ...extra }),
      ).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining(`${field} cannot be changed here`),
      });
      expect(userRepository.updateUser).not.toHaveBeenCalled();
    });

    it('is a 403 for someone with no admin account', async () => {
      userRepository.findUser.mockResolvedValue(null);

      await expect(
        service.updateAdminPersonalInfo(user, dto),
      ).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('updateEmployeePersonalInfo', () => {
    const dto: any = {
      firstName: 'Jobi',
      middleName: 'Ade',
      lastName: 'Daniels',
      personalDetails: { sex: 'male', phone: '+234-9068075097' },
      homeAddress: { address: '15 Okunola-Aina St, Lagos' },
    };

    it('hands the change to the employee profile', async () => {
      const result = await service.updateEmployeePersonalInfo(user, dto);

      expect(employeeService.updateOwnPersonalInfo).toHaveBeenCalledWith(
        user.email,
        dto,
      );
      expect(userRepository.updateUser).not.toHaveBeenCalled();
      expect(result).toEqual({ ok: true });
    });

    it.each([
      ['email', { email: 'x@y.com' }, 'email'],
      [
        'dateOfBirth',
        { personalDetails: { dateOfBirth: '1990-01-01' } },
        'personalDetails.dateOfBirth',
      ],
      [
        'nationality',
        { personalDetails: { nationality: 'NG' } },
        'personalDetails.nationality',
      ],
      ['country', { homeAddress: { country: 'NG' } }, 'homeAddress.country'],
    ])('rejects %s', async (_name, extra, shown) => {
      await expect(
        service.updateEmployeePersonalInfo(user, { ...dto, ...extra }),
      ).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining(`${shown} cannot be changed here`),
      });
      expect(employeeService.updateOwnPersonalInfo).not.toHaveBeenCalled();
    });
  });

  describe('uploadAvatar', () => {
    it('sets the admin picture on the admin record only', async () => {
      const result = await service.uploadAvatar(
        user,
        AccountType.ADMIN,
        file(),
      );

      expect(result).toEqual({ avatarUrl: 'https://img/a.png' });
      expect(userRepository.updateUser).toHaveBeenCalledWith(
        { _id: ADMIN_ID },
        { avatarUrl: 'https://img/a.png' },
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('sets the employee picture on the employee record only', async () => {
      await service.uploadAvatar(user, AccountType.EMPLOYEE, file());

      expect(employeeRepository.updateById).toHaveBeenCalledWith(EMPLOYEE_ID, {
        avatarUrl: 'https://img/a.png',
      });
      expect(userRepository.updateUser).not.toHaveBeenCalled();
    });

    it.each([
      ['gif', { originalname: 'a.gif', mimetype: 'image/gif' }],
      ['svg', { originalname: 'a.svg', mimetype: 'image/svg+xml' }],
      ['a pdf renamed to .png', { mimetype: 'application/pdf' }],
    ])('refuses %s', async (_name, over) => {
      await expect(
        service.uploadAvatar(user, AccountType.ADMIN, file(over)),
      ).rejects.toMatchObject({ status: 400 });
      expect(fileUploadService.uploadFile).not.toHaveBeenCalled();
    });

    it('refuses a file over 5 MB and a missing file', async () => {
      await expect(
        service.uploadAvatar(
          user,
          AccountType.ADMIN,
          file({ size: 5 * 1024 * 1024 + 1 }),
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.uploadAvatar(user, AccountType.ADMIN, undefined as any),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('is a 403 on the employee path for someone with no employee profile', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);

      await expect(
        service.uploadAvatar(user, AccountType.EMPLOYEE, file()),
      ).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('notification preferences', () => {
    it('reads and writes the account the path names', async () => {
      await service.getNotificationPreferences(user, AccountType.ADMIN);
      await service.updateNotificationPreferences(user, AccountType.EMPLOYEE, {
        channels: { email: false },
      } as any);

      expect(preferences.get).toHaveBeenCalledWith(AccountType.ADMIN, ADMIN_ID);
      expect(preferences.update).toHaveBeenCalledWith(
        AccountType.EMPLOYEE,
        EMPLOYEE_ID,
        { channels: { email: false }, categories: undefined },
      );
    });

    it('rejects a key that is not one of the toggles', async () => {
      await expect(
        service.updateNotificationPreferences(user, AccountType.ADMIN, {
          categories: { leaveManagement: false, spam: true },
        } as any),
      ).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining('categories.spam'),
      });
      await expect(
        service.updateNotificationPreferences(user, AccountType.ADMIN, {
          channels: { sms: true },
        } as any),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.updateNotificationPreferences(user, AccountType.ADMIN, {
          other: {},
        } as any),
      ).rejects.toMatchObject({ status: 400 });
      expect(preferences.update).not.toHaveBeenCalled();
    });
  });
});
