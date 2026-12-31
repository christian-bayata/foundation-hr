import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { SettingsDomainOrganisationService } from '../../generic/setting/domain/settings.domain.organisation.service';
import { AuditLogService } from '../../generic/audit-log/audit-log.service';
import { EmployeeChangeService } from './employee-change.service';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../../../common/response/app-exception';
import { EmailService } from '../../../email/email.service';
import { EmployeeRepository } from './repository/employee.repository';
import { EmployeeUtility } from './repository/employee.utility';
import { EmployeeService } from './employee.service';
import { EmployeeStatus } from './enum/employee.enum';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { NotificationService } from '../../generic/notification/notification.service';

const INVITE_ID = '64f1b2c3d4e5f678901234ab';
const ORG_ID = '64f1b2c3d4e5f678901234ac';
const ADMIN_ID = '64f1b2c3d4e5f678901234ad';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

/** A record as Mongoose returns it: readable, and convertible with toObject. */
const asDocument = (data: Record<string, any>) => ({
  ...data,
  toObject: () => data,
});

const mockGetWorkflow = jest.fn<AnyPromiseFn>();
const mockAuditRecord = jest.fn<AnyPromiseFn>();

describe('EmployeeService', () => {
  let service: EmployeeService;
  let employeeRepository: {
    create: jest.Mock<AnyPromiseFn>;
    findOne: jest.Mock<AnyPromiseFn>;
    findByEmployeeId: jest.Mock<AnyPromiseFn>;
    findByEmail: jest.Mock<AnyPromiseFn>;
    findByEmailWithPassword: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    findByOrganization: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
    updateByEmployeeId: jest.Mock<AnyPromiseFn>;
    updateEmployee: jest.Mock<AnyPromiseFn>;
    paginatedQuery: jest.Mock<AnyPromiseFn>;
  };
  let emailService: { brevoEmailDispatcher: jest.Mock<AnyPromiseFn> };
  let employeeUtility: { generateUniqueId: jest.Mock; encrypt: jest.Mock };
  let configService: { get: jest.Mock<(key: string) => string> };
  let organizationRepository: {
    findOrg: jest.Mock<AnyPromiseFn>;
    findBySlug: jest.Mock<AnyPromiseFn>;
  };
  let userRepository: {
    findUser: jest.Mock<AnyPromiseFn>;
    updateUser: jest.Mock<AnyPromiseFn>;
  };
  let notificationService: { dispatch: jest.Mock<AnyPromiseFn> };
  const leaveRequestRepository = {
    findOnLeaveEmployeeIds: jest.fn<AnyPromiseFn>(async () => []),
  };

  let userRoleRepository: Record<string, jest.Mock<any>>;
  beforeEach(async () => {
    userRoleRepository = {
      findByUserAndOrganization: jest.fn<any>().mockResolvedValue([]),
    };
    jest.clearAllMocks();

    employeeRepository = {
      create: jest.fn<AnyPromiseFn>(),
      findOne: jest.fn<AnyPromiseFn>(),
      findByEmployeeId: jest.fn<AnyPromiseFn>(),
      findByEmail: jest.fn<AnyPromiseFn>(),
      findByEmailWithPassword: jest.fn<AnyPromiseFn>(),
      findById: jest.fn<AnyPromiseFn>(),
      findByOrganization: jest.fn<AnyPromiseFn>(),
      updateById: jest.fn<AnyPromiseFn>(),
      updateByEmployeeId: jest.fn<AnyPromiseFn>(),
      updateEmployee: jest.fn<AnyPromiseFn>(),
      paginatedQuery: jest.fn<AnyPromiseFn>(),
    };
    emailService = {
      brevoEmailDispatcher: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(undefined),
    };
    employeeUtility = {
      generateUniqueId: jest.fn(() => 'UNIQUEID123'),
      encrypt: jest.fn((value: unknown) => `encrypted-${String(value)}`),
    };
    configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          FRONTEND_URL: 'http://localhost:3000',
          RESET_TOKEN_TTL: '30',
        };
        return map[key];
      }),
    };
    organizationRepository = {
      findOrg: jest.fn<AnyPromiseFn>(),
      findBySlug: jest.fn<AnyPromiseFn>(),
    };
    userRepository = {
      findUser: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
      updateUser: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
    };
    notificationService = {
      dispatch: jest.fn<AnyPromiseFn>().mockResolvedValue(null),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      providers: [
        EmployeeService,
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: OrganizationRepository, useValue: organizationRepository },
        { provide: EmployeeUtility, useValue: employeeUtility },
        { provide: EmailService, useValue: emailService },
        { provide: ConfigService, useValue: configService },
        { provide: UserRepository, useValue: userRepository },
        {
          provide: JobTitleRepository,
          useValue: { findByOrganization: async () => [] },
        },
        {
          provide: OrganizationDepartmentRepository,
          useValue: { findByOrganization: async () => [] },
        },
        {
          provide: UserRoleRepository,
          useValue: userRoleRepository,
        },
        { provide: NotificationService, useValue: notificationService },
        {
          provide: SettingsDomainOrganisationService,
          useValue: { getEmployeeWorkflow: mockGetWorkflow },
        },
        { provide: AuditLogService, useValue: { record: mockAuditRecord } },
        {
          provide: LeaveRequestRepository,
          useValue: leaveRequestRepository,
        },
        {
          provide: EmployeeChangeService,
          useValue: {
            lastPromotionDate: async () => null,
            recordFromUpdate: async () => undefined,
            listActivities: async () => ({ data: [] }),
            changeRole: async () => undefined,
            changeSalary: async () => undefined,
          },
        },
      ],
    }).compile();

    service = module.get<EmployeeService>(EmployeeService);
  });

  describe('createEmployee', () => {
    const dto = {
      employeeType: 'employee',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      employmentDate: '2024-01-15',
      contractDuration: 'indefinite',
      jobType: 'full_time',
      workMode: 'hybrid',
      departmentCode: 'engineering',
      jobTitleCode: 'ENG123',
    };

    it('creates a draft employee with basic info and contract details', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        ...dto,
        employmentDate: new Date(dto.employmentDate),
        status: EmployeeStatus.DRAFT,
      });

      const result: any = await service.createEmployee(dto as any);

      expect(employeeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeType: 'employee',
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          employeeUniqueId: 'UNIQUEID123',
          employmentDate: expect.any(Date),
          contractDuration: 'indefinite',
          jobType: 'full_time',
          workMode: 'hybrid',
          departmentCode: 'engineering',
          jobTitleCode: 'ENG123',
          status: EmployeeStatus.PENDING,
        }),
      );
      expect(result.status).toBe(EmployeeStatus.DRAFT);
    });

    it('completes the details of an invited employee when inviteId is provided', async () => {
      const invited = {
        _id: INVITE_ID,
        email: 'john@example.com',
        status: EmployeeStatus.DRAFT,
      };
      employeeRepository.findById.mockResolvedValue(invited);
      employeeRepository.updateById.mockResolvedValue({
        ...invited,
        ...dto,
        employmentDate: new Date(dto.employmentDate),
      });

      const result: any = await service.createEmployee({
        ...dto,
        inviteId: INVITE_ID,
      } as any);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({
          firstName: 'John',
          employeeType: 'employee',
          employmentDate: expect.any(Date),
          departmentCode: 'engineering',
        }),
      );
      expect(result.firstName).toBe('John');
    });

    it('throws 400 when the invite email does not match', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'other@example.com',
        status: EmployeeStatus.DRAFT,
      });

      await expect(
        service.createEmployee({ ...dto, inviteId: INVITE_ID } as any),
      ).rejects.toThrow(AppException);
    });

    it('throws 400 when the invited employee is already active', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        status: EmployeeStatus.ACTIVE,
      });

      await expect(
        service.createEmployee({ ...dto, inviteId: INVITE_ID } as any),
      ).rejects.toThrow(AppException);
    });

    it('throws 409 when the email already exists', async () => {
      employeeRepository.findOne.mockResolvedValue({ email: dto.email });

      await expect(service.createEmployee(dto as any)).rejects.toThrow(
        AppException,
      );
    });

    it('throws 409 when the create hits a duplicate key', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockRejectedValue({ code: 11000 });

      await expect(service.createEmployee(dto as any)).rejects.toThrow(
        AppException,
      );
    });
  });

  describe('getEmployee', () => {
    it('returns the employee', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
      });

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result).toEqual({
        _id: INVITE_ID,
        supervisor: null,
        lastPromotionDate: null,
      });
    });

    it('never returns the refresh tokens or the reset token', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        refreshTokens: [{ tokenHash: 'x' }],
        resetToken: 'secret',
      });

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result).not.toHaveProperty('refreshTokens');
      expect(result).not.toHaveProperty('resetToken');
    });

    it('leaves out the unused line manager fields', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        lineManagerId: '64f1b2c3d4e5f678901234ad',
      });

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result).not.toHaveProperty('lineManagerId');
      expect(result).not.toHaveProperty('lineManager');
    });

    it('resolves the supervisor from the admin user record', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        supervisorId: 'admin1',
        organizationId: 'org123',
      });
      userRepository.findUser.mockResolvedValue({
        _id: 'admin1',
        firstName: 'Mike',
        lastName: 'Ross',
        email: 'mike@example.com',
      });
      employeeRepository.findOne.mockResolvedValue(null);

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result.supervisor).toEqual({
        id: 'admin1',
        name: 'Mike Ross',
        avatar: null,
        avatarUrl: null,
      });
    });

    it('throws 404 when not found', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      await expect(service.getEmployee(INVITE_ID)).rejects.toThrow(
        AppException,
      );
    });

    it('resolves supervisor into an { id, name, avatar } object', async () => {
      employeeRepository.findById.mockResolvedValue(
        asDocument({
          _id: INVITE_ID,
          firstName: 'Jane',
          lastName: 'Smith',
          supervisorId: '64f1b2c3d4e5f678901234ac',
        }),
      );
      userRepository.findUser.mockResolvedValue({
        _id: '64f1b2c3d4e5f678901234ac',
        firstName: 'Mike',
        lastName: 'Ross',
        email: 'mike@example.com',
        avatarUrl: 'https://avatar.example.com/mike.png',
      });

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result.supervisor).toEqual({
        id: '64f1b2c3d4e5f678901234ac',
        name: 'Mike Ross',
        avatar: 'https://avatar.example.com/mike.png',
        avatarUrl: 'https://avatar.example.com/mike.png',
      });
    });

    it('returns supervisor null when no supervisor is assigned', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        toObject: () => ({ _id: INVITE_ID }),
      });

      const result: any = await service.getEmployee(INVITE_ID);

      expect(result.supervisor).toBeNull();
    });
  });

  describe('listEmployees', () => {
    const toDoc = (data: any) => ({
      _id: data._id,
      toObject: () => data,
    });

    it('leaves private fields out and keeps only location details', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [
          {
            _id: INVITE_ID,
            salary: 1000,
            financeInformation: {},
            documents: [],
            resetToken: {},
            personalDetails: { nationality: 'Nigerian', phone: '080' },
            location: 'Kano',
            homeAddress: { state: 'Lagos', country: 'Nigeria' },
          },
        ],
        total: 1,
      });

      const { data }: any = await service.listEmployees({});

      expect(data[0].location).toBe('Lagos');
      expect(data[0]).not.toHaveProperty('salary');
      expect(data[0]).not.toHaveProperty('financeInformation');
      expect(data[0]).not.toHaveProperty('documents');
      expect(data[0]).not.toHaveProperty('resetToken');
      expect(data[0].personalDetails).toEqual({
        state: 'Lagos',
        country: 'Nigeria',
        stateOfOrigin: null,
        nationality: 'Nigerian',
      });
    });

    it('resolves each employee supervisor into an { id, name, avatar } object', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [
          asDocument({
            _id: INVITE_ID,
            firstName: 'Jane',
            lastName: 'Smith',
            supervisorId: '64f1b2c3d4e5f678901234ac',
          }),
          asDocument({
            _id: 'other-id',
            firstName: 'Lonely',
            lastName: 'Root',
            supervisorId: null,
          }),
        ],
        total: 2,
      });
      userRepository.findUser.mockResolvedValue({
        _id: '64f1b2c3d4e5f678901234ac',
        firstName: 'Mike',
        lastName: 'Ross',
        email: 'mike@example.com',
        avatarUrl: 'https://avatar.example.com/mike.png',
      });

      const result: any = await service.listEmployees({
        organizationId: ORG_ID,
      } as any);

      expect(result.data[0].supervisor).toEqual({
        id: '64f1b2c3d4e5f678901234ac',
        name: 'Mike Ross',
        avatar: 'https://avatar.example.com/mike.png',
        avatarUrl: 'https://avatar.example.com/mike.png',
      });
      expect(result.data[1].supervisor).toBeNull();
      expect(result.count).toBe(2);
    });
  });

  describe('updateEmployeeDetails', () => {
    const user = {
      userId: ADMIN_ID,
      email: 'admin@example.com',
      employeeId: INVITE_ID,
    };

    it('stops an employee from choosing their own line manager', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: INVITE_ID,
        organizationId: 'org123',
        toObject: () => ({ _id: INVITE_ID }),
      });

      await expect(
        service.updateEmployeeDetails(
          INVITE_ID,
          { lineManagerId: '64f1b2c3d4e5f678901234ad' } as any,
          { userId: INVITE_ID, email: 'a@b.com', employeeId: INVITE_ID },
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects job title, department and salary, which have their own endpoints', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: INVITE_ID,
        organizationId: 'org123',
        toObject: () => ({ _id: INVITE_ID }),
      });

      for (const change of [
        { jobTitleCode: 'JT1' },
        { departmentCode: 'D1' },
        { salary: 100 },
        { salaryCurrency: 'USD' },
      ]) {
        await expect(
          service.updateEmployeeDetails(
            INVITE_ID,
            change as any,
            {
              userId: ADMIN_ID,
              adminUserId: ADMIN_ID,
              email: 'a@b.com',
            } as any,
          ),
        ).rejects.toMatchObject({ status: 400 });
      }
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it("refuses an HOD as someone's line manager", async () => {
      employeeRepository.findOne.mockResolvedValue(
        asDocument({ _id: INVITE_ID, organizationId: 'org123' }),
      );
      userRoleRepository.findByUserAndOrganization.mockResolvedValue([
        {
          status: 'active',
          roleId: {
            isSystemRole: true,
            parentSystemRole: 'head_of_department',
          },
        },
      ]);

      await expect(
        service.updateEmployeeDetails(
          INVITE_ID,
          { supervisorId: '64f1b2c3d4e5f678901234ad' } as any,
          { userId: 'a', adminUserId: 'a', organizationId: 'org123' } as any,
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it.each([
      ['ada@example.com', 'ada@example.com'],
      [null, null],
      ['', null],
    ])('saves personal email %p as %p', async (personalEmail, saved) => {
      employeeRepository.findOne.mockResolvedValue(
        asDocument({ _id: INVITE_ID }),
      );

      await service.updateEmployeeDetails(
        INVITE_ID,
        { personalEmail } as any,
        user,
      );

      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        personalEmail: saved,
      });
    });

    it('merges nested profile sections and replaces contacts', async () => {
      employeeRepository.findOne.mockResolvedValue(
        asDocument({
          _id: INVITE_ID,
          status: EmployeeStatus.ACTIVE,
          personalDetails: {
            phone: '08012345678',
            dateOfBirth: null,
            nationality: 'Nigerian',
          },
          homeAddress: {
            address: '1 Marina Road',
            country: 'Ghana',
            state: 'Accra',
          },
          academicInfo: null,
          financeInformation: {
            bankDetails: { bank: 'GTBank', accountNumber: '123' },
            pensionDetails: null,
            taxDetails: { tin: 'TIN-1' },
          },
          contacts: [{ type: 'guarantor', fullName: 'Old Contact' }],
        }),
      );
      employeeRepository.updateById.mockResolvedValue({ _id: INVITE_ID });

      await service.updateEmployeeDetails(
        INVITE_ID,
        {
          firstName: 'Jane',
          personalDetails: {
            phone: '',
            dateOfBirth: '1990-01-02',
            maritalStatus: 'single',
          },
          homeAddress: { country: 'Nigeria' },
          academicInfo: { institution: 'University of Lagos' },
          financeInformation: {
            bankDetails: { accountNumber: '456' },
            taxDetails: { stateOfResidence: 'Lagos', taxJurisdiction: 'State' },
          },
          contacts: [
            {
              type: 'emergency_contact',
              fullName: 'New Contact',
              phone: '08087654321',
            },
          ],
        } as any,
        user,
      );

      const update = employeeRepository.updateById.mock.calls[0][1] as any;

      expect(update.firstName).toBe('Jane');
      expect(update.personalDetails).toEqual({
        phone: null,
        dateOfBirth: new Date('1990-01-02'),
        nationality: 'Nigerian',
        maritalStatus: 'single',
      });
      expect(update.homeAddress).toEqual({
        address: '1 Marina Road',
        country: 'Nigeria',
        state: 'Accra',
      });
      expect(update.academicInfo).toEqual({
        institution: 'University of Lagos',
      });
      expect(update.financeInformation).toEqual({
        bankDetails: { bank: 'GTBank', accountNumber: '456' },
        pensionDetails: null,
        taxDetails: {
          tin: 'TIN-1',
          stateOfResidence: 'Lagos',
          taxJurisdiction: 'State',
        },
      });
      expect(update.contacts).toEqual([
        {
          type: 'emergency_contact',
          fullName: 'New Contact',
          phone: '08087654321',
        },
      ]);
    });

    it('only updates scalar fields when no profile section is supplied', async () => {
      employeeRepository.findOne.mockResolvedValue(
        asDocument({
          _id: INVITE_ID,
          status: EmployeeStatus.ACTIVE,
          personalDetails: { phone: '08012345678' },
        }),
      );
      employeeRepository.updateById.mockResolvedValue({ _id: INVITE_ID });

      await service.updateEmployeeDetails(
        INVITE_ID,
        { firstName: 'Jane' } as any,
        user,
      );

      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        firstName: 'Jane',
      });
    });

    it('updates finance information and replaces documents', async () => {
      employeeRepository.findOne.mockResolvedValue(
        asDocument({
          _id: INVITE_ID,
          status: EmployeeStatus.ACTIVE,
          financeInformation: null,
          documents: [],
        }),
      );
      employeeRepository.updateById.mockResolvedValue({ _id: INVITE_ID });

      await service.updateEmployeeDetails(
        INVITE_ID,
        {
          financeInformation: {
            bankDetails: { bank: 'First bank', accountNumber: '0123456789' },
          },
          documents: [
            {
              name: 'National ID',
              uploadedBy: INVITE_ID,
              type: 'national_id',
              uploadDate: '2024-01-01',
              url: 'https://example.com/id.pdf',
            },
          ],
        } as any,
        user,
      );

      const update = employeeRepository.updateById.mock.calls[0][1] as any;

      expect(update.financeInformation).toEqual({
        bankDetails: { bank: 'First bank', accountNumber: '0123456789' },
      });
      expect(update.documents).toEqual([
        {
          name: 'National ID',
          uploadedBy: INVITE_ID,
          type: 'national_id',
          uploadDate: new Date('2024-01-01'),
          url: 'https://example.com/id.pdf',
        },
      ]);
    });
  });

  describe('saveDraft', () => {
    it('persists the provided fields and marks the employee as a draft', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        status: EmployeeStatus.DRAFT,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        firstName: 'Jane',
        status: EmployeeStatus.DRAFT,
      });

      const result: any = await service.saveDraft(INVITE_ID, {
        firstName: 'Jane',
      } as any);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        firstName: 'Jane',
        status: EmployeeStatus.DRAFT,
      });
      expect(result.status).toBe(EmployeeStatus.DRAFT);
    });

    it('updates fields but preserves ACTIVE status', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        status: EmployeeStatus.ACTIVE,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        firstName: 'Jane',
        status: EmployeeStatus.ACTIVE,
      });

      const result: any = await service.saveDraft(INVITE_ID, {
        firstName: 'Jane',
      } as any);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        firstName: 'Jane',
      });
      expect(result.status).toBe(EmployeeStatus.ACTIVE);
    });

    it('throws 404 when not found', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      await expect(service.saveDraft(INVITE_ID, {} as any)).rejects.toThrow(
        AppException,
      );
    });
  });

  describe('initializeOnboarding', () => {
    it('snapshots the organization workflow onto the employee', async () => {
      employeeRepository.findById.mockResolvedValue({ _id: 'emp1' });
      employeeRepository.updateById.mockResolvedValue({});
      mockGetWorkflow.mockResolvedValue({
        onboarding: [
          {
            id: 's1',
            stepName: 'Adding and inviting new employee',
            isSystem: true,
            completionRequirements: [{ step: 'Invite' }],
          },
          {
            id: 's2',
            stepName: 'Right to work check',
            dueDate: '1_day_after_joining',
            attachmentUrls: ['https://example.com/guide.pdf'],
            completionRequirements: [{ step: 'Upload' }],
          },
        ],
      });

      const steps: any[] = await service.initializeOnboarding('emp1', 'org1');

      expect(steps).toHaveLength(2);
      expect(steps[0].startedAt).toBeInstanceOf(Date);
      expect(steps[1].startedAt).toBeNull();
      expect(steps[1].dueDate).toBe('1_day_after_joining');
      expect(steps[1].completionRequirements[0].isCompleted).toBe(false);
      expect(mockGetWorkflow).toHaveBeenCalledWith('org1');
      expect(employeeRepository.updateById).toHaveBeenCalledWith('emp1', {
        employeeOnboardingSteps: steps,
      });
    });

    it('throws when the employee does not exist', async () => {
      employeeRepository.findById.mockResolvedValue(null);
      await expect(
        service.initializeOnboarding('emp1', 'org1'),
      ).rejects.toThrow();
    });
  });

  describe('inviteEmployees', () => {
    const organization = { _id: ORG_ID, slug: 'acme', name: 'Acme Inc' };

    it('sets the link expiry, moves a draft to pending and emails the invite', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
      });
      organizationRepository.findOrg.mockResolvedValue(organization);

      const result: any = await service.inviteEmployees(
        ['John@Example.com'],
        'org123',
      );

      expect(employeeRepository.updateEmployee).toHaveBeenCalledWith(
        { email: 'john@example.com' },
        { inviteExpiresAt: expect.any(Date) },
      );
      // Filtered on draft, so someone who already joined keeps their status.
      expect(employeeRepository.updateEmployee).toHaveBeenCalledWith(
        { email: 'john@example.com', status: EmployeeStatus.DRAFT },
        { status: EmployeeStatus.PENDING },
      );
      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'john@example.com',
          subject: expect.stringContaining('invited you to Foundation HR'),
          html: expect.stringContaining('orgSlug=acme'),
        }),
      );
      expect(result).toEqual({
        invited: [{ email: 'john@example.com' }],
        skipped: [],
        failed: [],
      });
    });

    it('emails each address once when it is listed twice', async () => {
      organizationRepository.findOrg.mockResolvedValue(organization);

      const result: any = await service.inviteEmployees(
        ['john@example.com', ' John@example.com ', 'jane@example.com'],
        'org123',
      );

      expect(emailService.brevoEmailDispatcher).toHaveBeenCalledTimes(2);
      expect(result.invited).toEqual([
        { email: 'john@example.com' },
        { email: 'jane@example.com' },
      ]);
    });

    it('reports emails that fail to dispatch without stopping the rest', async () => {
      organizationRepository.findOrg.mockResolvedValue(organization);
      emailService.brevoEmailDispatcher
        .mockRejectedValueOnce(new Error('SMTP down'))
        .mockResolvedValueOnce(undefined);

      const result: any = await service.inviteEmployees(
        ['jane@example.com', 'john@example.com'],
        'org123',
      );

      expect(result.failed).toEqual([{ email: 'jane@example.com' }]);
      expect(result.invited).toEqual([{ email: 'john@example.com' }]);
    });

    it('throws 400 when the organization ID is missing', async () => {
      await expect(
        service.inviteEmployees(['john@example.com']),
      ).rejects.toThrow(AppException);
    });

    it('marks step 1 ("Adding and inviting new employee") as completed when inviting', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        employeeOnboardingSteps: [
          {
            stepId: 'step-1',
            stepName: 'Adding and inviting new employee',
            isCompleted: false,
            startedAt: null,
            completedAt: null,
            completionRequirements: [
              {
                step: 'Admin adds employment details',
                isCompleted: false,
                completedAt: null,
              },
              {
                step: 'Admin invites employees to Foundation HR',
                isCompleted: false,
                completedAt: null,
              },
            ],
          },
          {
            stepId: 'step-2',
            stepName: 'Self-enrolment',
            isCompleted: false,
            startedAt: null,
            completedAt: null,
            completionRequirements: [],
          },
        ],
      });
      employeeRepository.updateEmployee.mockResolvedValue(undefined);
      organizationRepository.findOrg.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
        name: 'Acme Inc',
      });

      await service.inviteEmployees(['john@example.com'], ORG_ID);

      const updateWithSteps = employeeRepository.updateEmployee.mock.calls.find(
        (args) => args[1] && args[1].employeeOnboardingSteps,
      );
      expect(updateWithSteps).toBeDefined();
      const steps = (updateWithSteps as any)[1]
        .employeeOnboardingSteps as any[];
      expect(steps[0].stepName).toBe('Adding and inviting new employee');
      expect(steps[0].isCompleted).toBe(true);
      expect(steps[0].completedAt).toBeInstanceOf(Date);
      expect(steps[0].startedAt).toBeInstanceOf(Date);
      expect(
        steps[0].completionRequirements.every((r: any) => r.isCompleted),
      ).toBe(true);
      expect(
        steps[0].completionRequirements.every((r: any) => r.completedAt),
      ).toBe(true);
      // Step 2 remains untouched
      expect(steps[1].isCompleted).toBe(false);
    });
  });

  describe('contractors', () => {
    const file = {
      url: 'https://res.cloudinary.com/x/contract.pdf',
      publicId: 'contracts/abc123',
      fileName: 'Ada contract.pdf',
      format: 'pdf',
      size: 284311,
    };
    const details = {
      contractType: 'individual',
      contractId: 'CTR-0012',
      contractDate: '2026-12-15T00:00:00.000Z',
      invoicing: 'automatic',
      contractOption: 'foundation_hr',
      contractBody: 'Agreement on {{contract_date}} with {{first_name}}',
      finalContract: null,
      scopeOfWork: 'Build the site',
      contractFee: 450000,
      contractFeeCurrency: 'ngn',
    };
    const contractor = {
      employeeType: 'contractor',
      firstName: 'Ada',
      lastName: 'Okafor',
      email: 'ada@email.com',
      contractDuration: '6M',
      workMode: 'remote',
    };

    it('creates a contractor without employee-only fields and saves contractDetails', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({});

      await service.createEmployee({
        ...contractor,
        contractDetails: details,
      } as any);

      const saved: any = employeeRepository.create.mock.calls[0][0];
      expect(saved.contractDetails).toMatchObject({
        contractOption: 'foundation_hr',
        contractBody: details.contractBody,
        finalContract: null,
        contractFee: 450000,
        contractFeeCurrency: 'NGN',
      });
      expect(saved.contractDetails.contractDate).toBeInstanceOf(Date);
    });

    it('requires the uploaded file for an own contract and rejects one for foundation_hr', async () => {
      employeeRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createEmployee({
          ...contractor,
          contractDetails: {
            ...details,
            contractOption: 'own',
            contractBody: null,
          },
        } as any),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        service.createEmployee({
          ...contractor,
          contractDetails: { ...details, finalContract: file },
        } as any),
      ).rejects.toMatchObject({ status: 400 });

      employeeRepository.create.mockResolvedValue({});
      await service.createEmployee({
        ...contractor,
        contractDetails: {
          ...details,
          contractOption: 'own',
          contractBody: null,
          finalContract: file,
        },
      } as any);
      expect(
        (employeeRepository.create.mock.calls[0][0] as any).contractDetails
          .finalContract,
      ).toMatchObject({ publicId: 'contracts/abc123' });
    });

    it('rejects contractDetails for a regular employee', async () => {
      employeeRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createEmployee({
          ...contractor,
          employeeType: 'employee',
          contractDetails: details,
        } as any),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('keeps the body and signed contract when an edit tries to change them', async () => {
      const stored = {
        ...details,
        contractDate: new Date(details.contractDate),
        contractFeeCurrency: 'NGN',
        finalContract: file,
      };
      employeeRepository.findOne.mockResolvedValue({
        _id: INVITE_ID,
        employeeType: 'contractor',
        contractDetails: stored,
        toObject: () => ({ _id: INVITE_ID, employeeType: 'contractor' }),
      });
      employeeRepository.updateById.mockResolvedValue({});

      await service.updateEmployeeDetails(
        INVITE_ID,
        {
          contractDetails: {
            contractBody: 'Changed text',
            finalContract: null,
            contractFee: 500000,
          },
        } as any,
        { userId: ADMIN_ID, adminUserId: ADMIN_ID, email: 'a@b.com' } as any,
      );

      const update: any = employeeRepository.updateById.mock.calls[0][1];
      expect(update.contractDetails.contractBody).toBe(details.contractBody);
      expect(update.contractDetails.finalContract).toMatchObject({
        publicId: 'contracts/abc123',
      });
      expect(update.contractDetails.contractFee).toBe(500000);
    });

    it('saves the signed contract once, only for a foundation_hr contract', async () => {
      const base = {
        _id: INVITE_ID,
        email: 'ada@email.com',
        hasJoinedOrg: true,
        employeeType: 'contractor',
      };
      employeeRepository.updateById.mockResolvedValue({});

      employeeRepository.findByEmail.mockResolvedValue({
        ...base,
        contractDetails: details,
      });
      const result: any = await service.saveOnboardingContract(
        'ada@email.com',
        { finalContract: file } as any,
      );
      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        'contractDetails.finalContract': file,
      });
      expect(result.finalContract).toEqual(file);
      expect(result.contractBody).toBe(details.contractBody);

      employeeRepository.findByEmail.mockResolvedValue({
        ...base,
        contractDetails: { ...details, finalContract: file },
      });
      await expect(
        service.saveOnboardingContract('ada@email.com', {
          finalContract: file,
        } as any),
      ).rejects.toMatchObject({ status: 400 });

      employeeRepository.findByEmail.mockResolvedValue({
        ...base,
        contractDetails: { ...details, contractOption: 'own' },
      });
      await expect(
        service.saveOnboardingContract('ada@email.com', {
          finalContract: file,
        } as any),
      ).rejects.toMatchObject({ status: 400 });

      employeeRepository.findByEmail.mockResolvedValue({
        ...base,
        contractDetails: details,
      });
      await expect(
        service.saveOnboardingContract('ada@email.com', {
          finalContract: { url: 'x' },
        } as any),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('employeeAcceptInvite', () => {
    const dto = { email: 'John@Example.com', orgSlug: 'acme' };

    it('marks the employee as having joined the organization', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: true,
      });

      const result = (await service.employeeAcceptInvite(dto as any)) as any;

      expect(employeeRepository.findByEmail).toHaveBeenCalledWith(
        'john@example.com',
      );
      expect(organizationRepository.findBySlug).toHaveBeenCalledWith('acme');
      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        hasJoinedOrg: true,
        organizationId: ORG_ID,
      });
      expect(result.hasJoinedOrg).toBe(true);
    });

    it('sets the organizationId when the employee has none yet', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: null,
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        hasJoinedOrg: true,
        organizationId: ORG_ID,
      });

      await service.employeeAcceptInvite(dto as any);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        hasJoinedOrg: true,
        organizationId: ORG_ID,
      });
    });

    it('throws 404 when the employee does not exist', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);

      await expect(service.employeeAcceptInvite(dto as any)).rejects.toThrow(
        AppException,
      );
    });

    it('throws 404 when the organization does not exist', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
      });
      organizationRepository.findBySlug.mockResolvedValue(null);

      await expect(service.employeeAcceptInvite(dto as any)).rejects.toThrow(
        AppException,
      );
    });

    it('throws 403 when the invite does not match the employee organization', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: 'another-org',
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await expect(service.employeeAcceptInvite(dto as any)).rejects.toThrow(
        AppException,
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('returns the employee unchanged when already joined', async () => {
      const joined = {
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: true,
      };
      employeeRepository.findByEmail.mockResolvedValue(joined);
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      const result: any = await service.employeeAcceptInvite(dto as any);

      expect(result).toEqual({ hasJoinedOrg: true });
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('throws 410 when the invite link has expired', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() - 1000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await expect(service.employeeAcceptInvite(dto as any)).rejects.toThrow(
        AppException,
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('throws 410 when no expiry was recorded on the invite', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: false,
        inviteExpiresAt: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await expect(service.employeeAcceptInvite(dto as any)).rejects.toThrow(
        AppException,
      );
    });
  });

  describe('employeeSetPassword status', () => {
    const dto = {
      email: 'john@example.com',
      password: 'supersecret',
      confirmPassword: 'supersecret',
      orgSlug: 'acme',
    };
    const setup = (status: EmployeeStatus) => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        status,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });
    };

    it('activates a pending employee once the password is set', async () => {
      setup(EmployeeStatus.PENDING);
      await service.employeeSetPassword(dto as any);
      expect(employeeRepository.updateEmployee).toHaveBeenCalledWith(
        { _id: INVITE_ID },
        expect.objectContaining({ status: EmployeeStatus.ACTIVE }),
      );
    });

    it('does not change the status of an employee who is not pending', async () => {
      setup(EmployeeStatus.SUSPENDED);
      await service.employeeSetPassword(dto as any);
      const [, update] = employeeRepository.updateEmployee.mock.calls[0] as [
        unknown,
        Record<string, any>,
      ];
      expect(update.status).toBeUndefined();
    });
  });

  describe('employeeSetPassword', () => {
    const dto = {
      email: 'John@Example.com',
      password: 'supersecret',
      confirmPassword: 'supersecret',
      orgSlug: 'acme',
    };

    it('stores a hashed password and marks the employee as joined', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      const result: any = await service.employeeSetPassword(dto as any);

      const [, update] = employeeRepository.updateEmployee.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(result).toEqual({
        email: 'john@example.com',
        isEmailVerified: true,
      });
      expect(update.password).not.toBe('supersecret');
      expect(update.hasJoinedOrg).toBe(true);
      expect(update.onboarding.startedAt).toEqual(expect.any(Date));
    });

    it('mirrors the password onto the admin user record', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });
      userRepository.findUser.mockResolvedValue({
        _id: ADMIN_ID,
        email: 'john@example.com',
      });

      await service.employeeSetPassword(dto as any);

      expect(userRepository.updateUser).toHaveBeenCalledWith(
        { _id: ADMIN_ID },
        expect.objectContaining({
          password: expect.not.stringContaining('supersecret'),
          isEmailVerified: true,
          resetToken: null,
        }),
      );
      const [, employeeUpdate] = employeeRepository.updateEmployee.mock
        .calls[0] as [Record<string, any>, Record<string, any>];
      const [, adminUpdate] = userRepository.updateUser.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(adminUpdate.password).toBe(employeeUpdate.password);
    });

    it('does not touch the admin record when the invitee has none', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });
      userRepository.findUser.mockResolvedValue(null);

      await service.employeeSetPassword(dto as any);

      expect(userRepository.updateUser).not.toHaveBeenCalled();
    });

    it('preserves the existing onboarding start date', async () => {
      const startedAt = new Date('2024-01-01');
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: { startedAt },
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await service.employeeSetPassword(dto as any);

      const [, update] = employeeRepository.updateEmployee.mock.calls[0] as [
        Record<string, any>,
        Record<string, any>,
      ];
      expect(update.onboarding.startedAt).toEqual(startedAt);
    });

    it('throws 404 when the employee does not exist', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);

      await expect(service.employeeSetPassword(dto as any)).rejects.toThrow(
        AppException,
      );
    });

    it('throws 403 when the invite does not match the employee organization', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: 'another-org',
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await expect(service.employeeSetPassword(dto as any)).rejects.toThrow(
        AppException,
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('throws 410 when the invite link has expired', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'john@example.com',
        organizationId: ORG_ID,
        inviteExpiresAt: new Date(Date.now() - 1000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: ORG_ID,
        slug: 'acme',
      });

      await expect(service.employeeSetPassword(dto as any)).rejects.toThrow(
        AppException,
      );
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('onboarding (self-service)', () => {
    const EMAIL = 'john@example.com';
    const employee = (overrides: any = {}) => ({
      _id: INVITE_ID,
      email: EMAIL,
      firstName: 'John',
      lastName: 'Doe',
      hasJoinedOrg: true,
      status: EmployeeStatus.DRAFT,
      onboarding: null,
      contacts: [],
      ...overrides,
    });

    describe('getOnboarding', () => {
      it('returns the onboarding payload for an employee who has accepted', async () => {
        employeeRepository.findByEmail.mockResolvedValue(employee());

        const result: any = await service.getOnboarding(EMAIL);

        expect(employeeRepository.findByEmail).toHaveBeenCalledWith(EMAIL);
        expect(result).toEqual(
          expect.objectContaining({
            employeeId: INVITE_ID,
            email: EMAIL,
            completedSteps: [],
            progress: 0,
            status: EmployeeStatus.DRAFT,
          }),
        );
      });

      it('throws 403 when the invite has not been accepted', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          employee({ hasJoinedOrg: false }),
        );

        await expect(service.getOnboarding(EMAIL)).rejects.toThrow(
          AppException,
        );
      });

      it('throws 404 when the employee does not exist', async () => {
        employeeRepository.findByEmail.mockResolvedValue(null);

        await expect(service.getOnboarding(EMAIL)).rejects.toThrow(
          AppException,
        );
      });
    });

    describe('updateOwnPersonalInfo', () => {
      const existing = () =>
        employee({
          firstName: 'Jobi',
          lastName: 'Daniels',
          middleName: 'Ade',
          personalDetails: {
            phone: '+234-1111111',
            sex: 'male',
            dateOfBirth: new Date('1990-05-20'),
            nationality: 'Nigerian',
          },
          homeAddress: {
            address: 'Old street',
            country: 'Nigeria',
            state: 'Lagos',
          },
        });

      it('writes the profile fields themselves and keeps the rest of personalDetails and homeAddress', async () => {
        employeeRepository.findByEmail.mockResolvedValue(existing());
        employeeRepository.updateById.mockResolvedValue(existing());

        await service.updateOwnPersonalInfo(EMAIL, {
          firstName: 'Jobi',
          lastName: 'Daniels',
          middleName: 'Ade',
          personalDetails: { sex: 'female' as any, phone: '+234-9068075097' },
          homeAddress: { address: '15 Okunola-Aina St, Lagos' },
        });

        const [id, update] = employeeRepository.updateById.mock.calls[0] as [
          string,
          Record<string, any>,
        ];
        expect(id).toBe(INVITE_ID);
        expect(update).toEqual({
          firstName: 'Jobi',
          lastName: 'Daniels',
          middleName: 'Ade',
          personalDetails: {
            phone: '+234-9068075097',
            sex: 'female',
            dateOfBirth: new Date('1990-05-20'),
            nationality: 'Nigerian',
          },
          homeAddress: {
            address: '15 Okunola-Aina St, Lagos',
            country: 'Nigeria',
            state: 'Lagos',
          },
        });
        expect(update).not.toHaveProperty('onboarding');
        expect(update).not.toHaveProperty('email');
      });

      it('clears the middle name with a blank value and leaves it alone when not sent', async () => {
        employeeRepository.findByEmail.mockResolvedValue(existing());
        employeeRepository.updateById.mockResolvedValue(existing());

        await service.updateOwnPersonalInfo(EMAIL, {
          firstName: 'Jobi',
          lastName: 'Daniels',
          middleName: '  ',
        });
        await service.updateOwnPersonalInfo(EMAIL, {
          firstName: 'Jobi',
          lastName: 'Daniels',
        });

        expect(employeeRepository.updateById.mock.calls[0][1]).toMatchObject({
          middleName: null,
        });
        expect(
          employeeRepository.updateById.mock.calls[1][1],
        ).not.toHaveProperty('middleName');
        expect(
          employeeRepository.updateById.mock.calls[1][1],
        ).not.toHaveProperty('personalDetails');
      });

      it('creates personalDetails and homeAddress for an employee who has none yet', async () => {
        employeeRepository.findByEmail.mockResolvedValue(employee());
        employeeRepository.updateById.mockResolvedValue(employee());

        await service.updateOwnPersonalInfo(EMAIL, {
          firstName: 'John',
          lastName: 'Doe',
          personalDetails: { phone: '+234-9068075097' },
          homeAddress: { address: '1 Main St' },
        });

        expect(employeeRepository.updateById.mock.calls[0][1]).toMatchObject({
          personalDetails: { phone: '+234-9068075097' },
          homeAddress: { address: '1 Main St' },
        });
      });

      it('returns the same shape as the onboarding retrieve', async () => {
        employeeRepository.findByEmail.mockResolvedValue(existing());
        employeeRepository.updateById.mockResolvedValue(
          employee({ firstName: 'Jobi', lastName: 'Daniels' }),
        );

        const result: any = await service.updateOwnPersonalInfo(EMAIL, {
          firstName: 'Jobi',
          lastName: 'Daniels',
        });
        const retrieved: any = await service.getOnboarding(EMAIL);

        expect(Object.keys(result).sort()).toEqual(
          Object.keys(retrieved).sort(),
        );
      });

      it('refuses an employee who has not accepted the invite', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          employee({ hasJoinedOrg: false }),
        );

        await expect(
          service.updateOwnPersonalInfo(EMAIL, {
            firstName: 'A',
            lastName: 'B',
          }),
        ).rejects.toThrow(AppException);
        expect(employeeRepository.updateById).not.toHaveBeenCalled();
      });
    });

    describe('saveOnboardingBasicInformation', () => {
      it('persists personal details and marks the step complete', async () => {
        employeeRepository.findByEmail.mockResolvedValue(employee());
        employeeRepository.updateById.mockResolvedValue(employee());

        await service.saveOnboardingBasicInformation(EMAIL, {
          personalDetails: {
            phone: '08012345678',
            dateOfBirth: '1990-05-20',
            sex: 'male',
          },
        } as any);

        expect(employeeRepository.updateById).toHaveBeenCalledWith(
          INVITE_ID,
          expect.objectContaining({
            personalDetails: {
              phone: '08012345678',
              dateOfBirth: new Date('1990-05-20'),
              sex: 'male',
            },
            'onboarding.completedSteps': ['basic_information'],
            'onboarding.startedAt': expect.any(Date),
          }),
        );
      });

      it('normalizes blank values and keeps the saved fields that were not sent', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          asDocument(
            employee({
              personalDetails: { phone: '08012345678' },
              homeAddress: { address: '1 Main St', country: 'Nigeria' },
            }),
          ),
        );

        await service.saveOnboardingBasicInformation(EMAIL, {
          homeAddress: { country: '' },
        } as any);

        const update = employeeRepository.updateById.mock.calls[0][1] as any;
        expect(update.homeAddress).toEqual({
          address: '1 Main St',
          country: null,
        });
        expect(update).not.toHaveProperty('personalDetails');
        expect(update).not.toHaveProperty('academicInfo');
      });
    });

    describe('saveOnboardingAssociatedContacts', () => {
      it('replaces the contacts list and marks the step complete', async () => {
        employeeRepository.findByEmail.mockResolvedValue(employee());
        employeeRepository.updateById.mockResolvedValue(employee());

        await service.saveOnboardingAssociatedContacts(EMAIL, {
          contacts: [
            {
              type: 'emergency_contact',
              fullName: 'Jane Doe',
              phone: '09011111111',
            },
          ],
        } as any);

        expect(employeeRepository.updateById).toHaveBeenCalledWith(
          INVITE_ID,
          expect.objectContaining({
            contacts: [
              {
                type: 'emergency_contact',
                fullName: 'Jane Doe',
                phone: '09011111111',
              },
            ],
            'onboarding.completedSteps': ['associated_contacts'],
          }),
        );
      });
    });

    describe('saveOnboardingFinanceInformation', () => {
      it('merges finance details and activates the employee on completion', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          employee({
            onboarding: {
              startedAt: new Date(),
              completedSteps: ['basic_information', 'associated_contacts'],
              completedAt: null,
            },
          }),
        );

        await service.saveOnboardingFinanceInformation(EMAIL, {
          bankDetails: { bank: 'First bank', accountNumber: '0123456789' },
        } as any);

        expect(employeeRepository.updateEmployee).toHaveBeenCalledWith(
          { _id: INVITE_ID },
          expect.objectContaining({
            financeInformation: expect.objectContaining({
              bankDetails: expect.objectContaining({
                bank: 'First bank',
                accountNumber: '0123456789',
              }),
            }),
            'onboarding.completedSteps': [
              'basic_information',
              'associated_contacts',
              'finance_information',
            ],
            'onboarding.completedAt': expect.any(Date),
            status: EmployeeStatus.ACTIVE,
          }),
        );
      });

      it('preserves previously saved finance fields when sending partial data', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          employee({
            financeInformation: {
              bankDetails: { bank: 'GTCO', accountHolderName: 'John Doe' },
              pensionDetails: null,
              taxDetails: null,
            },
          }),
        );

        await service.saveOnboardingFinanceInformation(EMAIL, {
          bankDetails: { bank: 'Zenith' },
        } as any);

        expect(employeeRepository.updateEmployee).toHaveBeenCalledWith(
          { _id: INVITE_ID },
          expect.objectContaining({
            financeInformation: expect.objectContaining({
              bankDetails: expect.objectContaining({
                bank: 'Zenith',
                accountHolderName: 'John Doe',
              }),
            }),
          }),
        );
      });

      it('throws 403 when the invite has not been accepted', async () => {
        employeeRepository.findByEmail.mockResolvedValue(
          employee({ hasJoinedOrg: false }),
        );

        await expect(
          service.saveOnboardingFinanceInformation(EMAIL, {} as any),
        ).rejects.toThrow(AppException);
      });
    });
  });

  describe('suspendEmployee / reactivateEmployee', () => {
    const empId = '507f1f77bcf86cd799439011';
    const admin = { adminUserId: 'a1', employeeId: 'other' } as any;

    it('suspends an active employee and ends their sessions', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: empId,
        status: 'active',
      });
      employeeRepository.updateById.mockResolvedValue({ status: 'suspended' });

      await service.suspendEmployee(empId, 'org1', admin);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(empId, {
        status: 'suspended',
        refreshTokens: [],
      });
    });

    it('rejects suspending a non-active employee', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: empId,
        status: 'draft',
      });
      await expect(
        service.suspendEmployee(empId, 'org1', admin),
      ).rejects.toBeDefined();
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects non-admins and self-suspension', async () => {
      await expect(
        service.suspendEmployee(empId, 'org1', { employeeId: empId } as any),
      ).rejects.toBeDefined();
      employeeRepository.findOne.mockResolvedValue({
        _id: empId,
        status: 'active',
      });
      await expect(
        service.suspendEmployee(empId, 'org1', {
          adminUserId: 'a1',
          employeeId: empId,
        } as any),
      ).rejects.toBeDefined();
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('reactivates a suspended employee to active', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: empId,
        status: 'suspended',
      });
      employeeRepository.updateById.mockResolvedValue({ status: 'active' });

      await service.reactivateEmployee(empId, 'org1', admin);

      expect(employeeRepository.updateById).toHaveBeenCalledWith(empId, {
        status: 'active',
      });
    });

    it('rejects reactivating an employee who is not suspended', async () => {
      employeeRepository.findOne.mockResolvedValue({
        _id: empId,
        status: 'active',
      });
      await expect(
        service.reactivateEmployee(empId, 'org1', admin),
      ).rejects.toBeDefined();
    });
  });

  describe('buildAuthProfile', () => {
    it('trims the record and adds completion flags', async () => {
      const result = await service.buildAuthProfile({
        _id: 'e1',
        email: 'a@b.com',
        firstName: 'A',
        status: 'active',
        organizationId: 'org1',
        lineManagerId: 'x',
        personalEmail: 'p@b.com',
        financeInformation: { bankDetails: { accountNumber: '1' } },
        contacts: [{ type: 'emergency_contact' }],
        documents: [],
        onboarding: { completedSteps: ['basic_information'] },
      } as any);

      expect(result).toMatchObject({
        _id: 'e1',
        email: 'a@b.com',
        supervisor: null,
        profileCompletion: {
          personalDetails: true,
          documents: false,
          emergencyContacts: true,
          bankingInfo: true,
        },
      });
      for (const dropped of [
        'financeInformation',
        'contacts',
        'lineManagerId',
        'personalEmail',
        'organizationId',
        'onboarding',
      ]) {
        expect(result).not.toHaveProperty(dropped);
      }
    });
  });

  describe('getOrganisationHierarchy', () => {
    const toDoc = (data: any) => ({
      _id: data._id,
      toObject: () => data,
    });

    it('returns a flat list of employees with department, job title and supervisorId', async () => {
      employeeRepository.findByOrganization.mockResolvedValue([
        toDoc({
          _id: 'emp1',
          firstName: 'Priscilla',
          lastName: 'Jobi',
          jobTitleCode: 'art-director',
          departmentCode: 'engineering',
          supervisorId: null,
        }),
        toDoc({
          _id: 'emp2',
          firstName: 'Adam',
          lastName: 'Smith',
          jobTitleCode: 'designer',
          departmentCode: 'design',
          supervisorId: 'emp1',
        }),
        toDoc({
          _id: 'emp3',
          firstName: 'Eve',
          lastName: 'Jones',
          jobTitleCode: 'junior-designer',
          departmentCode: 'design',
          supervisorId: 'emp2',
        }),
      ]);

      const result: any = await service.getOrganisationHierarchy(ORG_ID);

      expect(employeeRepository.findByOrganization).toHaveBeenCalledWith(
        ORG_ID,
        '_id firstName lastName employeeUniqueId avatarUrl departmentCode jobTitleCode supervisorId',
        [EmployeeStatus.PENDING],
      );
      expect(result.map((e: any) => [e._id, e.supervisorId])).toEqual([
        ['emp1', null],
        ['emp2', 'emp1'],
        ['emp3', 'emp2'],
      ]);
    });

    it('returns supervisorId as null for root employees', async () => {
      employeeRepository.findByOrganization.mockResolvedValue([
        toDoc({ _id: 'emp1', supervisorId: null }),
      ]);

      const result: any = await service.getOrganisationHierarchy(ORG_ID);

      expect(result[0].supervisorId).toBeNull();
    });

    it('returns an empty array when the org has no employees', async () => {
      employeeRepository.findByOrganization.mockResolvedValue([]);

      const result: any = await service.getOrganisationHierarchy(ORG_ID);

      expect(result).toEqual([]);
    });
  });

  describe('on leave status', () => {
    const doc = (id: string, status: EmployeeStatus) => ({
      _id: id,
      status,
      toObject: () => ({ _id: id, status }),
    });

    it('shows active people with approved leave today as on_leave', async () => {
      leaveRequestRepository.findOnLeaveEmployeeIds.mockResolvedValue([
        'a',
        'b',
      ]);
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [
          doc('a', EmployeeStatus.ACTIVE),
          doc('b', EmployeeStatus.SUSPENDED),
          doc('c', EmployeeStatus.ACTIVE),
        ],
        total: 3,
      });

      const { data }: any = await service.listEmployees({
        organizationId: 'org',
      });

      expect(data.map((e: any) => e.status)).toEqual([
        'on_leave',
        'suspended',
        'active',
      ]);
      expect(employeeRepository.paginatedQuery.mock.calls[0][0]).toMatchObject({
        onLeaveIds: ['a', 'b'],
      });
    });

    it('counts every status, with zeros, and ignores drafts', async () => {
      leaveRequestRepository.findOnLeaveEmployeeIds.mockResolvedValue(['a']);
      employeeRepository.findByOrganization.mockResolvedValue([
        doc('a', EmployeeStatus.ACTIVE),
        doc('b', EmployeeStatus.ACTIVE),
        doc('c', EmployeeStatus.TERMINATED),
        doc('d', EmployeeStatus.DRAFT),
      ]);

      await expect(service.getStatusSummary('org')).resolves.toEqual({
        total: 3,
        pending: 0,
        active: 1,
        on_leave: 1,
        suspended: 0,
        terminated: 1,
      });
    });

    it('counts pending employees and includes them in the total', async () => {
      leaveRequestRepository.findOnLeaveEmployeeIds.mockResolvedValue([]);
      employeeRepository.findByOrganization.mockResolvedValue([
        doc('a', EmployeeStatus.PENDING),
        doc('b', EmployeeStatus.PENDING),
        doc('c', EmployeeStatus.ACTIVE),
      ]);

      await expect(service.getStatusSummary('org')).resolves.toEqual({
        total: 3,
        pending: 2,
        active: 1,
        on_leave: 0,
        suspended: 0,
        terminated: 0,
      });
    });

    it('keeps pending employees out of the directory unless asked for', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [],
        total: 0,
      });

      await service.listEmployeeDirectory({ organizationId: 'org' });
      expect(employeeRepository.paginatedQuery.mock.calls[0][0]).toMatchObject({
        status: undefined,
        excludeStatuses: [EmployeeStatus.PENDING],
      });

      await service.listEmployeeDirectory({
        organizationId: 'org',
        status: EmployeeStatus.PENDING,
      });
      expect(employeeRepository.paginatedQuery.mock.calls[1][0]).toMatchObject({
        status: EmployeeStatus.PENDING,
      });
    });

    it('lists pending employees on the company list when filtered', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [],
        total: 0,
      });

      await service.listEmployees({
        organizationId: 'org',
        status: EmployeeStatus.PENDING,
      });
      expect(employeeRepository.paginatedQuery.mock.calls[0][0]).toMatchObject({
        status: EmployeeStatus.PENDING,
        excludeStatuses: undefined,
      });
    });
  });
});
