import { EmployeeStatus } from '../employee/enum/employee.enum';
import { AnalyticsService } from './analytics.service';

const employee = (id: string, overrides: Record<string, unknown> = {}) => ({
  _id: id,
  firstName: 'Ada',
  lastName: id,
  email: `${id}@example.com`,
  status: EmployeeStatus.ACTIVE,
  employeeType: 'employee',
  jobType: 'full_time',
  employmentDate: new Date(2025, 0, 15),
  personalDetails: {
    sex: 'female',
    religion: 'christianity',
    dateOfBirth: new Date(1996, 5, 1),
  },
  homeAddress: { state: 'Lagos' },
  ...overrides,
});

describe('AnalyticsService.getEmployeeAnalysis', () => {
  const employeeRepository = { findByOrganization: jest.fn() };
  const requestRepository = { findAll: jest.fn() };
  const service = new AnalyticsService(
    employeeRepository as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    requestRepository as never,
    {} as never,
  );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12));
    requestRepository.findAll.mockResolvedValue([
      {
        employeeId: 'left',
        details: { terminationDate: '2026-03-31T00:00:00.000Z' },
      },
    ]);
    employeeRepository.findByOrganization.mockResolvedValue([
      employee('a'),
      employee('b', {
        status: EmployeeStatus.ON_LEAVE,
        jobType: 'intern',
        personalDetails: { sex: 'male', religion: 'islam' },
        homeAddress: { state: 'Ogun' },
      }),
      // Missing values: counted in the total, left out of the charts.
      employee('c', {
        jobType: null,
        employmentDate: new Date(2026, 11, 20),
        personalDetails: null,
        homeAddress: null,
      }),
      employee('left', { status: EmployeeStatus.TERMINATED }),
      employee('draft', { status: EmployeeStatus.DRAFT }),
      employee('suspended', { status: EmployeeStatus.SUSPENDED }),
    ]);
  });

  afterEach(() => jest.useRealTimers());

  it('returns every category over the current workforce', async () => {
    const result = await service.getEmployeeAnalysis('org', {});

    expect(Object.keys(result)).toEqual([
      'period',
      'totalEmployees',
      'statusTotals',
      'genderDistribution',
      'employmentTrend',
      'workforceDiversity',
      'employmentType',
      'ageGroups',
    ]);
    expect(result.period).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(result.totalEmployees).toBe(3);
    expect(result.genderDistribution).toEqual([
      { gender: 'male', label: 'Male', count: 1, percentage: 50 },
      { gender: 'female', label: 'Female', count: 1, percentage: 50 },
    ]);
    expect(result.workforceDiversity.map((item) => item.count)).toEqual([
      1, 1, 0,
    ]);
    expect(result.employmentType.map((item) => item.count)).toEqual([1, 0, 1]);
    expect(result.ageGroups.map((item) => [item.label, item.count])).toEqual([
      ['16-24', 0],
      ['25-34', 1],
      ['35-44', 0],
      ['45-54', 0],
      ['55-64', 0],
      ['65+', 0],
    ]);
  });

  it('counts leavers until their last working day', async () => {
    const { employmentTrend } = await service.getEmployeeAnalysis('org', {});

    expect(employmentTrend).toHaveLength(12);
    expect(employmentTrend[0]).toEqual({ month: '2026-01', headcount: 3 });
    expect(employmentTrend[2]).toEqual({ month: '2026-03', headcount: 3 });
    expect(employmentTrend[3]).toEqual({ month: '2026-04', headcount: 2 });
    // The 20 December joiner has not started as of today.
    expect(employmentTrend[11]).toEqual({ month: '2026-12', headcount: 2 });
  });

  it.each([
    [{ religion: 'islam' }, 1],
    [{ state: 'lagos' }, 1],
    [{ search: 'ada a' }, 1],
    [{ search: 'c@example' }, 1],
    [{ employeeType: 'contractor' }, 0],
  ])('applies the filter %p', async (query, total) => {
    const result = await service.getEmployeeAnalysis('org', query as never);

    expect(result.totalEmployees).toBe(total);
  });
});

describe('AnalyticsService.getOffboardingAnalysis', () => {
  const exit = (
    id: string,
    typeId: string,
    reason: string | null,
    lastWorkingDay: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    _id: id,
    employeeId: id,
    status: 'approved',
    employee: { departmentCode: 'LEGAL' },
    details: {
      terminationType: typeId,
      reasonForTermination: reason,
      terminationDate: `${lastWorkingDay}T00:00:00.000Z`,
    },
    ...overrides,
  });

  const service = new AnalyticsService(
    {
      findByOrganization: jest.fn().mockResolvedValue([
        employee('a', {
          status: EmployeeStatus.TERMINATED,
          departmentCode: 'LEGAL',
        }),
        employee('b'),
        employee('c'),
        employee('d', { homeAddress: { state: 'Ogun' } }),
      ]),
    } as never,
    {
      findOrg: jest.fn().mockResolvedValue({
        offboarding: {
          offboardingTypes: [
            { id: 'termination', label: 'Termination' },
            { id: 'resignation', label: 'Resignation' },
          ],
          exitReasons: [{ id: 'relocation', label: 'Relocation' }],
        },
      }),
    } as never,
    {
      findByOrganization: jest
        .fn()
        .mockResolvedValue([{ code: 'LEGAL', name: 'Legal' }]),
    } as never,
    {} as never,
    {} as never,
    {
      findAll: jest.fn().mockResolvedValue([
        exit('a', 'resignation', 'relocation', '2026-03-10'),
        exit('b', 'retirement', null, '2026-12-20', {
          status: 'pending',
          employee: {},
        }),
        exit('c', 'termination', 'Relocation', '2025-06-01', {
          status: 'pending',
        }),
        exit('d', 'termination', 'Relocation', '2026-05-01', {
          status: 'cancelled',
        }),
      ]),
    } as never,
    { findByRequestIds: jest.fn().mockResolvedValue([]) } as never,
  );

  beforeEach(() =>
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12)),
  );
  afterEach(() => jest.useRealTimers());

  it('builds every section from exits in the last 12 months', async () => {
    const result = await service.getOffboardingAnalysis('org', {});

    expect(result).toMatchObject({
      period: { startDate: '2026-01-01', endDate: '2026-12-31' },
      totalExits: 2,
      pendingRequests: 2,
      totalResignations: 1,
      totalTerminations: 0,
    });
    // Month-end headcounts: three, plus the leaver in January and February.
    expect(result.attritionRate).toBe(63.2);
    expect(result.exitTrend).toHaveLength(12);
    expect(result.exitTrend[2]).toEqual({
      month: '2026-03',
      exitTypes: [
        { exitTypeId: 'termination', label: 'Termination', count: 0 },
        { exitTypeId: 'resignation', label: 'Resignation', count: 1 },
      ],
    });
    expect(result.topExitReasons).toEqual([
      {
        exitReasonId: 'relocation',
        label: 'Relocation',
        count: 1,
        percentage: 50,
      },
    ]);
    expect(result.exitsByDepartment).toEqual([
      {
        departmentCode: 'LEGAL',
        department: 'Legal',
        count: 1,
        percentage: 50,
      },
    ]);
  });

  it('applies filters to every section', async () => {
    const result = await service.getOffboardingAnalysis('org', {
      state: 'Ogun',
    });

    expect(result).toMatchObject({
      totalExits: 0,
      pendingRequests: 0,
      attritionRate: 0,
      topExitReasons: [],
      exitsByDepartment: [],
    });
  });
});

describe('AnalyticsService.getOnboardingAnalysis', () => {
  const workflow = [
    {
      id: 'invite',
      stepName: 'Adding and inviting new employee',
      isSystem: true,
    },
    { id: 'medical', stepName: 'Medical checks', isSystem: false },
    { id: 'assets', stepName: 'Branded assets', isSystem: false },
  ];
  const at = (hour: number) => new Date(2026, 2, 10, hour);
  const step = (
    stepId: string,
    stepName: string,
    isSystem: boolean,
    completedAt: Date | null,
    startedAt: Date | null = null,
  ) => ({
    stepId,
    stepName,
    isSystem,
    isCompleted: completedAt != null,
    startedAt,
    completedAt,
  });
  // Each copy of a system step carries a different id.
  const invite = (copyId: string, completedAt: Date | null) =>
    step(copyId, workflow[0].stepName, true, completedAt, at(9));

  const service = new AnalyticsService(
    {
      findByOrganization: jest.fn().mockResolvedValue([
        employee('a', {
          departmentCode: 'LEGAL',
          employeeOnboardingSteps: [
            invite('copy-1', at(10)),
            step('medical', 'Old name', false, null),
          ],
        }),
        employee('b', {
          employeeOnboardingSteps: [
            invite('copy-2', at(11)),
            step('medical', 'Medical checks', false, at(13)),
          ],
        }),
        // Waiting on a step that has since been removed from the workflow.
        employee('c', {
          employeeOnboardingSteps: [
            invite('copy-3', at(12)),
            step('removed', 'Removed step', false, null),
          ],
        }),
        employee('d'),
      ]),
    } as never,
    {} as never,
    {
      findByOrganization: jest
        .fn()
        .mockResolvedValue([{ code: 'LEGAL', name: 'Legal' }]),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {
      getEmployeeWorkflow: jest
        .fn()
        .mockResolvedValue({ onboarding: workflow }),
    } as never,
  );

  beforeEach(() =>
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12)),
  );
  afterEach(() => jest.useRealTimers());

  it('counts every copy of a step as the current workflow step', async () => {
    const result = await service.getOnboardingAnalysis('org', {});

    expect(result.totalOnboarding).toBe(3);
    expect(result.stageSummary.map((item) => item.employees)).toEqual([
      0, 1, 0,
    ]);
    expect(result.onboardingTrend).toHaveLength(12);
    expect(
      result.onboardingTrend[2].steps.map((item) => item.completed),
    ).toEqual([3, 1, 0]);
    // Measured from the start of onboarding at 09:00.
    expect(
      result.averageStageCompletionTime.map((item) => [
        item.averageMinutes,
        item.completions,
      ]),
    ).toEqual([
      [120, 3],
      [240, 1],
      [null, 0],
    ]);
    expect(result.onboardingByDepartment).toEqual([
      {
        departmentCode: 'LEGAL',
        department: 'Legal',
        count: 1,
        percentage: 100,
      },
    ]);
  });
});

describe('AnalyticsService.getLeaveAnalysis', () => {
  const leave = (
    employeeId: string,
    status: string,
    start: Date,
    durationDays: number,
    leaveCategoryId = 'annual',
  ) => ({
    _id: `${employeeId}-${status}-${start.getTime()}`,
    employeeId,
    status,
    leaveCategoryId,
    startDate: start,
    endDate: new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + durationDays - 1,
    ),
    durationDays,
    requestedAt: start,
  });

  const service = new AnalyticsService(
    {
      findByOrganization: jest
        .fn()
        .mockResolvedValue([
          employee('a', { departmentCode: 'LEGAL' }),
          employee('b'),
          employee('c'),
          employee('draft', { status: EmployeeStatus.DRAFT }),
        ]),
    } as never,
    {
      findOrg: jest.fn().mockResolvedValue({
        leaveManagement: {
          leaveCategories: [
            { id: 'annual', label: 'Annual leave' },
            { id: 'sick', label: 'Sick leave' },
          ],
        },
        leaveEntitlement: { leaveBalance: 10 },
      }),
    } as never,
    {
      findByOrganization: jest
        .fn()
        .mockResolvedValue([{ code: 'LEGAL', name: 'Legal' }]),
    } as never,
    {
      findAll: jest.fn().mockResolvedValue([
        leave('a', 'approved', new Date(2026, 2, 2), 5),
        leave('b', 'approved', new Date(2026, 2, 9), 2, 'removed'),
        leave('b', 'pending', new Date(2026, 3, 6), 1),
        leave('b', 'rejected', new Date(2026, 4, 4), 1),
        // Outside both the period and the leave year.
        leave('c', 'approved', new Date(2025, 5, 2), 3),
      ]),
    } as never,
    { findForEmployeesYear: jest.fn().mockResolvedValue([]) } as never,
    {} as never,
    {} as never,
    {} as never,
    { forEmployees: async () => new Map() } as never,
  );

  beforeEach(() =>
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12)),
  );
  afterEach(() => jest.useRealTimers());

  it('builds every section from the matching leave', async () => {
    const result = await service.getLeaveAnalysis('org', {});

    expect(result).toMatchObject({
      totalLeaveRequests: 4,
      approvedLeaves: 2,
      pendingLeaves: 1,
      deniedLeaves: 1,
      // 5 used of 30 entitled; leave of a removed type uses no balance.
      leaveUtilisationRate: 16.7,
    });
    expect(result.leaveTrend).toHaveLength(12);
    expect(result.leaveTrend[2]).toEqual({
      month: '2026-03',
      leaveTypes: [
        { leaveCategoryId: 'annual', label: 'Annual leave', count: 1 },
        { leaveCategoryId: 'sick', label: 'Sick leave', count: 0 },
      ],
    });
    expect(result.topLeaveUtilisers).toEqual([
      {
        employeeId: 'a',
        employeeName: 'Ada a',
        avatarUrl: null,
        usedDays: 5,
        entitledDays: 10,
        percentage: 50,
      },
    ]);
    expect(result.leaveUsageByDepartment).toEqual([
      {
        departmentCode: 'LEGAL',
        department: 'Legal',
        usedDays: 5,
        percentage: 100,
      },
    ]);
  });
});
