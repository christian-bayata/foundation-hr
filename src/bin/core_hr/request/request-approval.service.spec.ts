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
      { findByOrganization: async () => [] } as any,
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

describe('Line Manager and HOD steps', () => {
  const PEOPLE: Record<string, any> = {
    staff1: {
      _id: 'staff1',
      email: 'staff1@x',
      departmentCode: 'ENG',
      supervisorId: 'cleo',
    },
    lead: {
      _id: 'lead',
      email: 'ada@x',
      departmentCode: 'ENG',
      supervisorId: null,
    },
    outsider: {
      _id: 'outsider',
      email: 'out@x',
      departmentCode: 'SAL',
      supervisorId: null,
    },
  };
  const USERS: Record<string, string> = {
    ada: 'ada@x',
    cleo: 'cleo@x',
    hana: 'hana@x',
  };
  const roles = [...ROLES, role('hod', 'head_of_department', 'department')];
  const line = { id: 'manager' };
  const hod = { id: 'hod' };
  let assignments: { userId: string; roleId: string; status?: string }[];
  let service: RequestApprovalService;

  const holders = async (step: { id: string }, employeeId: string) => {
    const found = (await service.roles('org')).find((r) => r.id === step.id)!;
    return service.eligibleHolders(
      'org',
      found,
      await service.subject(employeeId),
    );
  };
  const actor = (userId: string) =>
    service.actor('org', { userId, email: USERS[userId] } as any);

  beforeEach(() => {
    assignments = [
      { userId: 'ada', roleId: 'hod' },
      { userId: 'cleo', roleId: 'finance' },
      { userId: 'hana', roleId: 'hr' },
    ];
    const all = Object.values(PEOPLE);
    service = new RequestApprovalService(
      { findByOrganization: async () => roles } as any,
      {
        findByOrganization: async () => assignments,
        findByUserAndOrganization: async (userId: string) =>
          assignments
            .filter((item) => item.userId === userId)
            .map((item) => ({ ...item, roleId: { _id: item.roleId } })),
      } as any,
      {
        findUser: async ({ _id }: any) =>
          USERS[_id] ? { _id, email: USERS[_id] } : null,
      } as any,
      {
        isOwner: async (_o: string, userId: string) => userId === 'owner',
        findOrg: async () => ({ ownerId: 'owner' }),
      } as any,
      {
        findById: async (id: string) => PEOPLE[id] ?? null,
        findOne: async ({ email }: any) =>
          all.find((item) => item.email === email) ?? null,
        findIds: async (where: any) =>
          all
            .filter((item) =>
              where.departmentCode
                ? (where.departmentCode.$in ?? [where.departmentCode]).includes(
                    item.departmentCode,
                  )
                : where.$or.some((clause: any) =>
                    Object.entries(clause).every(
                      ([key, value]) => (item[key] ?? null) === value,
                    ),
                  ),
            )
            .map((item) => item._id),
      } as any,
      {} as any,
      { ensure: async () => ({}) } as any,
      {
        findByOrganization: async () => [
          { _id: 'd1', code: 'ENG', headOfDepartmentId: 'ada' },
          { _id: 'd2', code: 'SAL', headOfDepartmentId: null },
        ],
      } as any,
    );
  });

  it('sends a Line Manager step to the supervisor, whatever their role', async () => {
    await expect(holders(line, 'staff1')).resolves.toEqual(['cleo']);
    const cleo = await actor('cleo');
    expect(service.grantFor(cleo, 'manager', 'staff1')).toMatchObject({
      roleName: 'manager',
    });
    expect(service.canActAs(cleo, 'manager', 'outsider')).toBe(false);
    expect(service.stepRoleIds(cleo)).toEqual(['finance', 'manager']);
  });

  it('skips a Line Manager step when the supervisor is no longer an admin', async () => {
    assignments[1].status = 'suspended';
    await expect(holders(line, 'staff1')).resolves.toEqual([]);
    expect(service.canActAs(await actor('cleo'), 'manager', 'staff1')).toBe(
      false,
    );
  });

  it("sends an HOD step to the HOD of the requester's department only", async () => {
    await expect(holders(hod, 'staff1')).resolves.toEqual(['ada']);
    await expect(holders(hod, 'outsider')).resolves.toEqual([]);
    const ada = await actor('ada');
    expect(service.canActAs(ada, 'hod', 'staff1')).toBe(true);
    expect(service.canActAs(ada, 'hod', 'outsider')).toBe(false);
  });

  it("sends the HOD's own request to HR, or the owner without one", async () => {
    await expect(holders(hod, 'lead')).resolves.toEqual(['hana']);
    expect(service.canActAs(await actor('ada'), 'hod', 'lead')).toBe(false);
    const hana = await actor('hana');
    expect(service.grantFor(hana, 'hod', 'lead')?.standIn).toBe(true);
    expect(service.canActAs(hana, 'hod', 'staff1')).toBe(false);

    assignments.pop();
    await expect(holders(hod, 'lead')).resolves.toEqual(['owner']);
  });
});
