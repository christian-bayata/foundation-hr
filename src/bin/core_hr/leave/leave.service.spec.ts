import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { AppException } from '../../../common/response/app-exception';
import { LeaveService } from './leave.service';
import { LeaveRequestStatus } from './enum/leave.enum';
import { DashboardInterval } from '../dashboard/enum/dashboard.enum';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ba';
const EMPLOYEE_TWO_ID = '64f1b2c3d4e5f678901234bb';
const DRAFT_EMPLOYEE_ID = '64f1b2c3d4e5f678901234bc';
const LEAVE_REQUEST_ID = '64f1b2c3d4e5f678901234bd';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const user = { userId: 'usr123', email: 'admin@example.com' };

const categories = [
  { id: 'annual_leave', label: 'Annual leave' },
  { id: 'sick_leave', label: 'Sick leave' },
];

const buildEmployee = (overrides: Record<string, any> = {}) => ({
  _id: EMPLOYEE_ID,
  organizationId: ORG_ID,
  employeeId: 'FHR0001',
  employeeUniqueId: 'E-0001',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  avatarUrl: null,
  jobTitleCode: 'eng',
  departmentCode: 'eng',
  status: 'active',
  ...overrides,
});

const today = new Date();
const approvedStart = new Date(today);
approvedStart.setDate(today.getDate() - 1);
const approvedEnd = new Date(today);
approvedEnd.setDate(today.getDate() + 1);

const buildLeaveRequest = (overrides: Record<string, any> = {}) => ({
  _id: LEAVE_REQUEST_ID,
  organizationId: ORG_ID,
  employeeId: EMPLOYEE_ID,
  employee: {
    employeeId: EMPLOYEE_ID,
    employeeUniqueId: 'E-0001',
    employeeName: 'John Doe',
    email: 'john.doe@example.com',
    avatarUrl: null,
    jobTitle: 'Engineer',
    departmentCode: 'eng',
    department: 'Engineering',
  },
  leaveCategoryId: 'annual_leave',
  leaveCategory: { id: 'annual_leave', label: 'Annual leave' },
  startDate: approvedStart,
  endDate: approvedEnd,
  durationDays: 3,
  reliefEmployee: null as any,
  note: 'Family trip',
  attachmentUrls: [],
  status: LeaveRequestStatus.PENDING,
  requestedAt: new Date(),
  reviewedBy: null,
  reviewedAt: null,
  reviewComment: null,
  rejectionReason: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('LeaveService', () => {
  let leaveRequestRepository: {
    create: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
    paginatedQuery: jest.Mock<AnyPromiseFn>;
    findAll: jest.Mock<AnyPromiseFn>;
    findForSummary: jest.Mock<AnyPromiseFn>;
    findHistoryForEmployees: jest.Mock<AnyPromiseFn>;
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

  beforeEach(() => {
    jest.clearAllMocks();

    leaveRequestRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      updateById: jest.fn(),
      paginatedQuery: jest.fn(),
      findAll: jest.fn(),
      findForSummary: jest.fn(),
      findHistoryForEmployees: jest.fn<AnyPromiseFn>().mockResolvedValue([]),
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
  });

  describe('listRequests', () => {
    it('returns paginated leave requests scoped to the organization', async () => {
      leaveRequestRepository.paginatedQuery.mockResolvedValue({
        items: [buildLeaveRequest()],
        total: 1,
      });
      leaveRequestRepository.findHistoryForEmployees.mockResolvedValue([
        buildLeaveRequest(),
        buildLeaveRequest({
          leaveCategory: { id: 'sick_leave', label: 'Sick leave' },
          durationDays: 2,
          status: LeaveRequestStatus.APPROVED,
        }),
        buildLeaveRequest({ employeeId: 'another-employee' }),
      ]);
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: { leaveCategories: categories },
      });
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      leaveRequestRepository.findForSummary.mockResolvedValue([
        buildLeaveRequest({
          status: LeaveRequestStatus.APPROVED,
          durationDays: 3,
        }),
      ]);

      const result = await service.listRequests(ORG_ID, {
        batch: 1,
        limit: 10,
        status: LeaveRequestStatus.PENDING,
        search: 'john',
      });

      expect(result.count).toBe(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({
        id: LEAVE_REQUEST_ID,
        status: LeaveRequestStatus.PENDING,
        leaveCategory: { id: 'annual_leave', label: 'Annual leave' },
        durationDays: 3,
      });
      expect(result.data[0].summary).toEqual([
        { leaveType: 'Annual leave', durationDays: 3, status: 'pending' },
        { leaveType: 'Sick leave', durationDays: 2, status: 'approved' },
      ]);
      expect(result.data[0].leaveBalance).toEqual({
        entitledDays: 15,
        usedDays: 3,
        pendingDays: 0,
        remainingDays: 12,
      });
      expect(
        leaveRequestRepository.findHistoryForEmployees,
      ).toHaveBeenCalledWith(ORG_ID, [EMPLOYEE_ID]);

      const [where, sort, page, pageSize] =
        leaveRequestRepository.paginatedQuery.mock.calls[0];
      expect(where).toMatchObject({
        $and: [
          { organizationId: ORG_ID },
          { status: LeaveRequestStatus.PENDING },
          {
            $or: [
              { 'employee.employeeName': { $regex: 'john', $options: 'i' } },
              { 'employee.email': { $regex: 'john', $options: 'i' } },
              {
                'employee.employeeUniqueId': {
                  $regex: 'john',
                  $options: 'i',
                },
              },
              { 'leaveCategory.label': { $regex: 'john', $options: 'i' } },
            ],
          },
        ],
      });
      expect(sort).toEqual({ createdAt: -1 });
      expect(page).toBe(1);
      expect(pageSize).toBe(10);
    });

    it('filters requests by an overlapping date range', async () => {
      leaveRequestRepository.paginatedQuery.mockResolvedValue({
        items: [],
        total: 0,
      });

      await service.listRequests(ORG_ID, {
        startDate: '2026-03-01',
        endDate: '2026-03-31',
      });

      const [where] = leaveRequestRepository.paginatedQuery.mock.calls[0];
      expect(where).toEqual({
        $and: [
          { organizationId: ORG_ID },
          { endDate: { $gte: new Date(2026, 2, 1) } },
          {
            startDate: {
              $lte: new Date(2026, 2, 31, 23, 59, 59, 999),
            },
          },
        ],
      });
    });
  });

  describe('retrieveRequest', () => {
    it('returns the leave request detail', async () => {
      leaveRequestRepository.findById.mockResolvedValue(buildLeaveRequest());

      const result = await service.retrieveRequest(ORG_ID, {
        leaveRequestId: LEAVE_REQUEST_ID,
      });

      expect(result.employee).toMatchObject({
        employeeId: EMPLOYEE_ID,
        employeeName: 'John Doe',
        department: 'Engineering',
      });
      expect(result.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(leaveRequestRepository.findById).toHaveBeenCalledWith(
        ORG_ID,
        LEAVE_REQUEST_ID,
      );
    });

    it('throws when the leave request does not exist', async () => {
      leaveRequestRepository.findById.mockResolvedValue(null);

      await expect(
        service.retrieveRequest(ORG_ID, {
          leaveRequestId: LEAVE_REQUEST_ID,
        }),
      ).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('approveRequest', () => {
    it('approves a pending leave request', async () => {
      const request = buildLeaveRequest();
      leaveRequestRepository.findById.mockResolvedValue(request);
      leaveRequestRepository.updateById.mockResolvedValue({
        ...request,
        status: LeaveRequestStatus.APPROVED,
        reviewedAt: new Date(),
        reviewedBy: {
          userId: user.userId,
          email: user.email,
          name: null,
        },
      });

      const result = await service.approveRequest(
        ORG_ID,
        user,
        { leaveRequestId: LEAVE_REQUEST_ID, comment: 'Enjoy' },
      );

      expect(result.status).toBe(LeaveRequestStatus.APPROVED);
      expect(leaveRequestRepository.updateById).toHaveBeenCalledWith(
        LEAVE_REQUEST_ID,
        expect.objectContaining({
          status: LeaveRequestStatus.APPROVED,
          reviewComment: 'Enjoy',
          rejectionReason: null,
          reviewedBy: {
            userId: user.userId,
            email: user.email,
            name: 'admin@example.com',
          },
        }),
      );
    });

    it('rejects a leave request that is not pending', async () => {
      leaveRequestRepository.findById.mockResolvedValue(
        buildLeaveRequest({ status: LeaveRequestStatus.APPROVED }),
      );

      await expect(
        service.approveRequest(ORG_ID, user, {
          leaveRequestId: LEAVE_REQUEST_ID,
        }),
      ).rejects.toBeInstanceOf(AppException);
      expect(leaveRequestRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('rejectRequest', () => {
    it('rejects a pending leave request with a reason', async () => {
      const request = buildLeaveRequest();
      leaveRequestRepository.findById.mockResolvedValue(request);
      leaveRequestRepository.updateById.mockResolvedValue({
        ...request,
        status: LeaveRequestStatus.REJECTED,
        rejectionReason: 'Insufficient balance',
      });

      const result = await service.rejectRequest(
        ORG_ID,
        user,
        {
          leaveRequestId: LEAVE_REQUEST_ID,
          reason: 'Insufficient balance',
        },
      );

      expect(result.status).toBe(LeaveRequestStatus.REJECTED);
      expect(leaveRequestRepository.updateById).toHaveBeenCalledWith(
        LEAVE_REQUEST_ID,
        expect.objectContaining({
          status: LeaveRequestStatus.REJECTED,
          rejectionReason: 'Insufficient balance',
        }),
      );
    });

    it('rejects a leave request that is not pending', async () => {
      leaveRequestRepository.findById.mockResolvedValue(
        buildLeaveRequest({ status: LeaveRequestStatus.REJECTED }),
      );

      await expect(
        service.rejectRequest(ORG_ID, user, {
          leaveRequestId: LEAVE_REQUEST_ID,
          reason: 'Duplicate request',
        }),
      ).rejects.toBeInstanceOf(AppException);
      expect(leaveRequestRepository.updateById).not.toHaveBeenCalled();
    });
  });

  describe('getSummary', () => {
    it('builds category totals and per-employee leave balances', async () => {
      const year = new Date().getFullYear();
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: { leaveCategories: categories },
      });
      employeeRepository.findByOrganization.mockResolvedValue([
        buildEmployee(),
        buildEmployee({
          _id: EMPLOYEE_TWO_ID,
          employeeId: 'FHR0002',
          employeeUniqueId: 'E-0002',
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane.doe@example.com',
        }),
        buildEmployee({
          _id: DRAFT_EMPLOYEE_ID,
          employeeId: 'FHR0003',
          firstName: 'Draft',
          status: 'draft',
        }),
      ]);
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([
        {
          employeeId: EMPLOYEE_ID,
          leaveCategoryId: 'annual_leave',
          entitledDays: 20,
          carriedOverDays: 0,
          adjustmentDays: 0,
        },
      ]);
      leaveRequestRepository.findForSummary.mockResolvedValue([
        buildLeaveRequest({
          status: LeaveRequestStatus.APPROVED,
          durationDays: 3,
        }),
        buildLeaveRequest({
          _id: '64f1b2c3d4e5f678901234be',
          status: LeaveRequestStatus.PENDING,
          durationDays: 2,
        }),
        buildLeaveRequest({
          _id: '64f1b2c3d4e5f678901234bf',
          employeeId: EMPLOYEE_TWO_ID,
          leaveCategoryId: 'sick_leave',
          leaveCategory: { id: 'sick_leave', label: 'Sick leave' },
          status: LeaveRequestStatus.REJECTED,
          durationDays: 2,
        }),
      ]);
      organizationDepartmentRepository.findByOrganization.mockResolvedValue([
        { code: 'eng', name: 'Engineering' },
      ]);
      jobTitleRepository.findByOrganization.mockResolvedValue([
        { code: 'eng', name: 'Engineer' },
      ]);

      const result = await service.getSummary(ORG_ID, {});

      expect(result.totalEmployees).toBe(2);
      expect(result.onLeave).toBe(1);
      expect(result.pendingRequests).toBe(1);
      expect(result.approvedRequests).toBe(1);
      expect(result.rejectedRequests).toBe(1);
      expect(leaveBalanceRepository.upsertDefaults).toHaveBeenCalledWith(
        ORG_ID,
        year,
        expect.arrayContaining([
          {
            employeeId: EMPLOYEE_ID,
            leaveCategoryId: 'annual_leave',
            entitledDays: 15,
          },
          {
            employeeId: EMPLOYEE_TWO_ID,
            leaveCategoryId: 'sick_leave',
            entitledDays: 15,
          },
        ]),
      );

      expect(result.categoryTotals).toEqual([
        {
          leaveCategoryId: 'annual_leave',
          label: 'Annual leave',
          entitledDays: 30,
          usedDays: 3,
          pendingDays: 2,
          remainingDays: 25,
        },
        {
          leaveCategoryId: 'sick_leave',
          label: 'Sick leave',
          entitledDays: 30,
          usedDays: 0,
          pendingDays: 0,
          remainingDays: 25,
        },
      ]);

      const john = result.data.find(
        (employee: any) => employee.employeeId === EMPLOYEE_ID,
      );
      const jane = result.data.find(
        (employee: any) => employee.employeeId === EMPLOYEE_TWO_ID,
      );

      expect(result.duration).toBe('12_months');
      expect(result.chart).toHaveLength(12);
      expect(result.data).toHaveLength(2);
      expect(john).toMatchObject({
        employeeName: 'John Doe',
        department: 'Engineering',
        jobTitle: 'Engineer',
        totals: {
          entitledDays: 15,
          usedDays: 3,
          pendingDays: 2,
          remainingDays: 10,
        },
      });
      expect(jane).toMatchObject({
        employeeName: 'Jane Doe',
        totals: {
          entitledDays: 15,
          usedDays: 0,
          pendingDays: 0,
          remainingDays: 15,
        },
      });
    });

    it('returns every employee without pagination', async () => {
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: { leaveCategories: [] },
      });
      employeeRepository.findByOrganization.mockResolvedValue(
        Array.from({ length: 12 }, (_, index) =>
          buildEmployee({ _id: `employee-${index}` }),
        ),
      );
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      leaveRequestRepository.findForSummary.mockResolvedValue([]);
      organizationDepartmentRepository.findByOrganization.mockResolvedValue(
        [],
      );
      jobTitleRepository.findByOrganization.mockResolvedValue([]);

      const result = await service.getSummary(ORG_ID, {});

      expect(result.categoryTotals).toEqual([]);
      expect(result.data[0].leaveBalances).toEqual([]);
      expect(result.data).toHaveLength(12);
      expect(result.leaveUtilisationRate).toBe(0);
    });

    it('reports leave taken inside the selected duration', async () => {
      jest.useFakeTimers({ now: new Date(2026, 11, 10, 12) });
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: { leaveCategories: categories },
      });
      employeeRepository.findByOrganization.mockResolvedValue([
        buildEmployee(),
      ]);
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      leaveRequestRepository.findForSummary.mockResolvedValue([
        // Starts two days before the 7-day window: only half counts
        buildLeaveRequest({
          status: LeaveRequestStatus.APPROVED,
          startDate: new Date(2026, 11, 2),
          endDate: new Date(2026, 11, 5),
          durationDays: 4,
        }),
        buildLeaveRequest({
          status: LeaveRequestStatus.PENDING,
          startDate: new Date(2026, 11, 20),
          endDate: new Date(2026, 11, 21),
          durationDays: 2,
        }),
      ]);
      organizationDepartmentRepository.findByOrganization.mockResolvedValue([
        { code: 'eng', name: 'Engineering' },
      ]);
      jobTitleRepository.findByOrganization.mockResolvedValue([]);

      const result = await service.getSummary(ORG_ID, {
        duration: DashboardInterval.SEVEN_DAYS,
      });
      jest.useRealTimers();

      expect(result.chart).toHaveLength(7);
      expect(result.chart[0]).toEqual({
        date: new Date(2026, 11, 4).toISOString(),
        total: 1,
        leaveCategories: { annual_leave: 1, sick_leave: 0 },
      });
      expect(result.chart.map((point: any) => point.total)).toEqual([
        1, 1, 0, 0, 0, 0, 0,
      ]);
      expect(result.pendingRequests).toBe(1);
      expect(result.leaveUtilisationRate).toBe(13.33);
      expect(result.departmentUsage).toEqual([
        {
          departmentCode: 'eng',
          department: 'Engineering',
          totalEmployees: 1,
          usedDays: 1,
          entitledDays: 15,
          utilisationRate: 13.33,
        },
      ]);
    });

    it('filters by department id, employee and leave category', async () => {
      organizationRepository.findOrg.mockResolvedValue({
        leaveManagement: { leaveCategories: categories },
      });
      employeeRepository.findByOrganization.mockResolvedValue([
        buildEmployee(),
        buildEmployee({ _id: EMPLOYEE_TWO_ID }),
        buildEmployee({ _id: DRAFT_EMPLOYEE_ID, departmentCode: 'hr' }),
      ]);
      leaveBalanceRepository.findForEmployeesYear.mockResolvedValue([]);
      // Fractional per day, but the chart must still count one whole leave
      const taken = {
        status: LeaveRequestStatus.APPROVED,
        startDate: new Date(),
        endDate: new Date(),
        durationDays: 0.5,
      };
      leaveRequestRepository.findForSummary.mockResolvedValue([
        buildLeaveRequest(taken),
        buildLeaveRequest({
          ...taken,
          _id: '64f1b2c3d4e5f678901234be',
          leaveCategoryId: 'sick_leave',
        }),
      ]);
      organizationDepartmentRepository.findByOrganization.mockResolvedValue([
        { _id: 'dept-eng', code: 'eng', name: 'Engineering' },
      ]);
      jobTitleRepository.findByOrganization.mockResolvedValue([]);

      const result = await service.getSummary(ORG_ID, {
        departmentId: 'dept-eng',
        employeeId: EMPLOYEE_ID,
        leaveCategoryId: 'sick_leave',
      });

      expect(result.totalEmployees).toBe(1);
      expect(result.approvedRequests).toBe(1);
      expect(result.categoryTotals).toHaveLength(1);
      expect(result.data[0].leaveBalances).toHaveLength(1);
      expect(result.data[0].totals).toEqual({
        entitledDays: 15,
        usedDays: 0.5,
        pendingDays: 0,
        remainingDays: 14,
      });
      expect(result.chart[11].total).toBe(1);
      expect(result.chart[11].leaveCategories).toEqual({ sick_leave: 1 });

      const unknown = await service.getSummary(ORG_ID, {
        departmentId: 'missing',
      });
      expect(unknown.totalEmployees).toBe(0);
    });
  });

  describe('exportRequests', () => {
    it('builds an escaped CSV export', async () => {
      leaveRequestRepository.findAll.mockResolvedValue([
        buildLeaveRequest({
          status: LeaveRequestStatus.APPROVED,
          note: 'Needs "rest", please',
          reliefEmployee: { id: EMPLOYEE_TWO_ID, name: 'Sophia Martin' },
          reviewedBy: {
            userId: user.userId,
            email: user.email,
            name: 'Admin User',
          },
          reviewedAt: new Date(2026, 2, 1),
        }),
      ]);

      const result = await service.exportRequests(ORG_ID, {
        status: LeaveRequestStatus.APPROVED,
      });

      expect(result.filename).toMatch(/^leave-requests-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(result.content.split('\r\n')[0]).toBe(
        'Employee,Employee ID,Email,Department,Leave type,Duration,Start date,End date,Note,Requested on,Status,Reviewer,Reviewed date,Relief staff',
      );
      expect(result.content).toContain('John Doe,E-0001,john.doe@example.com');
      expect(result.content).toContain('"Needs ""rest"", please"');
      expect(result.content).toContain('Admin User');
      expect(result.content).toMatch(/,Sophia Martin$/);
      expect(leaveRequestRepository.findAll).toHaveBeenCalledWith(
        {
          $and: [
            { organizationId: ORG_ID },
            { status: LeaveRequestStatus.APPROVED },
          ],
        },
        { createdAt: -1 },
      );
    });
  });
});
