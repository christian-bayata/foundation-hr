import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { LeaveSelfServiceController } from './leave-self-service.controller';
import { LeaveService } from './leave.service';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ba';
const LEAVE_REQUEST_ID = '64f1b2c3d4e5f678901234bb';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

describe('LeaveSelfServiceController (integration)', () => {
  let app: INestApplication<App>;
  let leaveService: {
    createRequest: jest.Mock<AnyPromiseFn>;
    listMyRequests: jest.Mock<AnyPromiseFn>;
    retrieveMyRequest: jest.Mock<AnyPromiseFn>;
    updateMyRequest: jest.Mock<AnyPromiseFn>;
    cancelMyRequest: jest.Mock<AnyPromiseFn>;
    listLeaveCategories: jest.Mock<AnyPromiseFn>;
    getMyLeaveSettings: jest.Mock<AnyPromiseFn>;
    getMySummary: jest.Mock<AnyPromiseFn>;
  };

  const user = {
    userId: 'usr123',
    email: 'employee@example.com',
    organizationId: ORG_ID,
    employeeId: EMPLOYEE_ID,
  };

  const leaveRequest = {
    leaveRequestId: LEAVE_REQUEST_ID,
    leaveType: 'Annual leave',
    status: 'Pending',
    duration: '2 days',
    startDate: '2026-03-02',
    endDate: '2026-03-04',
  };

  const createPayload = {
    leaveCategoryId: 'annual_leave',
    startDate: '2026-03-02',
    endDate: '2026-03-04',
    durationDays: 2,
    reliefStaffId: '64f1b2c3d4e5f678901234bb',
    note: 'Vacation',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    leaveService = {
      createRequest: jest.fn(),
      listMyRequests: jest.fn(),
      retrieveMyRequest: jest.fn(),
      updateMyRequest: jest.fn(),
      cancelMyRequest: jest.fn(),
      listLeaveCategories: jest.fn(),
      getMyLeaveSettings: jest.fn(),
      getMySummary: jest.fn(),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      controllers: [LeaveSelfServiceController],
      providers: [{ provide: LeaveService, useValue: leaveService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = user;
          return true;
        },
      })
      .overrideGuard(RoleGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST /leave/requests/add', () => {
    it('creates a leave request for the current employee', async () => {
      leaveService.createRequest.mockResolvedValue(leaveRequest);

      const response = await request(app.getHttpServer())
        .post('/leave/requests/add')
        .send(createPayload);

      expect(response.status).toBe(201);
      expect(response.body.data).toEqual(leaveRequest);
      expect(leaveService.createRequest).toHaveBeenCalledWith(
        ORG_ID,
        user,
        createPayload,
      );
    });

    it('rejects a typed name as the relief staff id', async () => {
      const response = await request(app.getHttpServer())
        .post('/leave/requests/add')
        .send({ ...createPayload, reliefStaffId: 'Sophia Martin' });

      expect(response.status).toBe(400);
      expect(leaveService.createRequest).not.toHaveBeenCalled();
    });

    it('accepts an empty relief staff dropdown', async () => {
      const response = await request(app.getHttpServer())
        .post('/leave/requests/add')
        .send({ ...createPayload, reliefStaffId: '' });

      expect(response.status).toBe(201);
    });

    it('rejects an invalid duration', async () => {
      const response = await request(app.getHttpServer())
        .post('/leave/requests/add')
        .send({ ...createPayload, durationDays: 0 });

      expect(response.status).toBe(400);
      expect(leaveService.createRequest).not.toHaveBeenCalled();
    });
  });

  describe('GET /leave/requests/your/retrieve/all', () => {
    it('retrieves the current employee requests', async () => {
      const data = { data: [leaveRequest], count: 1, page: 1, limit: 10 };
      leaveService.listMyRequests.mockResolvedValue(data);

      const response = await request(app.getHttpServer()).get(
        '/leave/requests/your/retrieve/all?batch=1&limit=10&status=pending&search=annual',
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(data);
      expect(leaveService.listMyRequests).toHaveBeenCalledWith(ORG_ID, user, {
        batch: 1,
        limit: 10,
        status: 'pending',
        search: 'annual',
      });
    });

    it('rejects an unknown status', async () => {
      const response = await request(app.getHttpServer()).get(
        '/leave/requests/your/retrieve/all?status=unknown',
      );

      expect(response.status).toBe(400);
      expect(leaveService.listMyRequests).not.toHaveBeenCalled();
    });
  });

  describe('GET /leave/requests/your/retrieve/single', () => {
    it('retrieves one leave request', async () => {
      leaveService.retrieveMyRequest.mockResolvedValue(leaveRequest);

      const response = await request(app.getHttpServer()).get(
        `/leave/requests/your/retrieve/single?leaveRequestId=${LEAVE_REQUEST_ID}`,
      );

      expect(response.status).toBe(200);
      expect(leaveService.retrieveMyRequest).toHaveBeenCalledWith(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
      });
    });
  });

  describe('PATCH /leave/requests/update', () => {
    it('updates a pending leave request', async () => {
      leaveService.updateMyRequest.mockResolvedValue(leaveRequest);

      const response = await request(app.getHttpServer())
        .patch('/leave/requests/update')
        .send({ leaveRequestId: LEAVE_REQUEST_ID, ...createPayload });

      expect(response.status).toBe(200);
      expect(leaveService.updateMyRequest).toHaveBeenCalledWith(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
        ...createPayload,
      });
    });
  });

  describe('PATCH /leave/requests/cancel', () => {
    it('cancels a pending leave request', async () => {
      leaveService.cancelMyRequest.mockResolvedValue({
        ...leaveRequest,
        status: 'Cancelled',
      });

      const response = await request(app.getHttpServer())
        .patch('/leave/requests/cancel')
        .send({ leaveRequestId: LEAVE_REQUEST_ID });

      expect(response.status).toBe(200);
      expect(leaveService.cancelMyRequest).toHaveBeenCalledWith(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
      });
    });
  });

  describe('GET /leave/categories/retrieve/all', () => {
    it('retrieves leave type options', async () => {
      const categories = [{ id: 'annual_leave', label: 'Annual leave' }];
      leaveService.listLeaveCategories.mockResolvedValue(categories);

      const response = await request(app.getHttpServer()).get(
        '/leave/categories/retrieve/all',
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(categories);
      expect(leaveService.listLeaveCategories).toHaveBeenCalledWith(ORG_ID);
    });
  });

  describe('GET /leave/settings/retrieve', () => {
    it('retrieves organisation leave settings for the current employee', async () => {
      const settings = {
        leaveCategories: [{ id: 'annual_leave', label: 'Annual leave', entitlementDays: 20 }],
        holidaysCountAsLeave: true,
        employmentTypes: ['full_time'],
        restrictedPeriods: [],
        leaveBalance: 15,
      };
      leaveService.getMyLeaveSettings.mockResolvedValue(settings);

      const response = await request(app.getHttpServer()).get(
        '/leave/settings/retrieve',
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(settings);
      expect(leaveService.getMyLeaveSettings).toHaveBeenCalledWith(ORG_ID);
    });
  });

  describe('GET /leave/summary/your/retrieve', () => {
    it('retrieves the current employee leave summary', async () => {
      const summary = { year: 2026, totals: { remainingDays: 10 } };
      leaveService.getMySummary.mockResolvedValue(summary);

      const response = await request(app.getHttpServer()).get(
        '/leave/summary/your/retrieve?year=2026',
      );

      expect(response.status).toBe(200);
      expect(leaveService.getMySummary).toHaveBeenCalledWith(ORG_ID, user, {
        year: 2026,
      });
    });

    it('rejects an invalid year', async () => {
      const response = await request(app.getHttpServer()).get(
        '/leave/summary/your/retrieve?year=1999',
      );

      expect(response.status).toBe(400);
      expect(leaveService.getMySummary).not.toHaveBeenCalled();
    });
  });
});
