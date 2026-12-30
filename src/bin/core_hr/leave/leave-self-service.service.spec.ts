import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { AppException } from '../../../common/response/app-exception';
import { LeaveService } from './leave.service';
import { LeaveRequestStatus } from './enum/leave.enum';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ba';
const OTHER_EMPLOYEE_ID = '64f1b2c3d4e5f678901234bb';
const LEAVE_REQUEST_ID = '64f1b2c3d4e5f678901234bc';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const user = {
  userId: 'usr123',
  email: 'employee@example.com',
  organizationId: ORG_ID,
  employeeId: EMPLOYEE_ID,
};

const categories = [
  { id: 'annual_leave', label: 'Annual leave' },
  { id: 'sick_leave', label: 'Sick leave' },
];

const employee = {
  _id: EMPLOYEE_ID,
  organizationId: ORG_ID,
  employeeId: 'FHR0001',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  avatarUrl: null,
  jobTitleCode: 'eng',
  departmentCode: 'eng',
};

const relief = {
  _id: OTHER_EMPLOYEE_ID,
  organizationId: ORG_ID,
  employeeId: 'EMP-001',
  firstName: 'Sophia',
  lastName: 'Martin',
  email: 'sophia@example.com',
  avatarUrl: 'https://x/sophia.png',
  jobTitleCode: 'se',
  departmentCode: 'eng',
  status: 'active',
};

const createDto = {
  leaveCategoryId: 'annual_leave',
  startDate: '2026-03-02',
  endDate: '2026-03-03',
  durationDays: 2,
  reliefStaffId: OTHER_EMPLOYEE_ID,
  note: 'Vacation',
};

const buildRequest = (overrides: Record<string, any> = {}) => ({
  _id: LEAVE_REQUEST_ID,
  organizationId: ORG_ID,
  employeeId: EMPLOYEE_ID,
  employee: {
    employeeId: EMPLOYEE_ID,
    employeeUniqueId: 'FHR0001',
    employeeName: 'John Doe',
    email: 'john.doe@example.com',
    avatarUrl: null,
    jobTitle: 'Engineer',
    departmentCode: 'eng',
    department: 'Engineering',
  },
  leaveCategoryId: 'annual_leave',
  leaveCategory: { id: 'annual_leave', label: 'Annual leave' },
  startDate: new Date(2026, 2, 2),
  endDate: new Date(2026, 2, 4),
  durationDays: 2,
  reliefEmployee: null,
  note: 'Vacation',
  attachmentUrls: [],
  status: LeaveRequestStatus.PENDING,
  requestedAt: new Date(2026, 1, 27),
  reviewedBy: null,
  reviewedAt: null,
  reviewComment: null,
  rejectionReason: null,
  createdAt: new Date(2026, 1, 27),
  updatedAt: new Date(2026, 1, 27),
  ...overrides,
});

describe('LeaveService (employee self-service)', () => {
  let leaveRequestRepository: {
    create: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
    paginatedQuery: jest.Mock<AnyPromiseFn>;
    findForSummary: jest.Mock<AnyPromiseFn>;
  };
  let leaveBalanceRepository: {
    findForEmployeesYear: jest.Mock<AnyPromiseFn>;
    upsertDefaults: jest.Mock<AnyPromiseFn>;
  };
  let employeeRepository: {
    findById: jest.Mock<AnyPromiseFn>;
    findByOrganization: jest.Mock<AnyPromiseFn>;
  };
  let organizationRepository: { findOrg: jest.Mock<AnyPromiseFn> };
  let organizationDepartmentRepository: {
    findByOrganization: jest.Mock<AnyPromiseFn>;
  };
  let jobTitleRepository: { findByOrganization: jest.Mock<AnyPromiseFn> };
  let notificationService: { dispatch: jest.Mock<AnyPromiseFn> };
  let service: LeaveService;
  let people: Record<string, any>;

  beforeEach(() => {
    jest.clearAllMocks();

    leaveRequestRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      updateById: jest.fn(),
      paginatedQuery: jest.fn(),
      findForSummary: jest.fn(),
    };
    leaveBalanceRepository = {
      findForEmployeesYear: jest.fn(),
      upsertDefaults: jest.fn(),
    };
    employeeRepository = {
      findById: jest.fn(),
      findByOrganization: jest.fn(),
    };
    organizationRepository = { findOrg: jest.fn() };
    organizationDepartmentRepository = { findByOrganization: jest.fn() };
    jobTitleRepository = { findByOrganization: jest.fn() };
    notificationService = { dispatch: jest.fn() };

    service = new LeaveService(
      leaveRequestRepository as any,
      leaveBalanceRepository as any,
      employeeRepository as any,
      organizationRepository as any,
      organizationDepartmentRepository as any,
      jobTitleRepository as any,
      notificationService as any,
      undefined as any,
      { forEmployees: async () => new Map() } as any,
      { findAll: async () => [] } as any,
    );

    organizationRepository.findOrg.mockResolvedValue({
      leaveManagement: { leaveCategories: categories },
      leaveEntitlement: { leaveBalance: 15 },
    });
    people = { [EMPLOYEE_ID]: employee, [OTHER_EMPLOYEE_ID]: relief };
    employeeRepository.findById.mockImplementation(
      async (id: string) => people[id] ?? null,
    );
    organizationDepartmentRepository.findByOrganization.mockResolvedValue([
      { code: 'eng', name: 'Engineering' },
    ]);
    jobTitleRepository.findByOrganization.mockResolvedValue([
      { code: 'eng', name: 'Engineer' },
    ]);
  });

  describe('listMyRequests', () => {
    it('scopes results to the current employee and maps UI statuses', async () => {
      leaveRequestRepository.paginatedQuery.mockResolvedValue({
        items: [
          buildRequest(),
          buildRequest({
            _id: '64f1b2c3d4e5f678901234bd',
            leaveCategoryId: 'sick_leave',
            leaveCategory: { id: 'sick_leave', label: 'Sick leave' },
            status: LeaveRequestStatus.REJECTED,
          }),
          buildRequest({
            _id: '64f1b2c3d4e5f678901234be',
            status: LeaveRequestStatus.APPROVED,
            startDate: new Date(2024, 6, 27),
            endDate: new Date(2024, 6, 29),
          }),
        ],
        total: 3,
      });

      const result = await service.listMyRequests(ORG_ID, user, {
        batch: 1,
        limit: 10,
      });

      expect(result.count).toBe(3);
      expect(result.data.map((item: any) => item.status)).toEqual([
        'pending',
        'denied',
        'completed',
      ]);
      expect(result.data[0]).toMatchObject({
        leaveRequestId: LEAVE_REQUEST_ID,
        employeeId: EMPLOYEE_ID,
        leaveType: 'Annual leave',
        duration: '2 days',
        requestedOn: '2026-02-27',
      });
      expect(leaveRequestRepository.paginatedQuery).toHaveBeenCalledWith(
        { $and: [{ organizationId: ORG_ID }, { employeeId: EMPLOYEE_ID }] },
        { createdAt: -1 },
        1,
        10,
      );
    });
  });

  describe('createRequest', () => {
    it('creates a pending request using the default leave balance', async () => {
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      leaveRequestRepository.findForSummary.mockResolvedValue([]);
      leaveRequestRepository.create.mockImplementation(async (data: any) =>
        buildRequest(data),
      );

      const result = await service.createRequest(ORG_ID, user, createDto);

      expect(leaveBalanceRepository.upsertDefaults).toHaveBeenCalledWith(
        ORG_ID,
        2026,
        [
          {
            employeeId: EMPLOYEE_ID,
            leaveCategoryId: 'annual_leave',
            entitledDays: 15,
          },
        ],
      );
      expect(leaveRequestRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          employeeId: EMPLOYEE_ID,
          leaveCategoryId: 'annual_leave',
          status: LeaveRequestStatus.PENDING,
          durationDays: 2,
          reliefEmployee: expect.objectContaining({
            id: OTHER_EMPLOYEE_ID,
            name: 'Sophia Martin',
          }),
          note: 'Vacation',
        }),
      );
      expect(result).toMatchObject({
        leaveRequestId: LEAVE_REQUEST_ID,
        status: 'pending',
        leaveType: 'Annual leave',
      });
      expect(result.reliefStaff).toEqual({
        _id: OTHER_EMPLOYEE_ID,
        firstName: 'Sophia',
        lastName: 'Martin',
        email: 'sophia@example.com',
        avatarUrl: 'https://x/sophia.png',
        employeeId: 'EMP-001',
        departmentCode: 'eng',
        jobTitleCode: 'se',
      });
    });

    it.each([
      ['does not exist', () => delete people[OTHER_EMPLOYEE_ID], 'not found'],
      [
        'works for another company',
        () =>
          (people[OTHER_EMPLOYEE_ID] = { ...relief, organizationId: 'other' }),
        'not found',
      ],
      [
        'has left',
        () =>
          (people[OTHER_EMPLOYEE_ID] = { ...relief, status: 'terminated' }),
        'must be an active employee',
      ],
    ])('refuses relief staff who %s', async (_name, change, message) => {
      change();

      await expect(
        service.createRequest(ORG_ID, user, createDto),
      ).rejects.toThrow(message);
      expect(leaveRequestRepository.create).not.toHaveBeenCalled();
    });

    it('refuses the person asking as their own relief staff', async () => {
      await expect(
        service.createRequest(ORG_ID, user, {
          ...createDto,
          reliefStaffId: EMPLOYEE_ID,
        }),
      ).rejects.toThrow('your own relief staff');
    });

    it('rejects a request when other leave types have used up the shared balance', async () => {
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      leaveRequestRepository.findForSummary.mockResolvedValue([
        buildRequest({
          _id: 'another-request',
          leaveCategoryId: 'sick_leave',
          status: LeaveRequestStatus.APPROVED,
          durationDays: 14,
        }),
      ]);

      await expect(
        service.createRequest(ORG_ID, user, createDto),
      ).rejects.toBeInstanceOf(AppException);
      expect(leaveRequestRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('retrieveMyRequest', () => {
    it('returns null for relief staff typed in before the dropdown', async () => {
      leaveRequestRepository.findById.mockResolvedValue(
        buildRequest({ reliefStaff: 'Old Name', reliefEmployee: undefined }),
      );

      const result = await service.retrieveMyRequest(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
      });

      expect(result.reliefStaff).toBeNull();
    });

    it('does not expose another employee request', async () => {
      leaveRequestRepository.findById.mockResolvedValue(
        buildRequest({ employeeId: OTHER_EMPLOYEE_ID }),
      );

      await expect(
        service.retrieveMyRequest(ORG_ID, user, {
          leaveRequestId: LEAVE_REQUEST_ID,
        }),
      ).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('updateMyRequest', () => {
    it('excludes the current pending request from balance validation', async () => {
      const pendingRequest = buildRequest();
      leaveRequestRepository.findById.mockResolvedValue(pendingRequest);
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([
        {
          employeeId: EMPLOYEE_ID,
          leaveCategoryId: 'annual_leave',
          entitledDays: 3,
          carriedOverDays: 0,
          adjustmentDays: 0,
        },
      ]);
      leaveRequestRepository.findForSummary.mockResolvedValue([pendingRequest]);
      leaveRequestRepository.updateById.mockResolvedValue(
        buildRequest({ durationDays: 2, note: 'Updated vacation' }),
      );

      const result = await service.updateMyRequest(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
        ...createDto,
        note: 'Updated vacation',
      });

      expect(leaveRequestRepository.updateById).toHaveBeenCalledWith(
        LEAVE_REQUEST_ID,
        expect.objectContaining({
          durationDays: 2,
          note: 'Updated vacation',
          reliefEmployee: expect.objectContaining({ id: OTHER_EMPLOYEE_ID }),
        }),
      );
      expect(result.note).toBe('Updated vacation');
    });
  });

  describe('cancelMyRequest', () => {
    it('cancels a pending request', async () => {
      leaveRequestRepository.findById.mockResolvedValue(buildRequest());
      leaveRequestRepository.updateById.mockResolvedValue(
        buildRequest({ status: LeaveRequestStatus.CANCELLED }),
      );

      const result = await service.cancelMyRequest(ORG_ID, user, {
        leaveRequestId: LEAVE_REQUEST_ID,
      });

      expect(leaveRequestRepository.updateById).toHaveBeenCalledWith(
        LEAVE_REQUEST_ID,
        expect.objectContaining({ status: LeaveRequestStatus.CANCELLED }),
      );
      expect(result.status).toBe('cancelled');
    });

    it('rejects a request that is not pending', async () => {
      leaveRequestRepository.findById.mockResolvedValue(
        buildRequest({ status: LeaveRequestStatus.APPROVED }),
      );

      await expect(
        service.cancelMyRequest(ORG_ID, user, {
          leaveRequestId: LEAVE_REQUEST_ID,
        }),
      ).rejects.toBeInstanceOf(AppException);
      expect(leaveRequestRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('listLeaveCategories', () => {
    it('uses the configured default leave balance when entitlement is unset', async () => {
      const result = await service.listLeaveCategories(ORG_ID);

      expect(result).toEqual([
        {
          id: 'annual_leave',
          label: 'Annual leave',
        },
        {
          id: 'sick_leave',
          label: 'Sick leave',
        },
      ]);
    });
  });

  describe('getMyLeaveSettings', () => {
    it('returns only the employee-facing organisation leave settings', async () => {
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: {
          leaveCategories: categories,
          holidaysCountAsLeave: true,
        },
        leaveEntitlement: {
          employmentTypes: ['full_time', 'part_time'],
          restrictedPeriods: [
            {
              id: 'winter_break',
              name: 'Winter break',
              startDate: '2026-12-24',
              endDate: '2026-12-26',
              departmentCodes: ['eng'],
            },
          ],
          leaveBalance: 18,
        },
      });

      const result = await service.getMyLeaveSettings(ORG_ID);

      expect(result).toEqual({
        leaveCategories: [
          { id: 'annual_leave', label: 'Annual leave' },
          { id: 'sick_leave', label: 'Sick leave' },
        ],
        holidaysCountAsLeave: true,
        employmentTypes: ['full_time', 'part_time'],
        restrictedPeriods: [
          {
            id: 'winter_break',
            name: 'Winter break',
            startDate: '2026-12-24',
            endDate: '2026-12-26',
            departmentCodes: ['eng'],
          },
        ],
        leaveBalance: 18,
      });
      expect(organizationRepository.findOrg).toHaveBeenCalledWith(
        { _id: ORG_ID },
        'leaveManagement leaveEntitlement',
      );
    });

    it('uses defaults when leave settings are not configured', async () => {
      organizationRepository.findOrg.mockResolvedValue(null);

      await expect(service.getMyLeaveSettings(ORG_ID)).resolves.toEqual({
        leaveCategories: [],
        holidaysCountAsLeave: false,
        employmentTypes: ['full_time', 'part_time', 'intern', 'contract'],
        restrictedPeriods: [],
        leaveBalance: 15,
      });
    });
  });

  describe('getMySummary', () => {
    it('returns balances for the current employee', async () => {
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([
        {
          employeeId: EMPLOYEE_ID,
          leaveCategoryId: 'annual_leave',
          entitledDays: 15,
          carriedOverDays: 0,
          adjustmentDays: 0,
        },
      ]);
      leaveRequestRepository.findForSummary.mockResolvedValue([
        buildRequest({ status: LeaveRequestStatus.PENDING, durationDays: 2 }),
      ]);

      const result = await service.getMySummary(ORG_ID, user, { year: 2026 });

      expect(result.year).toBe(2026);
      expect(result.leaveBalances[0]).toMatchObject({
        leaveCategoryId: 'annual_leave',
        entitledDays: 15,
        pendingDays: 2,
        remainingDays: 13,
      });
      expect(result.pendingRequests).toBe(1);
    });
  });
});
