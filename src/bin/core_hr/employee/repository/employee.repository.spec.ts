import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { EmployeeRepository } from './employee.repository';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

describe('EmployeeRepository.paginatedQuery', () => {
  let repository: EmployeeRepository;
  let find: jest.Mock;
  let countDocuments: jest.Mock;

  beforeEach(() => {
    const query: any = {
      sort: () => query,
      skip: () => query,
      limit: () => query,
      select: () => query,
      exec: jest.fn<AnyPromiseFn>().mockResolvedValue([]),
    };
    find = jest.fn(() => query);
    countDocuments = jest.fn(() => ({
      exec: jest.fn<AnyPromiseFn>().mockResolvedValue(0),
    }));
    repository = new EmployeeRepository({ find, countDocuments } as any);
  });

  const where = () => find.mock.calls[0][0] as Record<string, any>;

  it('scopes to the organization with no other filters', async () => {
    await repository.paginatedQuery({ organizationId: 'org1' }, {}, 1, 10);

    expect(where()).toEqual({ $and: [{ organizationId: 'org1' }] });
  });

  it('searches names, email and employee IDs', async () => {
    await repository.paginatedQuery(
      { organizationId: 'org1', search: 'E-00(1' },
      {},
      1,
      10,
    );

    const search = where().$and[1].$or as Record<string, RegExp>[];
    const fields = search.map((condition) => Object.keys(condition)[0]);
    expect(fields).toEqual([
      'firstName',
      'lastName',
      'email',
      'employeeId',
      'employeeUniqueId',
    ]);
    // Regex characters are matched literally.
    expect(search[4].employeeUniqueId.test('e-00(1')).toBe(true);
  });

  it('matches a full name across first and last name', async () => {
    await repository.paginatedQuery(
      { organizationId: 'org1', search: 'Jane Smith' },
      {},
      1,
      10,
    );

    const fullName = where().$and[1].$or[5];
    expect(fullName.firstName.test('Jane')).toBe(true);
    expect(fullName.lastName.test('Smith')).toBe(true);
  });

  it('applies the field filters', async () => {
    await repository.paginatedQuery(
      {
        organizationId: 'org1',
        departmentCode: 'eng',
        jobTitleCode: 'swe',
        jobType: 'full_time' as any,
        status: 'active' as any,
        location: 'Lagos',
        supervisorId: 'sup1',
      },
      {},
      1,
      10,
    );

    const conditions = where().$and;
    expect(conditions).toEqual(
      expect.arrayContaining([
        { departmentCode: 'eng' },
        { jobTitleCode: 'swe' },
        { jobType: 'full_time' },
        { status: { $in: ['active', 'on_leave'] }, _id: { $nin: [] } },
        { supervisorId: 'sup1' },
      ]),
    );
    const location = conditions.find((c: any) => c['homeAddress.state'])[
      'homeAddress.state'
    ];
    expect(location.test('lagos')).toBe(true);
    expect(location.test('Lagos Island')).toBe(false);
  });
});
