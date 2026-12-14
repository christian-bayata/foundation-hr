import { EmployeeChangeService } from './employee-change.service';
import { toChangeActivity } from './employee-change.utility';
import {
  EmployeeChangeAction,
  EmployeeChangeType,
} from './enum/employee-change.enum';

const ORG = 'org1';
const EMP = '64f1b2c3d4e5f678901234ab';
const ADMIN = { userId: 'u1', adminUserId: 'u1', organizationId: ORG } as any;

describe('EmployeeChangeService', () => {
  let service: EmployeeChangeService;
  let changes: {
    create: jest.Mock;
    findByEmployee: jest.Mock;
    latestPromotionDate: jest.Mock;
  };
  let employees: {
    findOne: jest.Mock;
    updateById: jest.Mock;
    findById: jest.Mock;
    findMany: jest.Mock;
  };
  let employee: any;

  beforeEach(() => {
    employee = {
      _id: EMP,
      organizationId: ORG,
      firstName: 'Uchenna',
      lastName: 'Babangida',
      jobTitleCode: 'JT1',
      departmentCode: 'D1',
      salary: 1510000,
      salaryCurrency: 'NGN',
    };
    changes = {
      create: jest.fn().mockResolvedValue({}),
      findByEmployee: jest.fn().mockResolvedValue([]),
      latestPromotionDate: jest.fn().mockResolvedValue('2027-01-01'),
    };
    employees = {
      findOne: jest.fn().mockResolvedValue(employee),
      updateById: jest.fn().mockResolvedValue(null),
      findById: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    };
    const titles: Record<string, string> = {
      JT1: 'Senior Lawyer',
      JT2: 'Head of Legal',
    };
    const depts: Record<string, string> = { D1: 'Legal', D2: 'Finance' };
    service = new EmployeeChangeService(
      changes as any,
      employees as any,
      {
        findByCode: async (_o: string, code: string) =>
          titles[code] ? { name: titles[code] } : null,
      } as any,
      {
        findByCode: async (_o: string, code: string) =>
          depts[code] ? { name: depts[code] } : null,
      } as any,
      {
        findUser: async () => ({ firstName: 'Temilade', lastName: 'Odeniyi' }),
      } as any,
    );
  });

  describe('changeRole', () => {
    it('saves the new role and logs a promotion with names as they were', async () => {
      await service.changeRole(
        ORG,
        EMP,
        {
          jobTitleCode: 'JT2',
          departmentCode: 'D1',
          effectiveDate: '2027-01-01',
          reason: ' restructure ',
          isPromotion: true,
        },
        ADMIN,
      );

      expect(employees.updateById).toHaveBeenCalledWith(EMP, {
        jobTitleCode: 'JT2',
        departmentCode: 'D1',
      });
      expect(changes.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: EmployeeChangeType.PROMOTION,
          action: EmployeeChangeAction.PROMOTED,
          from: { jobTitle: 'Senior Lawyer', department: 'Legal' },
          to: { jobTitle: 'Head of Legal', department: 'Legal' },
          effectiveDate: '2027-01-01',
          reason: 'restructure',
          actor: { userId: 'u1', name: 'Temilade Odeniyi' },
        }),
      );
    });

    it('logs a role change when it is not a promotion', async () => {
      await service.changeRole(
        ORG,
        EMP,
        {
          jobTitleCode: 'JT1',
          departmentCode: 'D2',
          effectiveDate: '2027-01-01',
        },
        ADMIN,
      );
      expect(changes.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'role_change', action: 'changed' }),
      );
    });

    it('rejects an unknown job title, an unchanged role and a bad date', async () => {
      await expect(
        service.changeRole(
          ORG,
          EMP,
          {
            jobTitleCode: 'NOPE',
            departmentCode: 'D1',
            effectiveDate: '2027-01-01',
          },
          ADMIN,
        ),
      ).rejects.toThrow('job title');
      await expect(
        service.changeRole(
          ORG,
          EMP,
          {
            jobTitleCode: 'JT1',
            departmentCode: 'D1',
            effectiveDate: '2027-01-01',
          },
          ADMIN,
        ),
      ).rejects.toThrow('already has');
      await expect(
        service.changeRole(
          ORG,
          EMP,
          {
            jobTitleCode: 'JT2',
            departmentCode: 'D1',
            effectiveDate: '2027-02-31',
          },
          ADMIN,
        ),
      ).rejects.toThrow('real date');
      expect(changes.create).not.toHaveBeenCalled();
    });

    it('does not find an employee of another organization', async () => {
      employee.organizationId = 'other';
      await expect(
        service.changeRole(
          ORG,
          EMP,
          {
            jobTitleCode: 'JT2',
            departmentCode: 'D1',
            effectiveDate: '2027-01-01',
          },
          ADMIN,
        ),
      ).rejects.toThrow('Employee not found');
    });
  });

  describe('changeSalary', () => {
    it('logs an increase and a decrease with the currency', async () => {
      await service.changeSalary(
        ORG,
        EMP,
        { salary: 1800000, effectiveDate: '2027-01-01' },
        ADMIN,
      );
      expect(changes.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: 'salary_change',
          action: 'increased',
          from: { salary: 1510000 },
          to: { salary: 1800000 },
          salaryCurrency: 'NGN',
        }),
      );
      await service.changeSalary(
        ORG,
        EMP,
        { salary: 1000000, effectiveDate: '2027-01-01' },
        ADMIN,
      );
      expect(changes.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ action: 'decreased' }),
      );
    });

    it('rejects an unchanged salary', async () => {
      await expect(
        service.changeSalary(
          ORG,
          EMP,
          { salary: 1510000, effectiveDate: '2027-01-01' },
          ADMIN,
        ),
      ).rejects.toThrow('already earns');
    });
  });

  describe('recordFromUpdate', () => {
    it('logs a real change from PATCH /employees/update', async () => {
      await service.recordFromUpdate(
        employee,
        { jobTitleCode: 'JT2', salary: 2000000 },
        ADMIN,
      );
      expect(changes.create).toHaveBeenCalledTimes(2);
    });

    it('does not log a first-time value or an unchanged one', async () => {
      await service.recordFromUpdate(
        { ...employee, jobTitleCode: null, departmentCode: null, salary: null },
        { jobTitleCode: 'JT2', departmentCode: 'D1', salary: 1 },
        ADMIN,
      );
      await service.recordFromUpdate(
        employee,
        { jobTitleCode: 'JT1', salary: 1510000 },
        ADMIN,
      );
      expect(changes.create).not.toHaveBeenCalled();
    });

    it('never fails the edit when logging fails', async () => {
      changes.create.mockRejectedValue(new Error('db down'));
      await expect(
        service.recordFromUpdate(employee, { salary: 5 }, ADMIN),
      ).resolves.toBeUndefined();
    });
  });

  describe('listActivities', () => {
    it('returns the logged changes in the activity shape, filtered by type', async () => {
      changes.findByEmployee.mockResolvedValue([
        {
          _id: 'c1',
          type: 'promotion',
          action: 'promoted',
          from: { jobTitle: 'Senior Lawyer', department: 'Legal' },
          to: { jobTitle: 'Head of Legal', department: 'Legal' },
          effectiveDate: '2027-01-01',
          reason: null,
          createdAt: new Date('2026-12-14T10:00:00.000Z'),
          actor: { userId: 'u1', name: 'Temilade Odeniyi' },
        },
      ]);

      const result = await service.listActivities(ORG, EMP, {
        type: 'promotion',
      });

      expect(changes.findByEmployee).toHaveBeenCalledWith(
        ORG,
        EMP,
        'promotion',
      );
      expect(result.data[0]).toMatchObject({
        id: 'promotion:c1:promoted',
        title: 'Promotion',
        description: 'Uchenna Babangida was promoted to Head of Legal in Legal',
        occurredAt: '2026-12-14T10:00:00.000Z',
        change: {
          effectiveDate: '2027-01-01',
          to: { jobTitle: 'Head of Legal' },
        },
      });
    });

    it('returns nothing for an activity type this feed does not hold', async () => {
      const result = await service.listActivities(ORG, EMP, {
        type: 'leave_requested',
      });
      expect(result.data).toEqual([]);
      expect(changes.findByEmployee).not.toHaveBeenCalled();
    });
  });
});

describe('toChangeActivity', () => {
  it('words salary changes without exposing amounts in the description', () => {
    const activity = toChangeActivity(
      {
        _id: 's1',
        type: EmployeeChangeType.SALARY_CHANGE,
        action: EmployeeChangeAction.INCREASED,
        from: { salary: 1 },
        to: { salary: 2 },
        salaryCurrency: 'NGN',
        effectiveDate: '2027-01-01',
        reason: 'Annual review',
        createdAt: new Date('2026-12-14T10:00:00.000Z'),
        actor: null,
      } as any,
      { employeeName: 'Uchenna Babangida' } as any,
    );
    expect(activity.id).toBe('salary:s1:increased');
    expect(activity.description).toBe(
      "Uchenna Babangida's salary was increased",
    );
    expect(activity.change).toEqual({
      from: { salary: 1 },
      to: { salary: 2 },
      salaryCurrency: 'NGN',
      effectiveDate: '2027-01-01',
      reason: 'Annual review',
    });
  });
});
