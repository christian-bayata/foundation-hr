import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { EmployeeChangeService } from './employee-change.service';
import { LeaveRequestRepository } from '../leave/repository/leave-request.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { UserRoleRepository } from '../../generic/setting/access-control/repository/user-role.repository';
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { App } from 'supertest/types';
import { RoleGuard } from '../../../common/guards/role.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { EmailService } from '../../../email/email.service';
import { hash } from 'bcryptjs';
import { EmployeeController } from './employee.controller';
import { EmployeeService } from './employee.service';
import { EmployeeRepository } from './repository/employee.repository';
import { EmployeeUtility } from './repository/employee.utility';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { UserRepository } from '../../generic/auth/repository/user.repository';
import { NotificationService } from '../../generic/notification/notification.service';
import { EmployeeStatus } from './enum/employee.enum';

const INVITE_ID = '64f1b2c3d4e5f678901234ab';
const ORG_ID = '64f1b2c3d4e5f678901234ac';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

describe('EmployeeController (integration)', () => {
  let app: INestApplication<App>;
  let employeeRepository: {
    create: jest.Mock<AnyPromiseFn>;
    findOne: jest.Mock<AnyPromiseFn>;
    findByEmployeeId: jest.Mock<AnyPromiseFn>;
    findByEmail: jest.Mock<AnyPromiseFn>;
    findByEmailWithPassword: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
    updateByEmployeeId: jest.Mock<AnyPromiseFn>;
    paginatedQuery: jest.Mock<AnyPromiseFn>;
  };
  let emailService: { brevoEmailDispatcher: jest.Mock<AnyPromiseFn> };
  let employeeUtility: { generateUniqueId: jest.Mock };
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

  beforeEach(async () => {
    jest.clearAllMocks();

    employeeRepository = {
      create: jest.fn<AnyPromiseFn>(),
      findOne: jest.fn<AnyPromiseFn>(),
      findByEmployeeId: jest.fn<AnyPromiseFn>(),
      findByEmail: jest.fn<AnyPromiseFn>(),
      findByEmailWithPassword: jest.fn<AnyPromiseFn>(),
      findById: jest.fn<AnyPromiseFn>(),
      updateById: jest.fn<AnyPromiseFn>(),
      updateByEmployeeId: jest.fn<AnyPromiseFn>(),
      paginatedQuery: jest.fn<AnyPromiseFn>(),
    };
    emailService = {
      brevoEmailDispatcher: jest
        .fn<AnyPromiseFn>()
        .mockResolvedValue(undefined),
    };
    employeeUtility = {
      generateUniqueId: jest.fn(() => 'UNIQUEID123'),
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
      dispatch: jest.fn<AnyPromiseFn>().mockResolvedValue(undefined),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      controllers: [EmployeeController],
      providers: [
        EmployeeService,
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: OrganizationRepository, useValue: organizationRepository },
        { provide: EmployeeUtility, useValue: employeeUtility },
        { provide: EmailService, useValue: emailService },
        {
          provide: ConfigService,
          useValue: { get: () => 'http://localhost:3000' },
        },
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
          useValue: { findByUserAndOrganization: async () => [] },
        },
        { provide: NotificationService, useValue: notificationService },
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
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = {
            userId: INVITE_ID,
            email: 'admin@example.com',
            organizationId: 'org123',
          };
          return true;
        },
      })
      .overrideGuard(RoleGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /employees/directory/retrieve/all', () => {
    it('returns only the directory fields', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [
          {
            _id: INVITE_ID,
            firstName: 'Jane',
            lastName: 'Smith',
            email: 'jane@example.com',
            status: 'active',
            salary: 500000,
            personalDetails: { dateOfBirth: '1990-01-01' },
            financeInformation: { bankDetails: {} },
          },
        ],
        total: 1,
      });

      const response = await request(app.getHttpServer()).get(
        '/employees/directory/retrieve/all?sortBy=salary&search=jane',
      );

      expect(response.status).toBe(200);
      expect(response.body.data.count).toBe(1);
      expect(Object.keys(response.body.data.data[0]).sort()).toEqual(
        [
          '_id',
          'avatarUrl',
          'departmentCode',
          'email',
          'employeeId',
          'firstName',
          'jobTitleCode',
          'lastName',
          'lineManager',
          'lineManagerId',
          'location',
          'middleName',
          'status',
          'supervisor',
          'supervisorId',
        ].sort(),
      );
      expect(employeeRepository.paginatedQuery).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org123', search: 'jane' }),
        { createdAt: -1 },
        1,
        10,
      );
    });
  });

  describe('POST /employees/create', () => {
    const payload = {
      employeeType: 'employee',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      employmentDate: '2024-03-01',
      contractDuration: 'indefinite',
      jobType: 'full_time',
      workMode: 'hybrid',
      departmentCode: 'engineering',
      jobTitleCode: 'ENG123',
    };

    it('creates a draft employee with basic info and contract details', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        ...payload,
        employmentDate: new Date(payload.employmentDate),
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe(EmployeeStatus.DRAFT);
      expect(employeeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          departmentCode: 'engineering',
          jobTitleCode: 'ENG123',
        }),
      );
    });

    it('completes details for the employee invited via inviteId', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        status: EmployeeStatus.DRAFT,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Smith',
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, inviteId: INVITE_ID });

      expect(res.status).toBe(201);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({ firstName: 'Jane' }),
      );
    });

    it('accepts a partial payload with only email', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        email: 'jane@example.com',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ email: 'jane@example.com' });

      expect(res.status).toBe(201);
    });

    it('rejects a missing email', async () => {
      const { email: _, ...payloadWithoutEmail } = payload;
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send(payloadWithoutEmail);

      expect(res.status).toBe(400);
    });

    it('rejects when the email does not match the invited account', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'other@example.com',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, inviteId: INVITE_ID });

      expect(res.status).toBe(400);
    });

    it('rejects an invalid email', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, email: 'not-an-email' });

      expect(res.status).toBe(400);
    });

    it('rejects an invalid employee type', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, employeeType: 'freelancer' });

      expect(res.status).toBe(400);
    });

    it('accepts a supervisor object and stores only the supervisor id', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        ...payload,
        supervisor: '64f1b2c3d4e5f678901234ac',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({
          ...payload,
          supervisor: {
            id: '64f1b2c3d4e5f678901234ac',
            name: 'Mike Ross',
            avatar: 'https://avatar.example.com/mike.png',
          },
        });

      expect(res.status).toBe(201);
      expect(employeeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          supervisor: '64f1b2c3d4e5f678901234ac',
        }),
      );
    });

    it('accepts a supervisor string id when provided', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        ...payload,
        supervisor: '64f1b2c3d4e5f678901234ac',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({
          ...payload,
          supervisor: '64f1b2c3d4e5f678901234ac',
        });

      expect(res.status).toBe(201);
      expect(employeeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          supervisor: '64f1b2c3d4e5f678901234ac',
        }),
      );
    });

    it('omits supervisor when not provided', async () => {
      employeeRepository.findOne.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        ...payload,
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send(payload);

      expect(res.status).toBe(201);
      const created = (employeeRepository.create as jest.Mock).mock
        .calls[0][0] as Record<string, any>;
      expect(created.supervisor).toBeUndefined();
    });

    it('rejects an invalid contract duration', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, contractDuration: 'not-a-duration' });

      expect(res.status).toBe(400);
    });

    it('rejects an invalid work mode', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, workMode: 'not-a-mode' });

      expect(res.status).toBe(400);
    });

    it('rejects an invalid probation period', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/create')
        .send({ ...payload, probationPeriod: '7 years' });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /employees/retrieve/:employeeId', () => {
    it('returns the employee for the summary screen', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
      });

      const res = await request(app.getHttpServer()).get(
        `/employees/retrieve/${INVITE_ID}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe('jane@example.com');
    });

    it('returns 404 for an unknown employee', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      const res = await request(app.getHttpServer()).get(
        `/employees/retrieve/${INVITE_ID}`,
      );

      expect(res.status).toBe(404);
    });

    it('returns the supervisor as an object { id, name, avatar }', async () => {
      employeeRepository.findById
        .mockResolvedValueOnce({
          _id: INVITE_ID,
          email: 'jane@example.com',
          firstName: 'Jane',
          lastName: 'Smith',
          supervisor: '64f1b2c3d4e5f678901234ac',
          toObject: () => ({
            _id: INVITE_ID,
            email: 'jane@example.com',
            firstName: 'Jane',
            lastName: 'Smith',
            supervisor: '64f1b2c3d4e5f678901234ac',
          }),
        })
        .mockResolvedValueOnce({
          _id: '64f1b2c3d4e5f678901234ac',
          email: 'mike@example.com',
          firstName: 'Mike',
          lastName: 'Ross',
          avatarUrl: 'https://avatar.example.com/mike.png',
        });

      const res = await request(app.getHttpServer()).get(
        `/employees/retrieve/${INVITE_ID}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.data.supervisor).toEqual({
        id: '64f1b2c3d4e5f678901234ac',
        name: 'Mike Ross',
        avatar: 'https://avatar.example.com/mike.png',
      });
    });

    it('returns supervisor null when no supervisor is assigned', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        toObject: () => ({ _id: INVITE_ID, email: 'jane@example.com' }),
      });

      const res = await request(app.getHttpServer()).get(
        `/employees/retrieve/${INVITE_ID}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.data.supervisor).toBeNull();
    });
  });

  describe('GET /employees/retrieve/all', () => {
    it('returns each employee with supervisor as an { id, name, avatar } object', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [
          {
            _id: INVITE_ID,
            firstName: 'Jane',
            lastName: 'Smith',
            supervisor: '64f1b2c3d4e5f678901234ac',
            toObject: () => ({
              _id: INVITE_ID,
              firstName: 'Jane',
              lastName: 'Smith',
              supervisor: '64f1b2c3d4e5f678901234ac',
            }),
          },
          {
            _id: 'other-id',
            firstName: 'Lonely',
            lastName: 'Root',
            supervisor: null,
            toObject: () => ({
              _id: 'other-id',
              firstName: 'Lonely',
              lastName: 'Root',
              supervisor: null,
            }),
          },
        ],
        total: 2,
      });
      employeeRepository.findById.mockResolvedValue({
        _id: '64f1b2c3d4e5f678901234ac',
        firstName: 'Mike',
        lastName: 'Ross',
        avatarUrl: 'https://avatar.example.com/mike.png',
      });

      const res = await request(app.getHttpServer()).get(
        '/employees/retrieve/all',
      );

      expect(res.status).toBe(200);
      expect(res.body.data.data[0].supervisor).toEqual({
        id: '64f1b2c3d4e5f678901234ac',
        name: 'Mike Ross',
        avatar: 'https://avatar.example.com/mike.png',
      });
      expect(res.body.data.data[1].supervisor).toBeNull();
      expect(res.body.data.count).toBe(2);
    });

    it('passes every filter to the repository', async () => {
      employeeRepository.paginatedQuery.mockResolvedValue({
        items: [],
        total: 0,
      });

      const res = await request(app.getHttpServer()).get(
        '/employees/retrieve/all?batch=2&limit=5&search=jane&departmentCode=eng&jobTitleCode=swe' +
          '&status=on_leave&jobType=full_time&supervisorId=64f1b2c3d4e5f678901234ac&location=Lagos',
      );

      expect(res.status).toBe(200);
      expect(employeeRepository.paginatedQuery).toHaveBeenCalledWith(
        {
          search: 'jane',
          departmentCode: 'eng',
          jobTitleCode: 'swe',
          jobType: 'full_time',
          status: 'on_leave',
          location: 'Lagos',
          supervisorId: '64f1b2c3d4e5f678901234ac',
          lineManagerId: undefined,
          organizationId: 'org123',
          onLeaveIds: [],
        },
        { createdAt: -1 },
        2,
        5,
      );
    });

    it.each([
      ['status=draft'],
      ['status=retired'],
      ['jobType=contract'],
      ['supervisorId=not-an-id'],
      ['limit=0'],
    ])('rejects an invalid filter (%s)', async (filter) => {
      const res = await request(app.getHttpServer()).get(
        `/employees/retrieve/all?${filter}`,
      );

      expect(res.status).toBe(400);
      expect(employeeRepository.paginatedQuery).not.toHaveBeenCalled();
    });
  });

  describe('POST /employees/save-draft/:employeeId', () => {
    it('updates the employee fields and saves as a draft', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        status: EmployeeStatus.DRAFT,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        firstName: 'Jane',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post(`/employees/save-draft/${INVITE_ID}`)
        .send({ firstName: 'Jane' });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        firstName: 'Jane',
        status: EmployeeStatus.DRAFT,
      });
    });

    it('updates fields and preserves ACTIVE status', async () => {
      employeeRepository.findById.mockResolvedValue({
        _id: INVITE_ID,
        status: EmployeeStatus.ACTIVE,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        firstName: 'Jane',
        status: EmployeeStatus.ACTIVE,
      });

      const res = await request(app.getHttpServer())
        .post(`/employees/save-draft/${INVITE_ID}`)
        .send({ firstName: 'Jane' });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        firstName: 'Jane',
      });
    });

    it('rejects an invalid inviteId', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/save-draft/not-an-id')
        .send({ firstName: 'Jane' });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /employees/invite', () => {
    it('creates sparse employee accounts and sends invite emails', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);
      employeeRepository.create.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        organizationId: 'org123',
        status: EmployeeStatus.DRAFT,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite')
        .send({ invitees: ['Jane@Example.com'] });

      expect(res.status).toBe(200);
      expect(employeeRepository.create).toHaveBeenCalledWith({
        email: 'jane@example.com',
        organizationId: 'org123',
        status: EmployeeStatus.DRAFT,
        inviteExpiresAt: expect.any(Date),
      });
      expect(emailService.brevoEmailDispatcher).toHaveBeenCalled();
      expect(res.body.data.invited).toEqual([
        { email: 'jane@example.com', inviteId: INVITE_ID },
      ]);
    });

    it('skips emails that already have an employee account', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        email: 'jane@example.com',
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite')
        .send({ invitees: ['jane@example.com'] });

      expect(res.status).toBe(200);
      expect(employeeRepository.create).not.toHaveBeenCalled();
      expect(emailService.brevoEmailDispatcher).not.toHaveBeenCalled();
      expect(res.body.data.skipped).toEqual([{ email: 'jane@example.com' }]);
    });

    it('rejects an invalid email', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/invite')
        .send({ invitees: ['not-an-email'] });

      expect(res.status).toBe(400);
    });

    it('rejects an empty invite list', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/invite')
        .send({ invitees: [] });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /employees/invite/accept?orgSlug', () => {
    const INVITE_ORG_ID = '64f1b2c3d4e5f678901234ac';

    it('accepts the invite and marks the employee as having joined', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        organizationId: INVITE_ORG_ID,
        hasJoinedOrg: false,
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: INVITE_ORG_ID,
        slug: 'acme',
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        hasJoinedOrg: true,
        organizationId: INVITE_ORG_ID,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite/accept?orgSlug=acme')
        .send({ email: 'jane@example.com' });

      expect(res.status).toBe(200);
      expect(res.body.data.hasJoinedOrg).toBe(true);
      expect(employeeRepository.findByEmail).toHaveBeenCalledWith(
        'jane@example.com',
      );
      expect(organizationRepository.findBySlug).toHaveBeenCalledWith('acme');
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({ hasJoinedOrg: true }),
      );
    });

    it('rejects an invalid email', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/invite/accept?orgSlug=acme')
        .send({ email: 'not-an-email' });

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('returns 404 when the employee is unknown', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);

      const res = await request(app.getHttpServer())
        .post('/employees/invite/accept?orgSlug=acme')
        .send({ email: 'jane@example.com' });

      expect(res.status).toBe(404);
    });
  });

  describe('POST /employees/invite/set-password?orgSlug', () => {
    const INVITE_ORG_ID = '64f1b2c3d4e5f678901234ac';

    it('stores a hashed password and marks the employee as joined', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        organizationId: INVITE_ORG_ID,
        inviteExpiresAt: new Date(Date.now() + 3600000),
        onboarding: null,
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: INVITE_ORG_ID,
        slug: 'acme',
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        hasJoinedOrg: true,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'jane@example.com',
          password: 'supersecret',
          confirmPassword: 'supersecret',
        });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        email: 'jane@example.com',
        isEmailVerified: true,
      });
      expect(employeeRepository.findByEmail).toHaveBeenCalledWith(
        'jane@example.com',
      );
      expect(organizationRepository.findBySlug).toHaveBeenCalledWith('acme');
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({
          hasJoinedOrg: true,
          password: expect.any(String),
        }),
      );
    });

    it('rejects an invalid email', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'not-an-email',
          password: 'supersecret',
          confirmPassword: 'supersecret',
        });

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('rejects a password shorter than 8 characters', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'jane@example.com',
          password: 'short',
          confirmPassword: 'short',
        });

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('returns 404 when the employee is unknown', async () => {
      employeeRepository.findByEmail.mockResolvedValue(null);

      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'jane@example.com',
          password: 'supersecret',
          confirmPassword: 'supersecret',
        });

      expect(res.status).toBe(404);
    });

    it('returns 403 when the invite does not match the employee organization', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        organizationId: 'another-org',
        inviteExpiresAt: new Date(Date.now() + 3600000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: INVITE_ORG_ID,
        slug: 'acme',
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'jane@example.com',
          password: 'supersecret',
          confirmPassword: 'supersecret',
        });

      expect(res.status).toBe(403);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('returns 410 when the invite link has expired', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: 'jane@example.com',
        organizationId: INVITE_ORG_ID,
        inviteExpiresAt: new Date(Date.now() - 1000),
      });
      organizationRepository.findBySlug.mockResolvedValue({
        _id: INVITE_ORG_ID,
        slug: 'acme',
      });

      const res = await request(app.getHttpServer())
        .post('/employees/invite/set-password?orgSlug=acme')
        .send({
          email: 'jane@example.com',
          password: 'supersecret',
          confirmPassword: 'supersecret',
        });

      expect(res.status).toBe(410);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('employee onboarding (authenticated)', () => {
    const EMAIL = 'admin@example.com';

    it('GET /employees/onboarding/retrieve returns the onboarding payload', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: true,
        status: EmployeeStatus.DRAFT,
        onboarding: null,
        contacts: [],
      });

      const res = await request(app.getHttpServer()).get(
        '/employees/onboarding/retrieve',
      );

      expect(res.status).toBe(200);
      expect(res.body.data.employeeId).toBe(INVITE_ID);
      expect(res.body.data.progress).toBe(0);
    });

    it('GET /employees/onboarding/retrieve returns 403 when invite not accepted', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: false,
      });

      const res = await request(app.getHttpServer()).get(
        '/employees/onboarding/retrieve',
      );

      expect(res.status).toBe(403);
    });

    it('GET /employees/onboarding/retrieve returns persisted documents', async () => {
      const documents = [
        {
          name: 'National ID',
          uploadedBy: 'admin@example.com',
          type: 'nin',
          uploadDate: new Date('2026-11-06T00:00:00.000Z'),
          url: 'https://files.example.com/nin.pdf',
        },
      ];
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: true,
        status: EmployeeStatus.DRAFT,
        onboarding: null,
        contacts: [],
        documents,
      });

      const res = await request(app.getHttpServer()).get(
        '/employees/onboarding/retrieve',
      );

      expect(res.status).toBe(200);
      expect(res.body.data.documents).toHaveLength(1);
      expect(res.body.data.documents[0]).toMatchObject({
        name: documents[0].name,
        uploadedBy: documents[0].uploadedBy,
        type: documents[0].type,
        url: documents[0].url,
      });
      expect(new Date(res.body.data.documents[0].uploadDate)).toEqual(
        documents[0].uploadDate,
      );
    });

    it('POST /employees/onboarding/documents resolves names from organization settings', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        organizationId: ORG_ID,
        hasJoinedOrg: true,
      });
      organizationRepository.findOrg.mockResolvedValue({
        onboarding: {
          personalIdentificationDocuments: [
            {
              id: 'nin',
              label: 'National ID',
              selected: true,
              optional: false,
            },
          ],
        },
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        documents: [],
      });

      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/documents')
        .send({
          documents: [
            {
              name: 'Ignored client name',
              uploadedBy: 'admin@example.com',
              type: 'nin',
              uploadDate: '2026-11-06T00:00:00.000Z',
              url: 'https://files.example.com/nin.pdf',
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(INVITE_ID, {
        documents: [
          {
            name: 'National ID',
            uploadedBy: 'admin@example.com',
            type: 'nin',
            uploadDate: new Date('2026-11-06T00:00:00.000Z'),
            url: 'https://files.example.com/nin.pdf',
          },
        ],
      });
    });

    it('POST /employees/onboarding/documents rejects an unconfigured document type', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        organizationId: ORG_ID,
        hasJoinedOrg: true,
      });
      organizationRepository.findOrg.mockResolvedValue({
        onboarding: {
          personalIdentificationDocuments: [
            {
              id: 'nin',
              label: 'National ID',
              selected: true,
              optional: false,
            },
          ],
        },
      });

      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/documents')
        .send({
          documents: [
            {
              uploadedBy: 'admin@example.com',
              type: 'unknown',
              uploadDate: '2026-11-06T00:00:00.000Z',
              url: 'https://files.example.com/unknown.pdf',
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('POST /employees/onboarding/documents rejects missing document fields', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/documents')
        .send({ documents: [{ type: 'nin' }] });

      expect(res.status).toBe(400);
    });

    it('POST /employees/onboarding/documents requires a documents array', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/documents')
        .send({});

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('POST /employees/onboarding/basic-information saves personal details', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: true,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        personalDetails: { phone: '08012345678' },
      });

      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/basic-information')
        .send({ personalDetails: { phone: '08012345678', sex: 'female' } });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({
          'personalDetails.phone': '08012345678',
          'personalDetails.sex': 'female',
        }),
      );
    });

    it('POST /employees/onboarding/basic-information rejects an invalid sex', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/basic-information')
        .send({ personalDetails: { sex: 'unknown' } });

      expect(res.status).toBe(400);
      expect(employeeRepository.updateById).not.toHaveBeenCalled();
    });

    it('POST /employees/onboarding/basic-information rejects an invalid date of birth', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/basic-information')
        .send({ personalDetails: { dateOfBirth: 'not-a-date' } });

      expect(res.status).toBe(400);
    });

    it('POST /employees/onboarding/associated-contacts saves the contact list', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: true,
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        contacts: [],
      });

      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/associated-contacts')
        .send({ contacts: [{ type: 'guarantor', fullName: 'Jane Doe' }] });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({
          contacts: [
            expect.objectContaining({
              type: 'guarantor',
              fullName: 'Jane Doe',
            }),
          ],
        }),
      );
    });

    it('POST /employees/onboarding/associated-contacts rejects an invalid contact type', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/associated-contacts')
        .send({ contacts: [{ type: 'boss' }] });

      expect(res.status).toBe(400);
    });

    it('POST /employees/onboarding/finance-information saves finance details and finalizes', async () => {
      employeeRepository.findByEmail.mockResolvedValue({
        _id: INVITE_ID,
        email: EMAIL,
        hasJoinedOrg: true,
        onboarding: {
          completedSteps: ['basic_information', 'associated_contacts'],
        },
      });
      employeeRepository.updateById.mockResolvedValue({
        _id: INVITE_ID,
        status: EmployeeStatus.ACTIVE,
      });

      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/finance-information')
        .send({ bankDetails: { bank: 'Kuda', accountNumber: '12345' } });

      expect(res.status).toBe(200);
      expect(employeeRepository.updateById).toHaveBeenCalledWith(
        INVITE_ID,
        expect.objectContaining({
          status: EmployeeStatus.ACTIVE,
        }),
      );
    });

    it('POST /employees/onboarding/finance-information rejects an invalid voluntary contribution', async () => {
      const res = await request(app.getHttpServer())
        .post('/employees/onboarding/finance-information')
        .send({ pensionDetails: { voluntaryContribution: 'maybe' } });

      expect(res.status).toBe(400);
    });
  });
});
