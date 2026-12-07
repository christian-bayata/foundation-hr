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
    {} as never,
    requestRepository as never,
    {} as never,
  );

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 12));
    requestRepository.findAll.mockResolvedValue([
      { employeeId: 'left', details: { terminationDate: '2026-03-31' } },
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
