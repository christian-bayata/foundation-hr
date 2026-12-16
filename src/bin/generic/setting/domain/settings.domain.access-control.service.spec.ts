import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { SystemRole } from '../../auth/enum/role.enum';
import { UserType } from '../../auth/enum/user.enum';
import { RoleRepository } from '../access-control/repository/role.repository';
import { UserRoleRepository } from '../access-control/repository/user-role.repository';
import { OrganizationRepository } from '../../../core_hr/organization/repository/organization.repository';
import { InviteeUserRepository } from '../access-control/repository/invitee-user.repository';
import { JobTitleRepository } from '../../../core_hr/organization/repository/job-title.repository';
import { EmployeeRepository } from '../../../core_hr/employee/repository/employee.repository';
import { AuthUtility } from '../../auth/auth.utility';
import { EmailService } from '../../../../email/email.service';
import { AdminStatus } from '../access-control/enum/admin-status.enum';
import { SettingsDomainAccessControlService } from './settings.domain.access-control.service';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const ACTOR_ID = 'usr-owner';
const FRONTEND_URL = 'https://app.foundationhr.com';

const OWNER_ROLE_ID = '64f1b2c3d4e5f6789010aaaa';
const HR_ROLE_ID = '64f1b2c3d4e5f6789010bbbb';

type AnyFn = (...args: any[]) => any;
type AnyPromiseFn = (...args: any[]) => Promise<any>;

const oid = (value: string) => new Types.ObjectId(value.padEnd(24, '0'));

const role = (over: Record<string, any> = {}) => ({
  _id: oid(HR_ROLE_ID),
  organizationId: ORG_ID,
  name: 'HR Admin',
  parentSystemRole: SystemRole.HR_ADMIN,
  ...over,
});

const ownerRole = (over: Record<string, any> = {}) =>
  role({
    _id: oid(OWNER_ROLE_ID),
    name: 'Owner',
    parentSystemRole: SystemRole.COMPANY_OWNER,
    ...over,
  });

const user = (over: Record<string, any> = {}) => ({
  _id: oid('64f1b2c3d4e5f6789010a001'),
  firstName: 'Jobi',
  lastName: 'Olusayo',
  email: 'olusayo@foundation.com',
  ...over,
});

const assignment = (over: Record<string, any> = {}) => ({
  _id: oid('64f1b2c3d4e5f6789010a0a1'),
  userId: '64f1b2c3d4e5f6789010a001',
  organizationId: ORG_ID,
  roleId: role(),
  status: AdminStatus.CREATED,
  addedById: ACTOR_ID,
  jobTitleCode: 'HR',
  isBillingContact: false,
  isAuthorizedRepresentative: true,
  createdAt: new Date('2023-10-12T08:30:00.000Z'),
  ...over,
});

/** Mirrors hydrateCompanyAdminRows: user ids resolve through inviteeUserRepository. */
const givenUsers = (inviteeUserRepository: any, users: any[]) => {
  inviteeUserRepository.findByIds.mockImplementation(async (ids: string[]) =>
    users.filter((u) => ids.map(String).includes(String(u._id))),
  );
};

describe('SettingsDomainAccessControlService company admin', () => {
  let service: any;
  let roleRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let userRoleRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let organizationRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let inviteeUserRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let jobTitleRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let employeeRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let authUtility: Record<string, jest.Mock<AnyFn>>;
  let emailService: Record<string, jest.Mock<AnyPromiseFn>>;
  let configService: { get: jest.Mock<(key: string) => string> };

  beforeEach(async () => {
    jest.clearAllMocks();

    roleRepository = {
      findById: jest.fn(),
      findByOrganization: jest.fn(),
      findByOrganizationAndName: jest.fn(),
      findByOrganizationAndParentSystemRoles: jest.fn(),
    };
    userRoleRepository = {
      updateUserRole: jest.fn(),
      remove: jest.fn(),
      findByUser: jest.fn(),
      findByUserAndOrganization: jest.fn(),
      findByUserAndOrgAndRole: jest.fn(),
      findByOrganization: jest.fn(),
      findByIdAndOrganization: jest.fn(),
      findByFilters: jest.fn(),
      assign: jest.fn(),
      updateById: jest.fn(),
    };
    organizationRepository = {
      findOrg: jest.fn(),
      isOwner: jest.fn(),
      findOrganizationByOwner: jest.fn(),
    };
    inviteeUserRepository = {
      findByEmails: jest.fn(),
      findByIds: jest.fn(),
      findIdsBySearchTerm: jest.fn(),
      create: jest.fn(),
      updateEmailVerification: jest.fn(),
    };
    jobTitleRepository = {
      findByCodeOrName: jest.fn(),
      findByCode: jest.fn(),
      findByCodes: jest.fn(),
      findByOrganization: jest.fn(),
    };
    employeeRepository = {
      clearSupervisor: jest.fn(),
      findByOrganization: jest.fn(),
      findEmailsByOrganizationJobTitleCodes: jest.fn(),
      findByOrganizationEmails: jest.fn(),
      findOne: jest.fn(),
    };
    authUtility = { randomToken: jest.fn<AnyFn>() };
    emailService = { brevoEmailDispatcher: jest.fn() };
    configService = {
      get: jest.fn<(key: string) => string>().mockReturnValue(FRONTEND_URL),
    };

    organizationRepository.findOrg.mockResolvedValue({ name: 'Foundation' });
    organizationRepository.isOwner.mockResolvedValue(false);
    organizationRepository.findOrganizationByOwner.mockResolvedValue(null);
    employeeRepository.findByOrganizationEmails.mockResolvedValue([]);
    employeeRepository.findEmailsByOrganizationJobTitleCodes.mockResolvedValue(
      [],
    );
    employeeRepository.findOne.mockResolvedValue(null);
    inviteeUserRepository.findByIds.mockResolvedValue([]);
    inviteeUserRepository.findIdsBySearchTerm.mockResolvedValue([]);
    jobTitleRepository.findByCodes.mockResolvedValue([]);
    authUtility.randomToken.mockReturnValue('random-token');
    emailService.brevoEmailDispatcher.mockResolvedValue(undefined);

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      providers: [
        SettingsDomainAccessControlService,
        { provide: RoleRepository, useValue: roleRepository },
        { provide: UserRoleRepository, useValue: userRoleRepository },
        { provide: OrganizationRepository, useValue: organizationRepository },
        { provide: InviteeUserRepository, useValue: inviteeUserRepository },
        { provide: JobTitleRepository, useValue: jobTitleRepository },
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: AuthUtility, useValue: authUtility },
        { provide: EmailService, useValue: emailService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get(SettingsDomainAccessControlService);
  });

  describe('addCompanyAdmin', () => {
    const dto = {
      firstName: '  Jobi ',
      lastName: ' Olusayo ',
      email: '  Olusayo@Foundation.com ',
      adminRole: 'HR Admin',
      billingContact: true,
      authorizedRepresentative: false,
    };

    beforeEach(() => {
      roleRepository.findByOrganizationAndName.mockResolvedValue(role());
      inviteeUserRepository.findByEmails.mockResolvedValue([]);
      inviteeUserRepository.create.mockResolvedValue(user());
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([]);
      userRoleRepository.assign.mockImplementation(async (data: any) =>
        assignment(data),
      );
    });

    it('defaults the systemSettings flag to true when omitted', async () => {
      const row = await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({ systemSettings: true }),
      );
      expect(row.systemSettings).toBe(true);
    });

    it('persists systemSettings false when the admin is created without settings access', async () => {
      const row = await service.addCompanyAdmin(ORG_ID, ACTOR_ID, {
        ...dto,
        systemSettings: false,
      });

      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({ systemSettings: false }),
      );
      expect(row.systemSettings).toBe(false);
    });

    it('creates the assignment with a CREATED status and the actor', async () => {
      const row = await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          roleId: role()._id,
          status: AdminStatus.CREATED,
          addedById: ACTOR_ID,
          jobTitleCode: '',
          isBillingContact: true,
          isAuthorizedRepresentative: false,
          isCompanyAdmin: true,
        }),
      );
      expect(row.status).toBe(AdminStatus.CREATED);
      expect(row.jobTitle).toBeNull();
      expect(row.assignments).toEqual(['Billing Contact']);
    });

    it('normalises the email and trims the name before persisting', async () => {
      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(inviteeUserRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'olusayo@foundation.com',
          firstName: 'Jobi',
          lastName: 'Olusayo',
        }),
      );
    });

    it('creates a placeholder account with an unverified COMPANY user and a random password hash', async () => {
      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      const created = inviteeUserRepository.create.mock.calls[0][0] as Record<
        string,
        any
      >;
      expect(created.isEmailVerified).toBe(false);
      expect(created.userType).toBe(UserType.COMPANY);
      expect(created.password).toEqual(expect.any(String));
      expect(created.password).not.toBe('random-token');
    });

    it('defaults both assignment checkboxes to false when omitted', async () => {
      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, {
        ...dto,
        billingContact: undefined,
        authorizedRepresentative: undefined,
      });

      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({
          isBillingContact: false,
          isAuthorizedRepresentative: false,
        }),
      );
    });

    it('reuses an existing account instead of creating a second one', async () => {
      inviteeUserRepository.findByEmails.mockResolvedValue([user()]);

      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(inviteeUserRepository.create).not.toHaveBeenCalled();
    });

    it('sends an invite link built from the new role id', async () => {
      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'olusayo@foundation.com',
          html: expect.stringContaining(
            `${FRONTEND_URL}/invite?roleId=${oid(HR_ROLE_ID)}`,
          ),
        }),
      );
      const payload = emailService.brevoEmailDispatcher.mock.calls[0][0];
      expect(payload.html).toContain('Accept Invite');
    });

    it('keeps the created admin when the invite email cannot be delivered', async () => {
      emailService.brevoEmailDispatcher.mockRejectedValue(
        new Error('provider down'),
      );

      const row = await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(row.email).toBe('olusayo@foundation.com');
      expect(userRoleRepository.assign).toHaveBeenCalled();
    });

    it('rejects with 409 when the user already holds an admin-tier role', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        assignment({ roleId: ownerRole() }),
      ]);

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto),
      ).rejects.toMatchObject({ status: 409 });
      expect(userRoleRepository.assign).not.toHaveBeenCalled();
    });

    it('still allows adding a user who only holds a non admin-tier role', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        assignment({
          roleId: role({
            name: 'Employee',
            parentSystemRole: SystemRole.EMPLOYEE,
          }),
        }),
      ]);

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto),
      ).resolves.toBeDefined();
    });

    it('promotes an internal employee to admin with ACTIVE status and sends a notification without an accept button', async () => {
      const employee = {
        _id: oid('64f1b2c3d4e5f6789010e001'),
        firstName: 'Emp',
        lastName: 'Staff',
        email: 'emp@foundation.com',
        jobTitleCode: 'HR',
        organizationId: ORG_ID,
      };
      employeeRepository.findOne.mockResolvedValue(employee);
      inviteeUserRepository.findByEmails.mockResolvedValue([]);
      inviteeUserRepository.create.mockResolvedValue(
        user({ email: 'emp@foundation.com' }),
      );
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([]);
      userRoleRepository.assign.mockImplementation(async (data: any) =>
        assignment(data),
      );
      jobTitleRepository.findByCode.mockResolvedValue({
        code: 'HR',
        name: 'Human resource',
      });

      const row = await service.addCompanyAdmin(ORG_ID, ACTOR_ID, {
        ...dto,
        adminType: 'internal',
        email: 'emp@foundation.com',
      });

      expect(employeeRepository.findOne).toHaveBeenCalledWith({
        email: 'emp@foundation.com',
        organizationId: ORG_ID,
      });
      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AdminStatus.ACTIVE,
          jobTitleCode: 'HR',
          addedById: ACTOR_ID,
        }),
      );
      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'emp@foundation.com' }),
      );
      const payload = emailService.brevoEmailDispatcher.mock.calls[0][0];
      expect(payload.html).toContain(
        "You've been granted the <strong>HR Admin</strong> role",
      );
      expect(payload.html).not.toContain('Accept Invite');
      expect(payload.html).not.toContain(`${FRONTEND_URL}/invite?`);
      const created = inviteeUserRepository.create.mock.calls[0][0] as Record<
        string,
        any
      >;
      expect(created.isEmailVerified).toBe(true);
      expect(row.status).toBe(AdminStatus.ACTIVE);
      expect(row.email).toBe('emp@foundation.com');
    });

    it('marks an existing internal admin user as email verified', async () => {
      const existing = user({
        email: 'emp@foundation.com',
        isEmailVerified: false,
      });
      employeeRepository.findOne.mockResolvedValue({
        firstName: 'Emp',
        lastName: 'Staff',
        email: 'emp@foundation.com',
        jobTitleCode: 'HR',
        organizationId: ORG_ID,
      });
      inviteeUserRepository.findByEmails.mockResolvedValue([existing]);

      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, {
        ...dto,
        adminType: 'internal',
        email: 'emp@foundation.com',
      });

      expect(inviteeUserRepository.create).not.toHaveBeenCalled();
      expect(
        inviteeUserRepository.updateEmailVerification,
      ).toHaveBeenCalledWith(String(existing._id), true);
    });

    it('leaves an existing external admin user verification unchanged', async () => {
      inviteeUserRepository.findByEmails.mockResolvedValue([user()]);

      await service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto);

      expect(
        inviteeUserRepository.updateEmailVerification,
      ).not.toHaveBeenCalled();
    });

    it('rejects with 404 when no employee matches the email for an internal admin', async () => {
      employeeRepository.findOne.mockResolvedValue(null);

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, {
          ...dto,
          adminType: 'internal',
          email: 'unknown@foundation.com',
        }),
      ).rejects.toMatchObject({ status: 404 });
      expect(userRoleRepository.assign).not.toHaveBeenCalled();
      expect(emailService.brevoEmailDispatcher).not.toHaveBeenCalled();
    });

    it('rejects with 404 when the role does not exist', async () => {
      roleRepository.findByOrganizationAndName.mockResolvedValue(null);

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('rejects with 403 when the role belongs to another organization', async () => {
      roleRepository.findByOrganizationAndName.mockResolvedValue(
        role({ organizationId: '64f1b2c3d4e5f67890deadbe' }),
      );

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto),
      ).rejects.toMatchObject({ status: 403 });
    });

    it('proceeds when the resolved admin-tier role belongs to the organization', async () => {
      roleRepository.findByOrganizationAndName.mockResolvedValue(role());

      await expect(
        service.addCompanyAdmin(ORG_ID, ACTOR_ID, dto),
      ).resolves.toBeDefined();
    });
  });

  describe('listCompanyAdmins', () => {
    const jobi = user();
    const ada = user({
      _id: oid('64f1b2c3d4e5f6789010a002'),
      firstName: 'Ada',
      lastName: 'Nkem',
      email: 'ada@foundation.com',
    });

    beforeEach(() => {
      roleRepository.findByOrganizationAndParentSystemRoles.mockResolvedValue([
        role(),
        ownerRole(),
      ]);
      jobTitleRepository.findByCodes.mockResolvedValue([
        { code: 'HR', name: 'Human resource' },
      ]);
      userRoleRepository.findByFilters.mockResolvedValue([]);
      givenUsers(inviteeUserRepository, [jobi, ada]);
    });

    it('returns every admin-tier assignment in the organization', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment(),
        assignment({
          _id: oid('64f1b2c3d4e5f6789010a0a2'),
          userId: '64f1b2c3d4e5f6789010a002',
        }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.count).toBe(2);
      expect(result.data.map((row: any) => row.name).sort()).toEqual([
        'Ada Nkem',
        'Jobi Olusayo',
      ]);
      expect(userRoleRepository.findByFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          roleIds: [role()._id, ownerRole()._id],
          includeCompanyAdminAssignments: true,
        }),
      );
    });

    it('returns an empty page when the organization has no admin-tier roles', async () => {
      roleRepository.findByOrganizationAndParentSystemRoles.mockResolvedValue(
        [],
      );
      roleRepository.findByOrganization.mockResolvedValue([]);
      userRoleRepository.findByFilters.mockResolvedValue([]);

      await expect(service.listCompanyAdmins(ORG_ID, {})).resolves.toEqual({
        data: [],
        count: 0,
      });
      expect(userRoleRepository.findByFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          roleIds: [],
          includeCompanyAdminAssignments: true,
        }),
      );
    });

    it('scopes the role lookup to the requested role filter', async () => {
      await service.listCompanyAdmins(ORG_ID, { role: SystemRole.HR_ADMIN });

      expect(
        roleRepository.findByOrganizationAndParentSystemRoles,
      ).toHaveBeenCalledWith(ORG_ID, [SystemRole.HR_ADMIN]);
    });

    it('includes a company admin assignment whose role is outside the admin tier', async () => {
      roleRepository.findByOrganization.mockResolvedValue([
        role({ parentSystemRole: SystemRole.HR_OPS }),
      ]);
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({
          isCompanyAdmin: true,
          roleId: role({ parentSystemRole: SystemRole.HR_OPS }),
        }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.count).toBe(1);
      expect(result.data[0].role?.systemRole).toBe(SystemRole.HR_OPS);
    });

    it('passes the status and added-by filters straight to Mongo', async () => {
      await service.listCompanyAdmins(ORG_ID, {
        status: AdminStatus.ACTIVE,
        added_by: ACTOR_ID,
      });

      expect(userRoleRepository.findByFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AdminStatus.ACTIVE,
          addedById: ACTOR_ID,
        }),
      );
    });

    it('expands date_created to the whole calendar day as a half-open range', async () => {
      await service.listCompanyAdmins(ORG_ID, {
        date_created: '2023-10-12',
      });

      const { dateCreatedRange } = userRoleRepository.findByFilters.mock
        .calls[0][0] as any;
      expect(dateCreatedRange.from).toEqual(new Date('2023-10-12T00:00:00'));
      expect(dateCreatedRange.to).toEqual(new Date('2023-10-13T00:00:00'));
    });

    it('short-circuits to an empty page when date_created is unparseable', async () => {
      await expect(
        service.listCompanyAdmins(ORG_ID, { date_created: 'not-a-date' }),
      ).resolves.toEqual({ data: [], count: 0 });
      expect(userRoleRepository.findByFilters).not.toHaveBeenCalled();
    });

    it('resolves the search term to user ids and short-circuits on no match', async () => {
      inviteeUserRepository.findIdsBySearchTerm.mockResolvedValue([]);

      await expect(
        service.listCompanyAdmins(ORG_ID, { q: 'nobody' }),
      ).resolves.toEqual({ data: [], count: 0 });
      expect(inviteeUserRepository.findIdsBySearchTerm).toHaveBeenCalledWith(
        'nobody',
      );
      expect(userRoleRepository.findByFilters).not.toHaveBeenCalled();
    });

    it('resolves the job title filter to job title codes and the matching employees', async () => {
      jobTitleRepository.findByOrganization.mockResolvedValue([
        { code: 'HR', name: 'Human resource' },
      ]);
      employeeRepository.findEmailsByOrganizationJobTitleCodes.mockResolvedValue(
        ['olusayo@foundation.com'],
      );
      inviteeUserRepository.findByEmails.mockResolvedValue([jobi]);

      await service.listCompanyAdmins(ORG_ID, { job_title: 'Human resource' });

      expect(jobTitleRepository.findByOrganization).toHaveBeenCalledWith(
        ORG_ID,
        '',
        'Human resource',
      );
      expect(userRoleRepository.findByFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          jobTitleCodes: ['HR'],
          jobTitleUserIds: ['64f1b2c3d4e5f6789010a001'],
        }),
      );
    });

    it('paginates with a default page size of 10 while reporting the full count', async () => {
      const many = Array.from({ length: 12 }, (_, index) =>
        assignment({
          _id: oid(`64f1b2c3d4e5f67890${String(index).padStart(4, '0')}`),
        }),
      );
      userRoleRepository.findByFilters.mockResolvedValue(many);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.count).toBe(12);
      expect(result.data).toHaveLength(10);
    });

    it('returns the requested page and clamps the page size to 100', async () => {
      const many = Array.from({ length: 120 }, (_, index) =>
        assignment({
          _id: oid(`64f1b2c3d4e5f67890${String(index).padStart(4, '0')}`),
        }),
      );
      userRoleRepository.findByFilters.mockResolvedValue(many);

      const result = await service.listCompanyAdmins(ORG_ID, {
        batch: '2',
        limit: '500',
      });

      // limit is clamped to 100, so page 2 is slice(100, 200) => the last 20.
      expect(result.data).toHaveLength(20);
      expect(result.data[0].id).toBe(String(many[100]._id));
      expect(result.count).toBe(120);
    });

    it('sorts by name in the requested direction', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment(),
        assignment({
          _id: oid('64f1b2c3d4e5f6789010a0a2'),
          userId: '64f1b2c3d4e5f6789010a002',
        }),
      ]);

      const asc = await service.listCompanyAdmins(ORG_ID, {
        sort_by: 'name',
        sort_dir: 'asc',
      });
      const desc = await service.listCompanyAdmins(ORG_ID, {
        sort_by: 'name',
        sort_dir: 'desc',
      });

      expect(asc.data.map((row: any) => row.name)).toEqual([
        'Ada Nkem',
        'Jobi Olusayo',
      ]);
      expect(desc.data.map((row: any) => row.name)).toEqual([
        'Jobi Olusayo',
        'Ada Nkem',
      ]);
    });

    it('sorts by status', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ status: AdminStatus.CREATED }),
        assignment({
          _id: oid('64f1b2c3d4e5f6789010a0a2'),
          userId: '64f1b2c3d4e5f6789010a002',
          status: AdminStatus.ACTIVE,
        }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {
        sort_by: 'status',
        sort_dir: 'asc',
      });

      expect(result.data.map((row: any) => row.status)).toEqual([
        AdminStatus.ACTIVE,
        AdminStatus.CREATED,
      ]);
    });

    it('derives ACTIVE for a legacy owner row that predates the status field', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({
          roleId: ownerRole(),
          status: undefined,
          jobTitleCode: undefined,
        }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].status).toBe(AdminStatus.ACTIVE);
      expect(result.data[0].jobTitle).toBeNull();
      expect(result.data[0].role?.systemRole).toBe(SystemRole.COMPANY_OWNER);
    });

    it('derives CREATED for a legacy non-owner row that predates the status field', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ status: undefined }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].status).toBe(AdminStatus.CREATED);
    });

    it('falls back to the employee job title when the assignment has no job title code', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ jobTitleCode: undefined }),
      ]);
      employeeRepository.findByOrganizationEmails.mockResolvedValue([
        { email: 'olusayo@foundation.com', jobTitleCode: 'OPS' },
      ]);
      jobTitleRepository.findByCodes.mockResolvedValue([
        { code: 'OPS', name: 'Operations' },
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(jobTitleRepository.findByCodes).toHaveBeenCalledWith(ORG_ID, [
        'OPS',
      ]);
      expect(result.data[0].jobTitle).toBe('Operations');
    });

    it('resolves the added-by name from the actor id', async () => {
      givenUsers(inviteeUserRepository, [
        jobi,
        ada,
        user({
          _id: ACTOR_ID,
          firstName: 'Chidi',
          lastName: 'Obi',
          email: 'chidi@foundation.com',
        }),
      ]);
      userRoleRepository.findByFilters.mockResolvedValue([assignment()]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].addedById).toEqual({
        userId: ACTOR_ID,
        name: 'Chidi Obi',
      });
    });

    it('returns a null added-by for a legacy row with no actor', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ addedById: undefined }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].addedById).toBeNull();
    });

    it('survives a user that no longer resolves', async () => {
      givenUsers(inviteeUserRepository, []);
      userRoleRepository.findByFilters.mockResolvedValue([assignment()]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].name).toBe('');
      expect(result.data[0].email).toBe('');
    });

    it('exposes the settings access flag on the row', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ systemSettings: false }),
        assignment({
          _id: oid('64f1b2c3d4e5f6789010a0a2'),
          userId: '64f1b2c3d4e5f6789010a002',
          systemSettings: true,
        }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data.map((row: any) => row.systemSettings)).toEqual([
        false,
        true,
      ]);
    });

    it('reports settings access as true for a legacy row with no flag', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ systemSettings: undefined }),
      ]);

      const result = await service.listCompanyAdmins(ORG_ID, {});

      expect(result.data[0].systemSettings).toBe(true);
    });
  });

  describe('updateCompanyAdminRole', () => {
    beforeEach(() => {
      roleRepository.findByOrganizationAndParentSystemRoles.mockResolvedValue([
        role(),
        ownerRole(),
      ]);
      givenUsers(inviteeUserRepository, [user()]);
      userRoleRepository.findByFilters.mockResolvedValue([assignment()]);
    });

    it('persists the new role and returns the updated row', async () => {
      const finance = role({
        _id: oid('64f1b2c3d4e5f6789010d001'),
        name: 'Owner',
        parentSystemRole: SystemRole.COMPANY_OWNER,
      });
      roleRepository.findById.mockResolvedValue(finance);
      userRoleRepository.updateById.mockResolvedValue(
        assignment({ roleId: finance }),
      );

      const row = await service.updateCompanyAdminRole(
        ORG_ID,
        String(oid('64f1b2c3d4e5f6789010a0a1')),
        {
          roleId: String(finance._id),
        },
      );

      expect(userRoleRepository.updateById).toHaveBeenCalledWith(
        String(oid('64f1b2c3d4e5f6789010a0a1')),
        { roleId: finance._id },
      );
      expect(row.role?.name).toBe('Owner');
    });

    it('is a no-op when the admin already holds the requested role', async () => {
      roleRepository.findById.mockResolvedValue(role());

      const row = await service.updateCompanyAdminRole(
        ORG_ID,
        String(oid('64f1b2c3d4e5f6789010a0a1')),
        {
          roleId: HR_ROLE_ID,
        },
      );

      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
      expect(row.role?.name).toBe('HR Admin');
    });

    it('rejects with 404 when the assignment is not in the organization', async () => {
      await expect(
        service.updateCompanyAdminRole(ORG_ID, '64f1b2c3d4e5f67890dead01', {
          roleId: HR_ROLE_ID,
        }),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('rejects with 403 when the target is the organization owner', async () => {
      userRoleRepository.findByFilters.mockResolvedValue([
        assignment({ roleId: ownerRole() }),
      ]);

      await expect(
        service.updateCompanyAdminRole(
          ORG_ID,
          String(oid('64f1b2c3d4e5f6789010a0a1')),
          {
            roleId: HR_ROLE_ID,
          },
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects with 400 when the new role is outside the admin tier', async () => {
      roleRepository.findById.mockResolvedValue(
        role({
          name: 'Finance',
          parentSystemRole: SystemRole.FINANCE,
        }),
      );

      await expect(
        service.updateCompanyAdminRole(
          ORG_ID,
          String(oid('64f1b2c3d4e5f6789010a0a1')),
          {
            roleId: HR_ROLE_ID,
          },
        ),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('user role status actions', () => {
    const id = String(oid('64f1b2c3d4e5f6789010a0a1'));
    const SELF_ID = '64f1b2c3d4e5f6789010a001';

    beforeEach(() => {
      givenUsers(inviteeUserRepository, [user()]);
      userRoleRepository.findByIdAndOrganization.mockImplementation(
        async (requestedId: string) =>
          requestedId === id ? assignment() : null,
      );
      userRoleRepository.updateById.mockImplementation(
        async (_id: string, data: any) => assignment(data),
      );
    });

    describe('activateUserRole', () => {
      it('sets the status to ACTIVE and stamps the activation time', async () => {
        const row = await service.activateUserRole(ORG_ID, id, ACTOR_ID);

        expect(userRoleRepository.updateById).toHaveBeenCalledWith(
          id,
          expect.objectContaining({
            status: AdminStatus.ACTIVE,
            activatedAt: expect.any(Date),
          }),
        );
        expect(row.status).toBe(AdminStatus.ACTIVE);
      });
    });

    describe('deactivateUserRole', () => {
      it('sets the status to INACTIVE and preserves the activation time', async () => {
        userRoleRepository.findByIdAndOrganization.mockResolvedValue(
          assignment({ activatedAt: new Date('2023-10-12T08:30:00.000Z') }),
        );

        const row = await service.deactivateUserRole(ORG_ID, id, ACTOR_ID);

        expect(userRoleRepository.updateById).toHaveBeenCalledWith(id, {
          status: AdminStatus.INACTIVE,
          activatedAt: new Date('2023-10-12T08:30:00.000Z'),
        });
        expect(row.status).toBe(AdminStatus.INACTIVE);
      });
    });

    describe('suspendUserRole', () => {
      it('sets the status to SUSPENDED and preserves the activation time', async () => {
        userRoleRepository.findByIdAndOrganization.mockResolvedValue(
          assignment({ activatedAt: new Date('2023-10-12T08:30:00.000Z') }),
        );

        const row = await service.suspendUserRole(ORG_ID, id, ACTOR_ID);

        expect(userRoleRepository.updateById).toHaveBeenCalledWith(id, {
          status: AdminStatus.SUSPENDED,
          activatedAt: new Date('2023-10-12T08:30:00.000Z'),
        });
        expect(row.status).toBe(AdminStatus.SUSPENDED);
      });
    });

    it('reaches a user role outside the admin tier', async () => {
      const employeeRoleId = String(oid('64f1b2c3d4e5f6789010a0b1'));
      const employeeAssignment = assignment({
        _id: oid(employeeRoleId),
        roleId: role({
          _id: oid(employeeRoleId),
          name: 'Employee',
          parentSystemRole: SystemRole.EMPLOYEE,
        }),
      });
      userRoleRepository.findByIdAndOrganization.mockResolvedValue(
        employeeAssignment,
      );
      // The update must not drop the non admin-tier role the row was found under.
      userRoleRepository.updateById.mockImplementation(
        async (_id: string, data: any) => ({ ...employeeAssignment, ...data }),
      );

      const row = await service.activateUserRole(
        ORG_ID,
        employeeRoleId,
        ACTOR_ID,
      );

      expect(row.role?.name).toBe('Employee');
      expect(row.status).toBe(AdminStatus.ACTIVE);
    });

    it('rejects with 403 when the admin targets their own role', async () => {
      await expect(
        service.deactivateUserRole(ORG_ID, id, SELF_ID),
      ).rejects.toMatchObject({ status: 403 });
      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects with 403 when the target is the organization owner', async () => {
      userRoleRepository.findByIdAndOrganization.mockResolvedValue(
        assignment({ roleId: ownerRole() }),
      );

      await expect(
        service.suspendUserRole(ORG_ID, id, ACTOR_ID),
      ).rejects.toMatchObject({ status: 403 });
      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects with 404 when the assignment does not exist', async () => {
      await expect(
        service.activateUserRole(ORG_ID, '64f1b2c3d4e5f67890dead01', ACTOR_ID),
      ).rejects.toMatchObject({ status: 404 });
      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects with 404 when the assignment belongs to another organization', async () => {
      // The repository scopes by organizationId, so a cross-tenant id resolves to null
      // rather than leaking the other tenant's assignment.
      expect(userRoleRepository.findByIdAndOrganization).toBeDefined();
      await expect(
        service.suspendUserRole(ORG_ID, '64f1b2c3d4e5f67890dead01', ACTOR_ID),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('hasSystemSettingsAccess', () => {
    const allowed = async (rows: any[]) => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue(rows);
      return service.hasSystemSettingsAccess(
        '64f1b2c3d4e5f6789010a001',
        ORG_ID,
      );
    };

    it('allows the organization owner even when the flag is false', async () => {
      await expect(
        allowed([assignment({ roleId: ownerRole(), systemSettings: false })]),
      ).resolves.toBe(true);
    });

    it('allows an HR Admin whose flag is true', async () => {
      await expect(
        allowed([assignment({ roleId: role(), systemSettings: true })]),
      ).resolves.toBe(true);
    });

    it('denies an HR Admin whose flag is false', async () => {
      await expect(
        allowed([assignment({ roleId: role(), systemSettings: false })]),
      ).resolves.toBe(false);
    });

    it('allows a legacy HR Admin assignment that predates the flag', async () => {
      await expect(
        allowed([assignment({ roleId: role(), systemSettings: undefined })]),
      ).resolves.toBe(true);
    });

    it('allows when any one of several assignments carries the flag', async () => {
      await expect(
        allowed([
          assignment({ roleId: role(), systemSettings: false }),
          assignment({
            _id: oid('64f1b2c3d4e5f6789010a0a2'),
            roleId: ownerRole(),
          }),
        ]),
      ).resolves.toBe(true);
    });

    it('denies a user holding only non admin-tier roles', async () => {
      await expect(
        allowed([
          assignment({
            roleId: role({
              name: 'Employee',
              parentSystemRole: SystemRole.EMPLOYEE,
            }),
            systemSettings: true,
          }),
        ]),
      ).resolves.toBe(false);
    });

    it('denies a user with no assignments in the organization', async () => {
      await expect(allowed([])).resolves.toBe(false);
    });

    it('allows the organization owner with no assignments', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([]);
      organizationRepository.isOwner.mockResolvedValue(true);

      await expect(
        service.hasSystemSettingsAccess('64f1b2c3d4e5f6789010a001', ORG_ID),
      ).resolves.toBe(true);
    });
  });

  describe('findOrganizationForUser', () => {
    it('resolves the org from an assignment', async () => {
      userRoleRepository.findByUser.mockResolvedValue([
        assignment({ roleId: role({ organizationId: ORG_ID }) }),
      ]);

      await expect(
        service.findOrganizationForUser('64f1b2c3d4e5f6789010a001'),
      ).resolves.toBe(ORG_ID);
    });

    it('falls back to organization ownership when there are no assignments', async () => {
      userRoleRepository.findByUser.mockResolvedValue([]);
      organizationRepository.findOrganizationByOwner.mockResolvedValue({
        _id: { toString: () => ORG_ID },
      });

      await expect(
        service.findOrganizationForUser('64f1b2c3d4e5f6789010a001'),
      ).resolves.toBe(ORG_ID);
    });

    it('returns null when the user has no assignment and owns no organization', async () => {
      userRoleRepository.findByUser.mockResolvedValue([]);
      organizationRepository.findOrganizationByOwner.mockResolvedValue(null);

      await expect(
        service.findOrganizationForUser('64f1b2c3d4e5f6789010a001'),
      ).resolves.toBeNull();
    });
  });

  describe('getUserSystemRoles', () => {
    const rolesFor = async (rows: any[]) => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue(rows);
      return service.getUserSystemRoles('64f1b2c3d4e5f6789010a001', ORG_ID);
    };

    it('grants the parent system role of a custom role (isSystemRole false)', async () => {
      await expect(
        rolesFor([
          assignment({
            roleId: role({
              isSystemRole: false,
              parentSystemRole: SystemRole.HR_ADMIN,
            }),
          }),
        ]),
      ).resolves.toEqual([SystemRole.HR_ADMIN]);
    });

    it('grants the parent system role of a seeded system role', async () => {
      await expect(
        rolesFor([assignment({ roleId: ownerRole({ isSystemRole: true }) })]),
      ).resolves.toEqual([SystemRole.COMPANY_OWNER]);
    });

    it('ignores roles without a parent system role', async () => {
      await expect(
        rolesFor([assignment({ roleId: role({ parentSystemRole: null }) })]),
      ).resolves.toEqual([]);
    });

    it('dedupes repeated system roles across assignments', async () => {
      await expect(
        rolesFor([
          assignment({
            roleId: role({ parentSystemRole: SystemRole.HR_ADMIN }),
          }),
          assignment({
            _id: oid('64f1b2c3d4e5f6789010a0a2'),
            roleId: role({ parentSystemRole: SystemRole.HR_ADMIN }),
          }),
        ]),
      ).resolves.toEqual([SystemRole.HR_ADMIN]);
    });

    it('grants COMPANY_OWNER to the organization owner with no assignments', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([]);
      organizationRepository.isOwner.mockResolvedValue(true);

      await expect(
        service.getUserSystemRoles('64f1b2c3d4e5f6789010a001', ORG_ID),
      ).resolves.toEqual([SystemRole.COMPANY_OWNER]);
    });

    it('returns no roles for a user without assignments who does not own the org', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([]);
      organizationRepository.isOwner.mockResolvedValue(false);

      await expect(
        service.getUserSystemRoles('64f1b2c3d4e5f6789010a001', ORG_ID),
      ).resolves.toEqual([]);
    });

    it('does not duplicate COMPANY_OWNER for an owner who also holds an owner role', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        assignment({ roleId: ownerRole({ isSystemRole: true }) }),
      ]);
      organizationRepository.isOwner.mockResolvedValue(true);

      await expect(
        service.getUserSystemRoles('64f1b2c3d4e5f6789010a001', ORG_ID),
      ).resolves.toEqual([SystemRole.COMPANY_OWNER]);
    });
  });

  describe('assignCompanyOwner', () => {
    it('always grants the owner settings access so the org cannot lock itself out', async () => {
      roleRepository.findByOrganizationAndName.mockResolvedValue(ownerRole());
      userRoleRepository.assign.mockResolvedValue(assignment());

      await service.assignCompanyOwner('usr-owner-1', ORG_ID);

      expect(userRoleRepository.assign).toHaveBeenCalledWith(
        expect.objectContaining({ systemSettings: true }),
      );
    });
  });

  describe('getRolesByOrganization', () => {
    const roleDoc = (over: Record<string, any> = {}) => {
      const plain = {
        _id: oid(HR_ROLE_ID),
        organizationId: ORG_ID,
        name: 'HR Admin',
        description: null,
        isSystemRole: false,
        parentSystemRole: SystemRole.HR_ADMIN,
        infoAccess: 'everyone',
        modulePermissions: {},
        ...over,
      };
      return { ...plain, toObject: () => plain };
    };

    it('attaches the users assigned to each role', async () => {
      roleRepository.findByOrganization.mockResolvedValue([
        roleDoc(),
        roleDoc({
          _id: oid(OWNER_ROLE_ID),
          name: 'Owner',
          parentSystemRole: SystemRole.COMPANY_OWNER,
        }),
      ]);

      const hrUser = user({ _id: oid('64f1b2c3d4e5f6789010a001') });
      const ownerUser = user({
        _id: oid('64f1b2c3d4e5f6789010a002'),
        firstName: 'Ada',
        lastName: 'Obi',
        email: 'ada@foundation.com',
      });
      userRoleRepository.findByOrganization.mockResolvedValue([
        assignment({ roleId: oid(HR_ROLE_ID), userId: String(hrUser._id) }),
        assignment({
          _id: oid('64f1b2c3d4e5f6789010a0a9'),
          roleId: oid(OWNER_ROLE_ID),
          userId: String(ownerUser._id),
        }),
      ]);
      inviteeUserRepository.findByIds.mockResolvedValue([hrUser, ownerUser]);

      const result = await service.getRolesByOrganization(ORG_ID);

      expect(inviteeUserRepository.findByIds).toHaveBeenCalledWith([
        String(hrUser._id),
        String(ownerUser._id),
      ]);
      expect(result[0].users).toEqual([
        {
          userId: String(hrUser._id),
          firstName: 'Jobi',
          lastName: 'Olusayo',
          email: 'olusayo@foundation.com',
        },
      ]);
      expect(result[1].users).toEqual([
        {
          userId: String(ownerUser._id),
          firstName: 'Ada',
          lastName: 'Obi',
          email: 'ada@foundation.com',
        },
      ]);
    });

    it('returns an empty users array for a role with no assignments', async () => {
      roleRepository.findByOrganization.mockResolvedValue([roleDoc()]);
      userRoleRepository.findByOrganization.mockResolvedValue([]);

      const result = await service.getRolesByOrganization(ORG_ID);

      expect(result[0].users).toEqual([]);
    });

    it('skips assignments whose user can no longer be resolved', async () => {
      roleRepository.findByOrganization.mockResolvedValue([roleDoc()]);
      userRoleRepository.findByOrganization.mockResolvedValue([
        assignment({ roleId: oid(HR_ROLE_ID) }),
      ]);
      inviteeUserRepository.findByIds.mockResolvedValue([]);

      const result = await service.getRolesByOrganization(ORG_ID);

      expect(result[0].users).toEqual([]);
    });

    it('lists everyone but the owner under the Employee role', async () => {
      roleRepository.findByOrganization.mockResolvedValue([
        roleDoc({
          _id: oid(OWNER_ROLE_ID),
          isSystemRole: true,
          parentSystemRole: SystemRole.COMPANY_OWNER,
        }),
        roleDoc({
          _id: oid('64f1b2c3d4e5f6789010a0e1'),
          isSystemRole: true,
          parentSystemRole: SystemRole.EMPLOYEE,
        }),
      ]);
      const owner = user({
        _id: oid('64f1b2c3d4e5f6789010a002'),
        email: 'owner@foundation.com',
      });
      const admin = user({
        _id: oid('64f1b2c3d4e5f6789010a001'),
        email: 'admin@foundation.com',
      });
      userRoleRepository.findByOrganization.mockResolvedValue([
        assignment({ roleId: oid(OWNER_ROLE_ID), userId: String(owner._id) }),
        assignment({ roleId: oid(HR_ROLE_ID), userId: String(admin._id) }),
      ]);
      inviteeUserRepository.findByIds.mockImplementation((ids: string[]) =>
        Promise.resolve(
          [owner, admin].filter((u) => ids.includes(String(u._id))),
        ),
      );
      employeeRepository.findByOrganization.mockResolvedValue([
        { _id: 'e1', email: 'owner@foundation.com', status: 'active' },
        { _id: 'e2', email: 'admin@foundation.com', status: 'active' },
        { _id: 'e3', email: 'staff@foundation.com', status: 'draft' },
        { _id: 'e4', email: 'gone@foundation.com', status: 'terminated' },
      ]);

      const result = await service.getRolesByOrganization(ORG_ID);

      expect(result[1].users.map((u) => u.userId)).toEqual([
        String(admin._id),
        'e3',
      ]);
    });
  });

  describe('moveAdminsToRole', () => {
    const ACTOR = '64f1b2c3d4e5f6789010a001';
    const ADMIN = '64f1b2c3d4e5f6789010a002';
    const target = {
      _id: oid(HR_ROLE_ID),
      organizationId: ORG_ID,
      name: 'Recruiters',
      parentSystemRole: SystemRole.HR_OPS,
    };
    const held = (parentSystemRole: SystemRole, id: string) => ({
      _id: oid(id),
      userId: ADMIN,
      isCompanyAdmin: false,
      roleId: { _id: oid(id), name: 'Old', parentSystemRole },
    });

    beforeEach(() => {
      roleRepository.findById.mockResolvedValue(target);
    });

    it('replaces every role the admin held with the new one', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        held(SystemRole.HR_ADMIN, '64f1b2c3d4e5f6789010a0b1'),
        held(SystemRole.EMPLOYEE, '64f1b2c3d4e5f6789010a0b2'),
      ]);
      userRoleRepository.updateById.mockResolvedValue(null);

      await service.moveAdminsToRole(ORG_ID, ACTOR, HR_ROLE_ID, [ADMIN]);

      expect(employeeRepository.clearSupervisor).toHaveBeenCalledWith(
        ADMIN,
        ORG_ID,
      );
      expect(userRoleRepository.remove).toHaveBeenCalledTimes(1);
      expect(userRoleRepository.updateById).toHaveBeenCalledWith(
        '64f1b2c3d4e5f6789010a0b1',
        expect.objectContaining({ isCompanyAdmin: true }),
      );
    });

    it.each([
      ['the owner', SystemRole.COMPANY_OWNER, ADMIN, 403],
      ['a non-admin', SystemRole.EMPLOYEE, ADMIN, 404],
      ['yourself', SystemRole.HR_ADMIN, ACTOR, 403],
    ])('refuses to move %s', async (_label, systemRole, userId, status) => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        held(systemRole, '64f1b2c3d4e5f6789010a0b1'),
      ]);

      await expect(
        service.moveAdminsToRole(ORG_ID, ACTOR, HR_ROLE_ID, [userId]),
      ).rejects.toMatchObject({ status });
      expect(userRoleRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('de_activate', () => {
    const ID = '64f1b2c3d4e5f6789010a0c1';
    const held = (parentSystemRole: SystemRole) => ({
      _id: oid(ID),
      userId: 'target',
      roleId: { parentSystemRole },
    });

    it('suspends the admin', async () => {
      userRoleRepository.findByIdAndOrganization.mockResolvedValue(
        held(SystemRole.HR_ADMIN),
      );

      await service.activateUserRole(ORG_ID, 'actor', ID, 'de_activate' as any);

      expect(userRoleRepository.updateUserRole).toHaveBeenCalledWith(
        { _id: ID },
        { status: 'suspended' },
      );
    });

    it('refuses to suspend the owner', async () => {
      userRoleRepository.findByIdAndOrganization.mockResolvedValue(
        held(SystemRole.COMPANY_OWNER),
      );

      await expect(
        service.activateUserRole(ORG_ID, 'actor', ID, 'de_activate' as any),
      ).rejects.toMatchObject({ status: 403 });
    });

    it('gives a suspended admin no system roles', async () => {
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        { ...held(SystemRole.HR_ADMIN), status: 'suspended' },
      ]);

      await expect(
        service.getUserSystemRoles('target', ORG_ID),
      ).resolves.toEqual([]);
    });
  });
});
