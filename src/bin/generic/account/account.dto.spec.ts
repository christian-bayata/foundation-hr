import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AdminPersonalInfoDto,
  EmployeePersonalInfoDto,
} from './dto/personal-info.dto';
import { UpdateNotificationPreferencesDto } from './dto/notification-preferences.dto';
import { ChangePasswordDto } from '../auth/dto/change-password.dto';
import { TwoFactorDto } from '../auth/dto/two-factor.dto';

async function errorsOf<T extends object>(
  cls: new () => T,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, body));
  const flat = (list: typeof errors): string[] =>
    list.flatMap((error) => [
      ...Object.values(error.constraints ?? {}),
      ...flat(error.children ?? []),
    ]);
  return flat(errors);
}

describe('account DTOs', () => {
  describe('AdminPersonalInfoDto', () => {
    const valid = {
      firstName: 'Jobi',
      lastName: 'Daniels',
      sex: 'male',
      phone: '+234-9068075097',
      homeAddress: '15 Okunola-Aina St, Lagos',
    };

    it('accepts the modal body and trims names', async () => {
      expect(await errorsOf(AdminPersonalInfoDto, valid)).toEqual([]);
      const dto = plainToInstance(AdminPersonalInfoDto, {
        ...valid,
        firstName: '  Jobi ',
      });
      expect(dto.firstName).toBe('Jobi');
    });

    it('requires names and an address, not blank', async () => {
      const errors = await errorsOf(AdminPersonalInfoDto, {
        ...valid,
        firstName: '   ',
        lastName: '',
        homeAddress: '',
      });
      expect(errors).toEqual(
        expect.arrayContaining([
          'First name is required.',
          'Last name is required.',
          'Home address is required.',
        ]),
      );
    });

    it('rejects a gender other than male or female', async () => {
      expect(
        await errorsOf(AdminPersonalInfoDto, { ...valid, sex: 'other' }),
      ).toEqual(['Gender must be male or female.']);
    });

    it.each([
      '08012345678',
      '+2349068075097',
      '+234 9068075097',
      '234-9068075097',
    ])('rejects the phone %s', async (phone) => {
      expect(
        await errorsOf(AdminPersonalInfoDto, { ...valid, phone }),
      ).toHaveLength(1);
    });
  });

  describe('EmployeePersonalInfoDto', () => {
    it('accepts the modal body, nested fields included', async () => {
      expect(
        await errorsOf(EmployeePersonalInfoDto, {
          firstName: 'Jobi',
          middleName: 'Ade',
          lastName: 'Daniels',
          personalDetails: { sex: 'male', phone: '+234-9068075097' },
          homeAddress: { address: '15 Okunola-Aina St, Lagos' },
        }),
      ).toEqual([]);
    });

    it('allows a blank middle name and requires first and last name', async () => {
      expect(
        await errorsOf(EmployeePersonalInfoDto, {
          firstName: 'Jobi',
          lastName: 'Daniels',
          middleName: '',
        }),
      ).toEqual([]);
      expect(await errorsOf(EmployeePersonalInfoDto, {})).toEqual(
        expect.arrayContaining([
          'First name is required.',
          'Last name is required.',
        ]),
      );
    });

    it('validates the nested sex and phone', async () => {
      expect(
        await errorsOf(EmployeePersonalInfoDto, {
          firstName: 'A',
          lastName: 'B',
          personalDetails: { sex: 'x', phone: '0801' },
        }),
      ).toEqual(expect.arrayContaining(['Gender must be male or female.']));
    });
  });

  describe('UpdateNotificationPreferencesDto', () => {
    it('takes a partial body', async () => {
      expect(
        await errorsOf(UpdateNotificationPreferencesDto, {
          channels: { email: false },
        }),
      ).toEqual([]);
      expect(await errorsOf(UpdateNotificationPreferencesDto, {})).toEqual([]);
    });

    it('rejects a toggle that is not a boolean', async () => {
      expect(
        await errorsOf(UpdateNotificationPreferencesDto, {
          categories: { leaveManagement: 'no' },
        }),
      ).toHaveLength(1);
    });
  });

  describe('ChangePasswordDto', () => {
    it('needs more than 8 characters', async () => {
      expect(
        await errorsOf(ChangePasswordDto, {
          currentPassword: 'a',
          newPassword: '12345678',
        }),
      ).toEqual(['Your new password must be more than 8 characters.']);
      expect(
        await errorsOf(ChangePasswordDto, {
          currentPassword: 'a',
          newPassword: '123456789',
        }),
      ).toEqual([]);
    });

    it('needs the current password', async () => {
      expect(
        await errorsOf(ChangePasswordDto, { newPassword: 'new-password-123' }),
      ).toEqual(expect.arrayContaining(['Current password is required.']));
    });
  });

  describe('TwoFactorDto', () => {
    it('takes the +code-digits phone format only', async () => {
      expect(
        await errorsOf(TwoFactorDto, { phone: '+234-9068075097' }),
      ).toEqual([]);
      expect(
        await errorsOf(TwoFactorDto, { phone: '09068075097' }),
      ).toHaveLength(1);
      expect(await errorsOf(TwoFactorDto, {})).not.toEqual([]);
    });
  });
});
