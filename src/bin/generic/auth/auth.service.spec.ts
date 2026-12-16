import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../../common/response/app-exception';
import { EmailService } from '../../../email/email.service';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { AuthUtility } from './auth.utility';
import { UserRepository } from './repository/user.repository';
import { OrganizationRepository } from '../../core_hr/organization/repository/organization.repository';
import { OrganizationService } from '../../core_hr/organization/organization.service';
import { SettingService } from '../setting/setting.service';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import { EmployeeService } from '../../core_hr/employee/employee.service';
import { NotificationService } from '../notification/notification.service';
import { LeaveService } from '../../core_hr/leave/leave.service';
import { PrincipalType } from './enum/principal-type.enum';
import { SystemRole } from './enum/role.enum';

jest.mock('bcryptjs', () => ({
  hash: jest.fn(async (value: string) => `hashed:${value}`),
  compare: jest.fn(
    async (plain: string, hashed: string) => hashed === `hashed:${plain}`,
  ),
}));

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ab';
const ADMIN_ID = '64f1b2c3d4e5f678901234ac';
const ORG_ID = '64f1b2c3d4e5f678901234ad';
const EMAIL = 'john@example.com';

describe('AuthService (unified principal flow)', () => {
  let service: any;
  let userRepository: {
    findUser: jest.Mock<AnyPromiseFn>;
    createUser: jest.Mock<AnyPromiseFn>;
    updateUser: jest.Mock<AnyPromiseFn>;
  };
  let employeeRepository: {
    findByEmailWithPassword: jest.Mock<AnyPromiseFn>;
    findByEmail: jest.Mock<AnyPromiseFn>;
    findOne: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
  };
  let tokenService: {
    generateTokenPair: jest.Mock<AnyPromiseFn>;
    generateAccessToken: jest.Mock<AnyPromiseFn>;
    generateRefreshToken: jest.Mock<AnyPromiseFn>;
    verifyRefreshToken: jest.Mock<AnyPromiseFn>;
  };
  let authUtility: {
    hash: jest.Mock<(value: string) => string>;
    randomToken: jest.Mock<() => string>;
  };
  let emailService: { brevoEmailDispatcher: jest.Mock<AnyPromiseFn> };
  let organizationRepository: {
    findOrg: jest.Mock<AnyPromiseFn>;
    createOrganization: jest.Mock<AnyPromiseFn>;
    findOrganizationByOwner: jest.Mock<AnyPromiseFn>;
    claimInitialization: jest.Mock<AnyPromiseFn>;
    releaseInitialization: jest.Mock<AnyPromiseFn>;
    completeInitialization: jest.Mock<AnyPromiseFn>;
  };
  let organizationService: {
    generateAvailableDomainPrefix: jest.Mock<AnyPromiseFn>;
  };
  let settingService: {
    getUserSystemRoles: jest.Mock<AnyPromiseFn>;
    getUserRoleDetails: jest.Mock<AnyPromiseFn>;
    findOrganizationForUser: jest.Mock<AnyPromiseFn>;
    seedDepartmentsAndJobTitles: jest.Mock<AnyPromiseFn>;
    initializeSystemRoles: jest.Mock<AnyPromiseFn>;
    assignCompanyOwner: jest.Mock<AnyPromiseFn>;
    buildDefaultEmployeeWorkflow: jest.Mock<() => any>;
  };
  let employeeService: { buildAuthProfile: jest.Mock<AnyPromiseFn> };
  let notificationService: { dispatch: jest.Mock<AnyPromiseFn> };
  let leaveService: { getEmployeeLeaveBalance: jest.Mock<AnyPromiseFn> };
  let configService: { get: jest.Mock<(key: string) => string | undefined> };

  const employee = (overrides: Record<string, any> = {}) => ({
    _id: { toString: () => EMPLOYEE_ID },
    email: EMAIL,
    firstName: 'John',
    lastName: 'Doe',
    status: 'active',
    organizationId: ORG_ID,
    hasJoinedOrg: true,
    isEmailVerified: true,
    password: `hashed:secret123`,
    refreshTokens: [],
    onboarding: { completedSteps: [] },
    toObject: () => ({
      _id: EMPLOYEE_ID,
      email: EMAIL,
      firstName: 'John',
      status: 'active',
      password: `hashed:secret123`,
      refreshTokens: [],
      resetToken: { tokenHash: 'leak', expiresAt: new Date() },
      __v: 0,
    }),
    ...overrides,
  });

  const adminUser = (overrides: Record<string, any> = {}) => ({
    _id: { toString: () => ADMIN_ID },
    email: EMAIL,
    firstName: 'John',
    lastName: 'Doe',
    isEmailVerified: true,
    userType: 'company',
    password: `hashed:secret123`,
    refreshTokens: [],
    toObject: () => ({
      _id: ADMIN_ID,
      email: EMAIL,
      firstName: 'John',
      isEmailVerified: true,
      userType: 'company',
      password: `hashed:secret123`,
      refreshTokens: [],
      resetToken: { tokenHash: 'leak', expiresAt: new Date() },
      emailVerificationToken: { tokenHash: 'leak', expiresAt: new Date() },
      __v: 0,
    }),
    ...overrides,
  });

  const organization = () => ({
    _id: { toString: () => ORG_ID },
    name: 'Acme',
    products: ['hr'],
    topInterest: 'hr',
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    userRepository = {
      findUser: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      createUser: jest.fn<AnyPromiseFn>(),
      updateUser: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
    };
    employeeRepository = {
      findByEmailWithPassword: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      findByEmail: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      findOne: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      findById: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      updateById: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
    };
    tokenService = {
      generateTokenPair: jest.fn<AnyPromiseFn>().mockResolvedValue({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      }),
      generateAccessToken: jest.fn<AnyPromiseFn>(),
      generateRefreshToken: jest.fn<AnyPromiseFn>(),
      verifyRefreshToken: jest.fn<AnyPromiseFn>(),
    };
    authUtility = {
      hash: jest.fn<(value: string) => string>((value) => `hashed-${value}`),
      randomToken: jest.fn<() => string>(() => 'raw-reset-token'),
    };
    emailService = {
      brevoEmailDispatcher: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(undefined),
    };
    organizationRepository = {
      findOrg: jest.fn<AnyPromiseFn>().mockResolvedValue(organization()),
      findOrganizationByOwner: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      claimInitialization: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      releaseInitialization: jest.fn<AnyPromiseFn>(),
      completeInitialization: jest.fn<AnyPromiseFn>(),
      createOrganization: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(organization()),
    };
    organizationService = {
      generateAvailableDomainPrefix: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue('acme'),
    };
    notificationService = { dispatch: jest.fn<AnyPromiseFn>() };
    employeeService = {
      buildAuthProfile: jest
        .fn<AnyPromiseFn>()
        .mockImplementation(async (e: any) => ({
          _id: e._id,
          email: e.email,
          firstName: e.firstName,
        })),
    };
    leaveService = {
      getEmployeeLeaveBalance: jest.fn<AnyPromiseFn>().mockResolvedValue({
        entitledDays: 25,
        usedDays: 3,
        pendingDays: 2,
        remainingDays: 20,
      }),
    };
    settingService = {
      getUserRoleDetails: jest.fn<AnyPromiseFn>().mockResolvedValue({
        status: 'active',
        roles: [
          {
            _id: 'role-1',
            name: 'Owner',
            isSystemRole: true,
            parentSystemRole: SystemRole.COMPANY_OWNER,
            infoAccess: 'all',
            modulePermissions: {},
          },
        ],
      }),
      getUserSystemRoles: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue([SystemRole.COMPANY_OWNER]),
      findOrganizationForUser: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(ORG_ID),
      seedDepartmentsAndJobTitles: jest.fn<AnyPromiseFn>(),
      initializeSystemRoles: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(undefined),
      assignCompanyOwner: jest.fn<AnyPromiseFn>().mockResolvedValue(undefined),
      buildDefaultEmployeeWorkflow: jest.fn<() => any>().mockReturnValue({
        onboarding: [],
        leave: [],
        offboarding: [],
      }),
    };
    configService = {
      get: jest.fn<(key: string) => string | undefined>((key) => {
        const map: Record<string, string> = {
          FRONTEND_URL: 'http://localhost:3000',
          RESET_TOKEN_TTL: '30',
          EMAIL_USER: 'no-reply@foundationhr.com',
        };
        return map[key];
      }),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: LeaveService, useValue: leaveService },
        { provide: EmployeeService, useValue: employeeService },
        { provide: NotificationService, useValue: notificationService },
        { provide: UserRepository, useValue: userRepository },
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: TokenService, useValue: tokenService },
        { provide: AuthUtility, useValue: authUtility },
        { provide: EmailService, useValue: emailService },
        { provide: ConfigService, useValue: configService },
        { provide: OrganizationRepository, useValue: organizationRepository },
        { provide: OrganizationService, useValue: organizationService },
        { provide: SettingService, useValue: settingService },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  describe('signIn', () => {
    it('refuses a terminated employee with 403 once the password is right', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ status: 'terminated' }),
      );

      await expect(
        service.signIn({ email: EMAIL, password: 'secret123' }),
      ).rejects.toMatchObject({ status: 403 });
      expect(tokenService.generateTokenPair).not.toHaveBeenCalled();
    });

    it('signs a terminated employee who is also an admin in as admin only', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ status: 'terminated' }),
      );
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.signIn({ email: EMAIL, password: 'secret123' });

      expect(result.employeeAuth).toBeUndefined();
      expect(result.adminAuth).toMatchObject({ adminUserId: ADMIN_ID });
    });

    it('returns only employeeAuth for an employee-only person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());

      const result: any = await service.signIn({
        email: 'John@Example.com',
        password: 'secret123',
      });

      expect(result.employeeAuth).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        role: [SystemRole.EMPLOYEE],
        organizationId: ORG_ID,
        status: 'active',
        employeeId: EMPLOYEE_ID,
      });
      expect(result.adminAuth).toBeUndefined();
    });

    it('returns only adminAuth for an admin-only person', async () => {
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.signIn({
        email: EMAIL,
        password: 'secret123',
      });

      expect(result.employeeAuth).toBeUndefined();
      expect(result.adminAuth).toMatchObject({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        role: [SystemRole.COMPANY_OWNER],
        organizationId: ORG_ID,
        adminUserId: ADMIN_ID,
      });
    });

    it('returns both blocks sharing one token pair for a dual-identity person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.signIn({
        email: EMAIL,
        password: 'secret123',
      });

      expect(result.employeeAuth).toBeDefined();
      expect(result.adminAuth).toBeDefined();
      expect(result.employeeAuth.accessToken).toBe(
        result.adminAuth.accessToken,
      );
      expect(result.employeeAuth.refreshToken).toBe(
        result.adminAuth.refreshToken,
      );
      expect(result.employeeAuth.role).toEqual([SystemRole.EMPLOYEE]);
      expect(result.adminAuth.role).toEqual([SystemRole.COMPANY_OWNER]);
    });

    it('stamps the admin user id as sub and both ids as claims', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      await service.signIn({ email: EMAIL, password: 'secret123' });

      const [payload] = tokenService.generateTokenPair.mock.calls[0] as [
        Record<string, any>,
      ];
      expect(payload.sub).toBe(ADMIN_ID);
      expect(payload.principalType).toBe(PrincipalType.BOTH);
      expect(payload.employeeId).toBe(EMPLOYEE_ID);
      expect(payload.adminUserId).toBe(ADMIN_ID);
    });

    it('stamps the employee id as sub when there is no admin record', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());

      await service.signIn({ email: EMAIL, password: 'secret123' });

      const [payload] = tokenService.generateTokenPair.mock.calls[0] as [
        Record<string, any>,
      ];
      expect(payload.sub).toBe(EMPLOYEE_ID);
      expect(payload.principalType).toBe(PrincipalType.EMPLOYEE);
    });

    it('stores the refresh hash on both records for a dual-identity person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      await service.signIn({ email: EMAIL, password: 'secret123' });

      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [where, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(employeeUpdate.refreshTokens[0].tokenHash).toBe(
        'hashed-refresh-token',
      );
      expect(adminUpdate.refreshTokens[0].tokenHash).toBe(
        'hashed-refresh-token',
      );
      expect(where).toEqual({ _id: ADMIN_ID });
    });

    it('fails without consulting the admin record when the employee password mismatches', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ password: 'hashed:someemployeepassword' }),
      );
      userRepository.findUser.mockResolvedValue(adminUser());

      await expect(
        service.signIn({ email: EMAIL, password: 'secret123' }),
      ).rejects.toThrow(AppException);

      expect(tokenService.generateTokenPair).not.toHaveBeenCalled();
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
      expect(userRepository.updateUser).not.toHaveBeenCalled();
    });

    it('blocks sign-in when only the admin email is unverified', async () => {
      userRepository.findUser.mockResolvedValue(
        adminUser({ isEmailVerified: false }),
      );

      await expect(
        service.signIn({ email: EMAIL, password: 'secret123' }),
      ).rejects.toThrow(AppException);
    });

    it('does not require email verification for an employee-only person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ isEmailVerified: false }),
      );

      const result: any = await service.signIn({
        email: EMAIL,
        password: 'secret123',
      });
      expect(result.employeeAuth).toBeDefined();
    });

    it('rejects when the employee has no password set', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ password: null }),
      );

      await expect(
        service.signIn({ email: EMAIL, password: 'secret123' }),
      ).rejects.toThrow(AppException);
    });

    it('throws 404 when no record exists for the email', async () => {
      await expect(
        service.signIn({ email: EMAIL, password: 'secret123' }),
      ).rejects.toThrow(AppException);
    });
  });

  describe('refresh', () => {
    const dto = { refreshToken: 'old-refresh-token' };

    it('refuses to refresh a terminated employee\'s session', async () => {
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: EMPLOYEE_ID,
        email: EMAIL,
        principalType: PrincipalType.EMPLOYEE,
      });
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({
          status: 'terminated',
          refreshTokens: [{ tokenHash: 'hashed-old-refresh-token' }],
        }),
      );

      await expect(service.refresh(dto)).rejects.toMatchObject({ status: 403 });
      expect(tokenService.generateTokenPair).not.toHaveBeenCalled();
    });

    it('rotates the token hash across both records', async () => {
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: ADMIN_ID,
        email: EMAIL,
        principalType: PrincipalType.BOTH,
      });
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({
          refreshTokens: [{ tokenHash: 'hashed-old-refresh-token' }],
        }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({
          refreshTokens: [{ tokenHash: 'hashed-old-refresh-token' }],
        }),
      );

      const result: any = await service.refresh(dto);

      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });

      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      for (const update of [employeeUpdate, adminUpdate]) {
        expect(update.refreshTokens).toHaveLength(1);
        expect(update.refreshTokens[0].tokenHash).toBe('hashed-refresh-token');
      }
    });

    it('preserves organizationId for a non-owner admin', async () => {
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: ADMIN_ID,
        email: EMAIL,
        principalType: PrincipalType.ADMIN,
      });
      organizationRepository.findOrg.mockResolvedValue(null);
      userRepository.findUser.mockResolvedValue(
        adminUser({
          refreshTokens: [{ tokenHash: 'hashed-old-refresh-token' }],
        }),
      );

      await service.refresh(dto);

      const [payload] = tokenService.generateTokenPair.mock.calls[0] as [
        Record<string, any>,
      ];
      expect(payload.organizationId).toBe(ORG_ID);
    });

    it('rejects a token whose hash is on no record', async () => {
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: ADMIN_ID,
        email: EMAIL,
        principalType: PrincipalType.BOTH,
      });
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ refreshTokens: [] }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({ refreshTokens: [] }),
      );

      await expect(service.refresh(dto)).rejects.toThrow(AppException);
      expect(tokenService.generateTokenPair).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    it('writes the same reset token to both records and emails once', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.forgotPassword({ email: EMAIL });

      expect(result).toBe(
        'If this email is registered, a reset link has been sent',
      );

      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(employeeUpdate.resetToken.tokenHash).toBe(
        'hashed-raw-reset-token',
      );
      expect(adminUpdate.resetToken.tokenHash).toBe('hashed-raw-reset-token');
      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledTimes(1);
    });

    it('sends the link for an eligible employee-only person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ hasJoinedOrg: true }),
      );

      await service.forgotPassword({ email: EMAIL });

      expect(userRepository.updateUser).not.toHaveBeenCalled();
      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledTimes(1);
    });

    it('sends nothing when neither record is eligible', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ hasJoinedOrg: false }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({ isEmailVerified: false }),
      );

      const result: any = await service.forgotPassword({ email: EMAIL });

      expect(result).toBe(
        'If this email is registered, a reset link has been sent',
      );
      expect(emailService.brevoEmailDispatcher).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    const dto = { token: 'raw-reset-token', password: 'brandnew123' };

    it('writes the same password hash to both records and clears sessions', async () => {
      employeeRepository.findOne.mockResolvedValue({
        email: EMAIL,
        resetToken: { tokenHash: 'hashed-raw-reset-token', expiresAt: null },
      });
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ refreshTokens: [{ tokenHash: 'old' }] }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({ refreshTokens: [{ tokenHash: 'old' }] }),
      );

      const result: any = await service.resetPassword(dto);

      expect(result).toBe(`Password reset successful for: ${EMAIL}`);

      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(employeeUpdate.password).toBe('hashed:brandnew123');
      expect(adminUpdate.password).toBe(employeeUpdate.password);
      for (const update of [employeeUpdate, adminUpdate]) {
        expect(update.resetToken).toBeNull();
        expect(update.refreshTokens).toEqual([]);
      }
    });

    it('resolves the token held on the admin record alone', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      userRepository.findUser.mockResolvedValue(
        adminUser({
          resetToken: {
            tokenHash: 'hashed-raw-reset-token',
            expiresAt: null,
          },
        }),
      );

      await service.resetPassword(dto);

      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(adminUpdate.password).toBe('hashed:brandnew123');
    });

    it('rejects an unknown token', async () => {
      await expect(service.resetPassword(dto)).rejects.toThrow(AppException);
    });

    it('rejects an expired token', async () => {
      employeeRepository.findOne.mockResolvedValue({
        email: EMAIL,
        resetToken: {
          tokenHash: 'hashed-raw-reset-token',
          expiresAt: new Date(Date.now() - 1000),
        },
      });

      await expect(service.resetPassword(dto)).rejects.toThrow(AppException);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('userProfile', () => {
    it('returns both blocks for a dual-identity person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.userProfile('John@Example.com');

      expect(result.employeeData).toMatchObject({
        email: EMAIL,
        firstName: 'John',
        leaveBalance: { remainingDays: 20 },
      });
      expect(leaveService.getEmployeeLeaveBalance).toHaveBeenCalledWith(
        ORG_ID,
        EMPLOYEE_ID,
      );
      expect(result.adminData).toMatchObject({
        email: EMAIL,
        userId: ADMIN_ID,
        status: 'active',
        employeeId: EMPLOYEE_ID,
        roles: [
          expect.objectContaining({
            parentSystemRole: SystemRole.COMPANY_OWNER,
          }),
        ],
      });
      expect(result.adminData.orgDetails).toMatchObject({ name: 'Acme' });
      expect(result.adminData.orgDetails).not.toHaveProperty('billing');
      expect(result.adminData).not.toHaveProperty('isEmailVerified');
      expect(result.adminData).not.toHaveProperty('createdAt');
    });

    it('omits adminData for an employee-only person', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());

      const result: any = await service.userProfile(EMAIL);

      expect(result.employeeData).toBeDefined();
      expect(result.adminData).toBeUndefined();
    });

    it('omits employeeData for an admin-only person', async () => {
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.userProfile(EMAIL);

      expect(result.employeeData).toBeUndefined();
      expect(result.adminData).toBeDefined();
      expect(leaveService.getEmployeeLeaveBalance).not.toHaveBeenCalled();
    });

    it('strips passwords, sessions and token hashes from both blocks', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(employee());
      userRepository.findUser.mockResolvedValue(adminUser());

      const result: any = await service.userProfile(EMAIL);

      expect(result.employeeData).not.toHaveProperty('password');
      expect(result.employeeData).not.toHaveProperty('refreshTokens');
      expect(result.employeeData).not.toHaveProperty('resetToken');
      expect(result.adminData).not.toHaveProperty('password');
      expect(result.adminData).not.toHaveProperty('refreshTokens');
      expect(result.adminData).not.toHaveProperty('resetToken');
      expect(result.adminData).not.toHaveProperty('emailVerificationToken');
    });

    it('throws 404 when no record matches', async () => {
      await expect(service.userProfile(EMAIL)).rejects.toThrow(AppException);
    });
  });

  describe('organizationDetails', () => {
    it('creates the organization with a seeded default employee workflow', async () => {
      userRepository.findUser.mockResolvedValue(adminUser());
      const employeeWorkflow = {
        onboarding: [
          { _id: 'step-1', stepName: 'Adding and inviting new employee' },
          { _id: 'step-2', stepName: 'Self-enrolment' },
        ],
        leave: [],
        offboarding: [],
      };
      settingService.buildDefaultEmployeeWorkflow.mockReturnValue(
        employeeWorkflow,
      );

      await service.organizationDetails(ADMIN_ID, {
        organisationName: 'Acme',
        organisationSize: '11-50',
        country: 'NG',
        acceptTerms: true,
        marketingOptIn: false,
      });

      expect(organizationRepository.createOrganization).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Acme',
          employeeWorkflow,
        }),
      );
      expect(settingService.initializeSystemRoles).toHaveBeenCalledWith(ORG_ID);
      expect(settingService.assignCompanyOwner).toHaveBeenCalledWith(
        ADMIN_ID,
        ORG_ID,
      );
    });

    describe('retries', () => {
      const dto = {
        organisationName: 'Acme',
        organisationSize: '11-50',
        country: 'NG',
        acceptTerms: true,
        marketingOptIn: false,
      };

      beforeEach(() => {
        userRepository.findUser.mockResolvedValue(adminUser());
      });

      it('releases the organization for a retry when a step fails', async () => {
        settingService.assignCompanyOwner.mockRejectedValueOnce(
          new Error('database blip'),
        );

        await expect(
          service.organizationDetails(ADMIN_ID, dto),
        ).rejects.toThrow('database blip');
        expect(
          organizationRepository.releaseInitialization,
        ).toHaveBeenCalledWith(ORG_ID);
        expect(
          organizationRepository.completeInitialization,
        ).not.toHaveBeenCalled();
      });

      it('resumes an unfinished organization without creating another', async () => {
        const unfinished = { _id: ORG_ID, initializationLockedAt: null };
        organizationRepository.findOrganizationByOwner.mockResolvedValue(
          unfinished,
        );
        organizationRepository.claimInitialization.mockResolvedValue(unfinished);

        await service.organizationDetails(ADMIN_ID, dto);

        expect(
          organizationRepository.createOrganization,
        ).not.toHaveBeenCalled();
        expect(settingService.assignCompanyOwner).toHaveBeenCalledWith(
          ADMIN_ID,
          ORG_ID,
        );
        expect(
          organizationRepository.completeInitialization,
        ).toHaveBeenCalledWith(ORG_ID);
      });

      it('leaves a finished organization alone', async () => {
        organizationRepository.findOrganizationByOwner.mockResolvedValue({
          _id: ORG_ID,
        });

        await expect(
          service.organizationDetails(ADMIN_ID, dto),
        ).rejects.toThrow('You already have an organization');
        expect(
          organizationRepository.createOrganization,
        ).not.toHaveBeenCalled();
        expect(settingService.initializeSystemRoles).not.toHaveBeenCalled();
      });
    });

    it('throws when the terms are not accepted', async () => {
      await expect(
        service.organizationDetails(ADMIN_ID, {
          organisationName: 'Acme',
          organisationSize: '11-50',
          country: 'NG',
          acceptTerms: false,
          marketingOptIn: false,
        }),
      ).rejects.toThrow(AppException);
      expect(organizationRepository.createOrganization).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('clears sessions on both records when no token is supplied', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({ refreshTokens: [{ tokenHash: 'a' }] }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({ refreshTokens: [{ tokenHash: 'a' }] }),
      );

      const result: any = await service.logout(EMAIL);

      expect(result).toBe('Logged out successfully');
      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(employeeUpdate.refreshTokens).toEqual([]);
      expect(adminUpdate.refreshTokens).toEqual([]);
    });

    it('revokes only the supplied token on both records', async () => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee({
          refreshTokens: [
            { tokenHash: 'hashed-goodbye' },
            { tokenHash: 'hashed-keepme' },
          ],
        }),
      );
      userRepository.findUser.mockResolvedValue(
        adminUser({
          refreshTokens: [
            { tokenHash: 'hashed-goodbye' },
            { tokenHash: 'hashed-keepme' },
          ],
        }),
      );

      await service.logout(EMAIL, 'goodbye');

      const [, employeeUpdate] = employeeRepository.updateById.mock
        .calls[0] as [string, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(employeeUpdate.refreshTokens).toEqual([
        { tokenHash: 'hashed-keepme' },
      ]);
      expect(adminUpdate.refreshTokens).toEqual([
        { tokenHash: 'hashed-keepme' },
      ]);
    });
  });
  describe('account security and sessions', () => {
    const now = Date.now();
    const days = (n: number) => new Date(now + n * 24 * 60 * 60 * 1000);
    const entry = (over: Record<string, any>): any => ({
      tokenHash: 'hash',
      expiresAt: days(5),
      createdAt: new Date(now - 1000),
      ...over,
    });
    const user: any = {
      userId: ADMIN_ID,
      email: EMAIL,
      organizationId: ORG_ID,
      sessionId: 'sess-current',
    };
    const bothAccounts = (over: Record<string, any> = {}) => {
      employeeRepository.findByEmailWithPassword.mockResolvedValue(
        employee(over),
      );
      userRepository.findUser.mockResolvedValue(adminUser(over));
    };

    describe('sign-in and refresh sessions', () => {
      it('starts a session on sign-in and stamps its id on the token and both records', async () => {
        bothAccounts();

        await service.signIn({
          email: EMAIL,
          password: 'secret123',
          req: {
            headers: {
              'user-agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'x-vercel-ip-city': 'Lagos',
              'x-vercel-ip-country': 'NG',
            },
          },
        } as any);

        const payload: any = tokenService.generateTokenPair.mock.calls[0][0];
        expect(payload.sessionId).toMatch(/^[0-9a-f]{24}$/);
        const [, employeeUpdate] = employeeRepository.updateById.mock
          .calls[0] as [string, Record<string, any>];
        const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
          unknown,
          Record<string, any>,
        ];
        for (const update of [employeeUpdate, adminUpdate]) {
          expect(update.refreshTokens[0]).toMatchObject({
            sessionId: payload.sessionId,
            deviceName: 'Chrome on macOS',
            location: 'Lagos, Nigeria',
          });
        }
      });

      it('keeps the same session across a refresh and moves lastActiveAt', async () => {
        tokenService.verifyRefreshToken.mockResolvedValue({ email: EMAIL });
        const old = entry({
          tokenHash: 'hashed-old',
          sessionId: 'sess-1',
          deviceName: 'Firefox on Linux',
          lastActiveAt: new Date(now - 60 * 60 * 1000),
        });
        bothAccounts({ refreshTokens: [old] });

        await service.refresh({ refreshToken: 'old' });

        expect(
          (tokenService.generateTokenPair.mock.calls[0][0] as any).sessionId,
        ).toBe('sess-1');
        const [, update] = employeeRepository.updateById.mock.calls[0] as [
          string,
          Record<string, any>,
        ];
        expect(update.refreshTokens).toHaveLength(1);
        expect(update.refreshTokens[0]).toMatchObject({
          sessionId: 'sess-1',
          deviceName: 'Firefox on Linux',
        });
        expect(
          update.refreshTokens[0].lastActiveAt.getTime(),
        ).toBeGreaterThan(old.lastActiveAt.getTime());
      });
    });

    describe('changePassword', () => {
      it('rejects a wrong current password and changes nothing', async () => {
        bothAccounts();

        await expect(
          service.changePassword(user, {
            currentPassword: 'nope',
            newPassword: 'new-password-123',
          }),
        ).rejects.toMatchObject({ status: 400 });
        expect(employeeRepository.updateById).not.toHaveBeenCalled();
        expect(userRepository.updateUser).not.toHaveBeenCalled();
      });

      it('writes one new password to both records, stamps the date and keeps only the current session', async () => {
        const sessions = [
          entry({ tokenHash: 'h1', sessionId: 'sess-current' }),
          entry({ tokenHash: 'h2', sessionId: 'sess-other' }),
        ];
        bothAccounts({ refreshTokens: sessions });

        const result: any = await service.changePassword(user, {
          currentPassword: 'secret123',
          newPassword: 'new-password-123',
        });

        const [, employeeUpdate] = employeeRepository.updateById.mock
          .calls[0] as [string, Record<string, any>];
        const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
          unknown,
          Record<string, any>,
        ];
        for (const update of [employeeUpdate, adminUpdate]) {
          expect(update.password).toBe('hashed:new-password-123');
          expect(update.passwordChangedAt).toBeInstanceOf(Date);
          expect(update.resetToken).toBeNull();
          expect(update.refreshTokens.map((e: any) => e.sessionId)).toEqual([
            'sess-current',
          ]);
        }
        expect(result.passwordChangedAt).toBeInstanceOf(Date);
      });

      it('leaves sessions alone when the token has no session id', async () => {
        bothAccounts({
          refreshTokens: [entry({ tokenHash: 'h1' }), entry({ tokenHash: 'h2' })],
        });

        await service.changePassword(
          { ...user, sessionId: undefined },
          { currentPassword: 'secret123', newPassword: 'new-password-123' },
        );

        const [, update] = employeeRepository.updateById.mock.calls[0] as [
          string,
          Record<string, any>,
        ];
        expect(update.refreshTokens).toHaveLength(2);
      });

      it('tells both account types about it, through the systemUpdates category', async () => {
        bothAccounts();

        await service.changePassword(user, {
          currentPassword: 'secret123',
          newPassword: 'new-password-123',
        });

        expect(notificationService.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'account_password_changed',
            organizationId: ORG_ID,
            recipientUserIds: [ADMIN_ID, EMPLOYEE_ID],
            includeAdmins: false,
          }),
        );
      });
    });

    describe('two-factor', () => {
      it('turns on with the phone and stamps enabledAt on both records', async () => {
        bothAccounts();

        const result: any = await service.enableTwoFactor(user, '+234-9068075097');

        expect(result).toMatchObject({ enabled: true, phone: '+234-9068075097' });
        expect(result.enabledAt).toBeInstanceOf(Date);
        const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
          unknown,
          Record<string, any>,
        ];
        const [, employeeUpdate] = employeeRepository.updateById.mock
          .calls[0] as [string, Record<string, any>];
        expect(adminUpdate.twoFactor).toEqual(result);
        expect(employeeUpdate.twoFactor).toEqual(result);
      });

      it('keeps the original enabledAt when the number changes', async () => {
        const since = new Date('2026-11-04T09:12:00.000Z');
        bothAccounts({
          twoFactor: { enabled: true, enabledAt: since, phone: '+234-1111111' },
        });

        const result: any = await service.enableTwoFactor(user, '+234-9068075097');

        expect(result.enabledAt).toEqual(since);
        expect(result.phone).toBe('+234-9068075097');
        expect(notificationService.dispatch).not.toHaveBeenCalled();
      });

      it('turns off, clearing the date and the phone', async () => {
        bothAccounts({
          twoFactor: { enabled: true, enabledAt: new Date(), phone: '+234-1111111' },
        });

        const result = await service.disableTwoFactor(user);

        expect(result).toEqual({ enabled: false, enabledAt: null, phone: null });
        expect(notificationService.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'account_two_factor_disabled' }),
        );
      });

      it('shows up in GET /auth/me as one shared security block', async () => {
        const since = new Date('2026-11-04T09:12:00.000Z');
        const changed = new Date('2025-11-29T10:00:00.000Z');
        bothAccounts({
          passwordChangedAt: changed,
          twoFactor: { enabled: true, enabledAt: since, phone: '+234-9068075097' },
        });

        const result: any = await service.userProfile(EMAIL);

        expect(result.security).toEqual({
          passwordChangedAt: changed,
          twoFactor: { enabled: true, enabledAt: since, phone: '+234-9068075097' },
        });
        expect(result.adminData).toMatchObject({
          sex: null,
          phone: null,
          homeAddress: null,
        });
      });

      it('reads as off, with nulls, when nothing was ever set', async () => {
        bothAccounts();

        const result: any = await service.userProfile(EMAIL);

        expect(result.security).toEqual({
          passwordChangedAt: null,
          twoFactor: { enabled: false, enabledAt: null, phone: null },
        });
      });
    });

    describe('sessions', () => {
      it('lists one session per sign-in across both records, newest first, flagging the current one', async () => {
        const shared = entry({
          tokenHash: 'h1',
          sessionId: 'sess-current',
          deviceName: 'Chrome on macOS',
          location: 'Lagos, Nigeria',
          lastActiveAt: new Date(now - 1000),
        });
        const older = entry({
          tokenHash: 'h2',
          sessionId: 'sess-old',
          deviceName: 'Safari on iOS',
          lastActiveAt: new Date(now - 3600 * 1000),
        });
        const expired = entry({
          tokenHash: 'h3',
          sessionId: 'sess-expired',
          expiresAt: new Date(now - 1000),
        });
        bothAccounts({ refreshTokens: [older, shared, expired] });

        const result: any = await service.listSessions(user);

        expect(result).toEqual([
          {
            sessionId: 'sess-current',
            deviceName: 'Chrome on macOS',
            location: 'Lagos, Nigeria',
            lastActiveAt: shared.lastActiveAt,
            isCurrent: true,
          },
          {
            sessionId: 'sess-old',
            deviceName: 'Safari on iOS',
            location: null,
            lastActiveAt: older.lastActiveAt,
            isCurrent: false,
          },
        ]);
      });

      it('removes a device from both records and tells the person', async () => {
        const sessions = [
          entry({ tokenHash: 'h1', sessionId: 'sess-current' }),
          entry({ tokenHash: 'h2', sessionId: 'sess-old', deviceName: 'Safari on iOS' }),
        ];
        bothAccounts({ refreshTokens: sessions });

        await service.removeSession(user, 'sess-old');

        const [, employeeUpdate] = employeeRepository.updateById.mock
          .calls[0] as [string, Record<string, any>];
        const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
          unknown,
          Record<string, any>,
        ];
        expect(employeeUpdate.refreshTokens.map((e: any) => e.sessionId)).toEqual([
          'sess-current',
        ]);
        expect(adminUpdate.refreshTokens.map((e: any) => e.sessionId)).toEqual([
          'sess-current',
        ]);
        expect(notificationService.dispatch).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'account_device_removed',
            message: 'Safari on iOS was signed out of your account',
          }),
        );
      });

      it('lets the current session be removed, like a logout', async () => {
        bothAccounts({
          refreshTokens: [entry({ tokenHash: 'h1', sessionId: 'sess-current' })],
        });

        await service.removeSession(user, 'sess-current');

        const [, update] = userRepository.updateUser.mock.calls[0] as [
          unknown,
          Record<string, any>,
        ];
        expect(update.refreshTokens).toEqual([]);
      });

      it('404s for a session that is not on this login', async () => {
        bothAccounts({ refreshTokens: [entry({ sessionId: 'sess-current' })] });

        await expect(
          service.removeSession(user, 'sess-unknown'),
        ).rejects.toMatchObject({ status: 404 });
      });
    });
  });
});
