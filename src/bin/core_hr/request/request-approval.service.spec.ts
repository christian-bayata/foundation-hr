import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RequestApprovalService } from './request-approval.service';

const role = (
  id: string,
  parentSystemRole: string,
  infoAccess = 'everyone',
) => ({
  _id: id,
  name: id,
  isSystemRole: true,
  parentSystemRole,
  infoAccess,
});

const ROLES = [
  role('manager', 'dept_manager', 'direct_reports_only'),
  role('hr', 'hr_admin'),
  role('finance', 'finance'),
  role('staff', 'employee', 'direct_reports_only'),
];

describe('RequestApprovalService', () => {
  let assignments: { userId: string; roleId: string }[];
  let visibleTo: string[];
  let service: RequestApprovalService;

  const employees: Record<string, any> = {
    subject: { _id: 'subject', email: 'sub@x.com', supervisorId: 'boss' },
  };

  beforeEach(() => {
    assignments = [
      { userId: 'boss', roleId: 'manager' },
      { userId: 'hradmin', roleId: 'hr' },
      { userId: 'money', roleId: 'finance' },
    ];
    visibleTo = ['approvers'];
    service = new RequestApprovalService(
      { findByOrganization: async () => ROLES } as any,
      {
        findByOrganization: async () => assignments,
        findByUserAndOrganization: async (userId: string) =>
          assignments
            .filter((item) => item.userId === userId)
            .map((item) => ({ roleId: { _id: item.roleId } })),
      } as any,
      { findUser: async () => null } as any,
      { isOwner: async () => false, findOrg: async () => null } as any,
      {
        findById: async (id: string) => employees[id] ?? null,
        findOne: async () => null,
        findIds: async (where: any) =>
          where.$or[0].supervisorId === 'boss' ? ['subject'] : [],
      } as any,
      {} as any,
      {
        ensure: async () => ({
          visibilityPolicy: { restrictedVisibleTo: visibleTo },
        }),
      } as any,
    );
  });

  const steps = (...roleIds: string[]) => [
    ...roleIds.map((id, index) => ({
      stepId: id,
      order: index + 1,
      approverRoleId: id,
      responsibleParty: id,
      status: 'pending',
    })),
    {
      stepId: 'employee_acknowledgement',
      order: roleIds.length + 1,
      responsibleParty: 'Employee acknowledgement',
      status: 'pending',
    },
  ];

  const request = (raiser: string, restricted = false) => ({
    organizationId: 'org',
    employeeId: 'subject',
    createdBy: { userId: raiser } as any,
    visibility: { restricted } as any,
    typeDirection: 'to_employee',
  });

  const run = async (raiser: string, list: any[], restricted = false) => {
    const result = await service.advance(
      request(raiser, restricted),
      list,
      new Date(),
    );
    return {
      active: result.active?.stepId ?? null,
      reasons: result.automatic.map((mark) => [mark.stepId, mark.reason]),
    };
  };

  it('stops at the first step someone has to act on', async () => {
    await expect(run('other', steps('manager', 'hr') as any)).resolves.toEqual({
      active: 'manager',
      reasons: [],
    });
  });

  it("approves the raiser's own step", async () => {
    await expect(run('boss', steps('manager', 'hr') as any)).resolves.toEqual({
      active: 'hr',
      reasons: [['manager', 'approved_by_raiser']],
    });
  });

  it('skips a step nobody can act on', async () => {
    // The only manager does not manage this employee.
    assignments[0].userId = 'someone-else';

    await expect(run('other', steps('manager', 'hr') as any)).resolves.toEqual({
      active: 'hr',
      reasons: [['manager', 'no_eligible_approver']],
    });
  });

  it('hides a restricted request from approvers, except HR admins', async () => {
    visibleTo = ['employee'];

    await expect(
      run('other', steps('manager', 'hr', 'finance') as any, true),
    ).resolves.toEqual({
      active: 'hr',
      reasons: [['manager', 'restricted']],
    });
  });

  it('acknowledges for an employee who may not see the request', async () => {
    const list = steps() as any[];

    await expect(run('other', list, true)).resolves.toEqual({
      active: null,
      reasons: [['employee_acknowledgement', 'restricted']],
    });
    expect(list[0].status).toBe('accepted');
  });

  it('limits a direct-report role to its own reports', async () => {
    const actor = await service.actor('org', {
      userId: 'boss',
      email: 'boss@x.com',
    });

    expect(service.canActAs(actor, 'manager', 'subject')).toBe(true);
    expect(service.canActAs(actor, 'manager', 'stranger')).toBe(false);
    expect(service.canActAs(actor, 'hr', 'subject')).toBe(false);
  });

  it.each([
    [['approvers'], false, true],
    [['employee'], true, false],
  ])(
    'restricted to %p: employee sees %s, approver sees %s',
    async (list, employeeSees, approverSees) => {
      visibleTo = list as string[];
      const stored: any = {
        ...request('other', true),
        steps: [{ approverRoleId: 'finance' }],
      };
      const approver = await service.actor('org', {
        userId: 'money',
        email: 'money@x.com',
      });
      const employee = await service.actor('org', {
        userId: 'subject',
        email: 'sub@x.com',
        employeeId: 'subject',
      });

      await expect(service.canView(stored, employee)).resolves.toBe(
        employeeSees,
      );
      await expect(service.canView(stored, approver)).resolves.toBe(
        approverSees,
      );
    },
  );

  it('refuses a raiser whose role is not listed', async () => {
    const actor = await service.actor('org', {
      userId: 'money',
      email: 'money@x.com',
    });
    const config: any = {
      enabled: true,
      direction: 'to_employee',
      raiserRoleIds: ['hr'],
    };

    expect(() => service.assertCanRaise(config, actor, 'subject')).toThrow(
      'Your role cannot raise this request type',
    );
  });
});
