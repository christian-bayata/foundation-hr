import { beforeEach, describe, expect, it } from '@jest/globals';
import { SystemRole } from '../../auth/enum/role.enum';
import { HeadOfDepartmentService } from './head-of-department.service';
import { relabel } from './role-upgrade.service';

const ORG = 'org1';
const id = (n: number) => `64f1b2c3d4e5f67890100${String(n).padStart(3, '0')}`;
const ADA = id(1);
const BEN = id(2);
const CLEO = id(3);
const TEMI = id(4);
const HR = id(5);
const OWNER_ROLE = id(11);
const HR_ROLE = id(12);
const LINE_ROLE = id(13);
const HOD_ROLE = id(14);
const FINANCE_ROLE = id(15);

const role = (_id: string, name: string, parentSystemRole: SystemRole) => ({
  _id,
  name,
  parentSystemRole,
  isSystemRole: true,
  organizationId: ORG,
});
const ROLES: any[] = [
  role(OWNER_ROLE, 'Owner', SystemRole.COMPANY_OWNER),
  role(HR_ROLE, 'HR Admin', SystemRole.HR_ADMIN),
  role(LINE_ROLE, 'Line Manager', SystemRole.DEPT_MANAGER),
  role(HOD_ROLE, 'HOD', SystemRole.HEAD_OF_DEPARTMENT),
  role(FINANCE_ROLE, 'Finance', SystemRole.FINANCE),
];
const roleById = (roleId: unknown) =>
  ROLES.find((item) => item._id === String(roleId));

describe('HeadOfDepartmentService', () => {
  let service: HeadOfDepartmentService;
  let transaction: (work: () => Promise<void>) => Promise<void>;
  let held: Record<string, string>;
  let suspended: string[];
  let departments: any[];
  let users: any[];
  let supervisorCleared: string[];
  let reports: Record<string, number>;
  let handedOver: [string, string][];

  const head = (code: string) =>
    departments.find((item) => item.code === code).headOfDepartmentId;
  /** What moveAdminsToRole does with the HOD role. */
  const appoint = async (
    userIds: string[],
    replacedHeads: any[] = [],
    actorId = HR,
    newLineManagers: any[] = [],
  ) => {
    const plan = await service.planHeads(
      ORG,
      await service.candidates(ORG, userIds),
      replacedHeads,
      actorId,
      newLineManagers,
    );
    await service.applyHeads(ORG, plan);
    for (const userId of userIds) {
      await service.setRole(ORG, userId, roleById(HOD_ROLE));
    }
  };

  beforeEach(() => {
    suspended = [];
    transaction = (work) => work();
    held = {
      [ADA]: LINE_ROLE,
      [BEN]: LINE_ROLE,
      [CLEO]: LINE_ROLE,
      [HR]: HR_ROLE,
      [TEMI]: OWNER_ROLE,
    };
    supervisorCleared = [];
    reports = {};
    handedOver = [];
    departments = [
      { _id: 'd1', code: 'ENG', name: 'Engineering', headOfDepartmentId: null },
      { _id: 'd2', code: 'SAL', name: 'Sales', headOfDepartmentId: null },
    ];
    users = [
      { _id: ADA, firstName: 'Ada', lastName: 'Obi', email: 'ada@x.co' },
      { _id: BEN, firstName: 'Ben', lastName: 'Eze', email: 'ben@x.co' },
      { _id: CLEO, firstName: 'Cleo', lastName: 'Ojo', email: 'cleo@x.co' },
      { _id: TEMI, firstName: 'Temilade', lastName: '', email: 'temi@x.co' },
      { _id: HR, firstName: 'Hana', lastName: '', email: 'hr@x.co' },
    ];
    const employeeDepartments: Record<string, string> = {
      'ada@x.co': 'ENG',
      'ben@x.co': 'ENG',
      'cleo@x.co': 'SAL',
    };
    service = new HeadOfDepartmentService(
      {
        findByCode: async (_org: string, code: string) => {
          const found = departments.find((item) => item.code === code);
          return found ? { ...found } : null;
        },
        setHead: async (_o: string, dep: string, from: any, to: any) => {
          const found = departments.find((item) => item._id === dep);
          if (found.headOfDepartmentId !== from) return false;
          found.headOfDepartmentId = to;
          return true;
        },
        clearHead: async (_o: string, userId: string, except?: string) => {
          for (const item of departments) {
            if (item.headOfDepartmentId === userId && item._id !== except) {
              item.headOfDepartmentId = null;
            }
          }
        },
      } as any,
      {
        findSystemRoles: async () => ROLES,
        findById: async (roleId: string) => roleById(roleId) ?? null,
      } as any,
      {
        findByUserAndOrganization: async (userId: string) =>
          held[userId]
            ? [
                {
                  _id: userId,
                  userId,
                  status: suspended.includes(userId) ? 'suspended' : 'active',
                  roleId: roleById(held[userId]),
                },
              ]
            : [],
        updateById: async (userId: string, data: any) => {
          held[userId] = String(data.roleId);
          return { _id: userId, userId, ...data };
        },
        remove: async () => undefined,
      } as any,
      {
        findByIds: async (ids: string[]) =>
          users.filter((user) => ids.includes(user._id)),
        findByEmails: async (emails: string[]) =>
          users.filter((user) => emails.includes(user.email)),
      } as any,
      {
        findOne: async ({ email }: any) =>
          employeeDepartments[email]
            ? { _id: email, departmentCode: employeeDepartments[email] }
            : null,
        clearSupervisor: async (userId: string) => {
          supervisorCleared.push(userId);
        },
        countReports: async () => new Map(Object.entries(reports)),
        moveReports: async (from: string, to: { userId: string }) => {
          handedOver.push([from, to.userId]);
        },
      } as any,
      { isOwner: async (_o: string, userId: string) => userId === TEMI } as any,
      { transaction: (work: () => Promise<void>) => transaction(work) } as any,
    );
  });

  it('makes each person HOD of the department they are in', async () => {
    await appoint([ADA, CLEO]);

    expect([head('ENG'), head('SAL')]).toEqual([ADA, CLEO]);
    expect(held[ADA]).toBe(HOD_ROLE);
    // Line Manager to HOD keeps the people who report to them.
    expect(supervisorCleared).toEqual([]);
  });

  it('refuses people without a department, and two from the same one', async () => {
    await expect(appoint([CLEO, TEMI])).rejects.toMatchObject({
      status: 400,
      message: "Temilade has no department, so they can't be HOD",
    });
    await expect(appoint([ADA, BEN])).rejects.toMatchObject({ status: 400 });
    expect([head('ENG'), head('SAL')]).toEqual([null, null]);
    expect(held[CLEO]).toBe(LINE_ROLE);
  });

  it('names the current HOD when nobody said where they go', async () => {
    await appoint([ADA]);

    await expect(appoint([BEN, CLEO])).rejects.toMatchObject({
      status: 409,
      code: 'HOD_REPLACEMENT_REQUIRED',
      data: {
        currentHeads: [
          {
            userId: ADA,
            name: 'Ada Obi',
            department: { id: 'd1', code: 'ENG', name: 'Engineering' },
          },
        ],
      },
    });
    expect([head('ENG'), head('SAL')]).toEqual([ADA, null]);
  });

  it('moves the replaced HOD to their new role', async () => {
    await appoint([ADA]);
    await appoint([BEN], [{ userId: ADA, newRoleId: FINANCE_ROLE }]);

    expect(head('ENG')).toBe(BEN);
    expect([held[ADA], held[BEN]]).toEqual([FINANCE_ROLE, HOD_ROLE]);
    expect(supervisorCleared).toEqual([ADA]);
  });

  it.each([
    ['HOD', HOD_ROLE, 400],
    ['Owner', OWNER_ROLE, 403],
    ['an unknown role', id(99), 400],
  ])('refuses to move a replaced HOD to %s', async (_label, to, status) => {
    await appoint([ADA]);
    await expect(
      appoint([BEN], [{ userId: ADA, newRoleId: to }]),
    ).rejects.toMatchObject({ status });
    expect(head('ENG')).toBe(ADA);
  });

  it('empties the seat when an HOD gets another role', async () => {
    await appoint([ADA]);
    await service.setRole(ORG, ADA, roleById(LINE_ROLE));

    expect(head('ENG')).toBeNull();
  });

  it('refuses a change made while someone else changed the HOD', async () => {
    const plan = await service.planHeads(
      ORG,
      await service.candidates(ORG, [CLEO, ADA]),
    );
    departments[0].headOfDepartmentId = BEN;

    await expect(service.applyHeads(ORG, plan)).rejects.toMatchObject({
      status: 409,
    });
    // The department already taken in the same call is given back.
    expect([head('ENG'), head('SAL')]).toEqual([BEN, null]);
  });

  describe('direct reports of someone becoming HOD', () => {
    const to = (newLineManagerId: string) => [
      { userId: ADA, newLineManagerId },
    ];

    beforeEach(() => {
      reports = { [ADA]: 2 };
    });

    it('go to the new line manager', async () => {
      await appoint([ADA], [], HR, to(CLEO));

      expect(handedOver).toEqual([[ADA, CLEO]]);
      expect(supervisorCleared).toEqual([]);
      expect(head('ENG')).toBe(ADA);
    });

    it('stop the change when nobody was chosen', async () => {
      await expect(appoint([ADA])).rejects.toMatchObject({
        status: 400,
        code: 'NEW_LINE_MANAGER_REQUIRED',
        data: {
          people: [{ userId: ADA, name: 'Ada Obi', directReportsCount: 2 }],
        },
      });
      expect([head('ENG'), held[ADA]]).toEqual([null, LINE_ROLE]);
    });

    it.each([
      ['another role', HR],
      ['an unknown person', id(99)],
      ['the same person', ADA],
    ])('refuse %s as line manager', async (_label, userId) => {
      await expect(appoint([ADA], [], HR, to(userId))).rejects.toMatchObject({
        status: 400,
      });
      expect(head('ENG')).toBeNull();
    });

    it('refuse a suspended line manager, or one becoming HOD too', async () => {
      await expect(
        appoint([ADA, CLEO], [], HR, to(CLEO)),
      ).rejects.toMatchObject({ status: 400 });
      suspended = [CLEO];
      await expect(appoint([ADA], [], HR, to(CLEO))).rejects.toMatchObject({
        status: 400,
      });
      expect(handedOver).toEqual([]);
    });
  });

  it('runs the writes without a transaction only where there are none', async () => {
    for (const message of [
      'Transaction numbers are only allowed on a replica set member or mongos',
      'This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.',
    ]) {
      transaction = async () => {
        throw new Error(message);
      };
      await expect(service.atomically(async () => 'done')).resolves.toBe(
        'done',
      );
    }

    transaction = async () => {
      throw new Error('write failed');
    };
    await expect(service.atomically(async () => 'done')).rejects.toThrow(
      'write failed',
    );
  });

  describe('changeHead', () => {
    const change = async (
      to: string | null,
      newRole?: string,
      actor = HR,
      newLineManagerId?: string,
    ) =>
      (
        await service.changeHead(
          ORG,
          { ...departments[0] },
          to,
          newRole,
          actor,
          newLineManagerId,
        )
      )();

    it('hands over the direct reports of the new HOD', async () => {
      reports = { [ADA]: 1 };
      await expect(change(ADA)).rejects.toMatchObject({
        code: 'NEW_LINE_MANAGER_REQUIRED',
      });
      await change(ADA, undefined, HR, CLEO);
      expect([head('ENG'), handedOver]).toEqual([ADA, [[ADA, CLEO]]]);
    });

    it('sets, replaces and removes the HOD', async () => {
      await change(ADA);
      expect([head('ENG'), held[ADA]]).toEqual([ADA, HOD_ROLE]);

      await change(BEN, LINE_ROLE);
      expect([head('ENG'), held[ADA], held[BEN]]).toEqual([
        BEN,
        LINE_ROLE,
        HOD_ROLE,
      ]);

      await change(null, FINANCE_ROLE);
      expect([head('ENG'), held[BEN]]).toEqual([null, FINANCE_ROLE]);
    });

    it.each([[BEN], [null]])(
      'needs a role for the old HOD (new HOD: %s)',
      async (to) => {
        await change(ADA);
        await expect(change(to)).rejects.toMatchObject({
          status: 400,
          code: 'PREVIOUS_HOD_ROLE_REQUIRED',
        });
        expect([head('ENG'), held[ADA]]).toEqual([ADA, HOD_ROLE]);
      },
    );

    it('refuses someone from another department, and your own role', async () => {
      await expect(change(CLEO)).rejects.toMatchObject({ status: 400 });
      await expect(change(ADA, undefined, ADA)).rejects.toMatchObject({
        status: 403,
      });
      expect(head('ENG')).toBeNull();
    });

    it('does nothing when the HOD is the same', async () => {
      await change(ADA);
      await change(ADA);
      expect(head('ENG')).toBe(ADA);
    });
  });

  describe('an HOD changing department', () => {
    const ada = {
      email: 'ada@x.co',
      firstName: 'Ada',
      lastName: 'Obi',
      departmentCode: 'ENG',
    };
    const move = async (extra: any = {}, actor = HR) => {
      const plan = await service.planDepartmentMove(
        ORG,
        ada,
        { ...departments[1] },
        extra,
        actor,
      );
      await service.applyDepartmentMove(ORG, plan);
    };

    it('changes nothing for anyone else', async () => {
      await move();
      expect(held[ADA]).toBe(LINE_ROLE);
    });

    it('needs a new role', async () => {
      await appoint([ADA]);
      await expect(move()).rejects.toMatchObject({
        status: 400,
        code: 'HOD_NEW_ROLE_REQUIRED',
      });
      await move({ newRoleId: LINE_ROLE });
      expect([head('ENG'), head('SAL'), held[ADA]]).toEqual([
        null,
        null,
        LINE_ROLE,
      ]);
    });

    it('follows the replacement rules when they stay HOD', async () => {
      await appoint([ADA, CLEO]);
      await expect(move({ newRoleId: HOD_ROLE })).rejects.toMatchObject({
        status: 409,
      });
      await move({
        newRoleId: HOD_ROLE,
        replacedHeads: [{ userId: CLEO, newRoleId: LINE_ROLE }],
      });
      expect([head('ENG'), head('SAL'), held[CLEO]]).toEqual([
        null,
        ADA,
        LINE_ROLE,
      ]);
    });

    it('is only for people who may change roles', async () => {
      await appoint([ADA]);
      await expect(move({ newRoleId: LINE_ROLE }, BEN)).rejects.toMatchObject({
        status: 403,
      });
      expect(head('ENG')).toBe(ADA);
    });
  });
});

it.each([
  ['Dept Manager', 'Line Manager'],
  ['Department manager', 'Line Manager'],
  ['Supervisor → HR', 'Line Manager → HR'],
  ['Manager → HR', 'Manager → HR'],
  ['Supervisory board', 'Supervisory board'],
])('relabels "%s" as "%s"', (from, to) => {
  expect(relabel(from)).toBe(to);
});
