import { describe, it, expect, jest } from '@jest/globals';
import { MssContext } from './mss-context';
import { MssScopeMiddleware } from './mss-scope.middleware';

type Lean<T> = {
  populate: () => Lean<T>;
  select: () => Lean<T>;
  lean: () => Lean<T>;
  exec: () => Promise<T>;
};
const chain = <T>(value: T): Lean<T> => {
  const c: Lean<T> = {
    populate: () => c,
    select: () => c,
    lean: () => c,
    exec: async () => value,
  };
  return c;
};

const build = (opts: {
  owner?: boolean;
  roles: { infoAccess: string; status?: string }[];
  reports?: string[];
}) => {
  const models: Record<string, any> = {
    Organization: { exists: async () => (opts.owner ? { _id: 'o' } : null) },
    UserRole: {
      find: () =>
        chain(
          opts.roles.map((r) => ({
            status: r.status,
            roleId: { infoAccess: r.infoAccess },
          })),
        ),
    },
    Employee: {
      find: () => chain((opts.reports ?? []).map((id) => ({ _id: id }))),
    },
  };
  return new MssScopeMiddleware({
    model: (name: string) => models[name],
  } as any);
};

const user = {
  adminUserId: 'admin1',
  organizationId: 'org1',
  employeeId: 'emp-self',
};

const inContext = <T>(
  mw: MssScopeMiddleware,
  fn: () => Promise<T>,
): Promise<T> =>
  new Promise((resolve, reject) =>
    mw.use({ user }, null, () => fn().then(resolve, reject)),
  );

describe('MSS scope', () => {
  it('is unrestricted outside a request', async () => {
    expect(await MssContext.scope()).toBeNull();
    await expect(MssContext.assertEmployee('anyone')).resolves.toBeUndefined();
  });

  it('limits an admin whose roles are all direct_reports_only to their reports', async () => {
    const mw = build({
      roles: [{ infoAccess: 'direct_reports_only' }],
      reports: ['e1', 'e2'],
    });
    await inContext(mw, async () => {
      expect(await MssContext.employeeIds()).toEqual(['e1', 'e2']);
      await expect(MssContext.assertEmployee('e1')).resolves.toBeUndefined();
      await expect(
        MssContext.assertEmployee('emp-self'),
      ).resolves.toBeUndefined();
      await expect(MssContext.assertEmployee('stranger')).rejects.toBeDefined();
      await expect(MssContext.assertEmployee(undefined)).rejects.toBeDefined();
      await expect(
        MssContext.assertOwnSupervisor('admin1'),
      ).resolves.toBeUndefined();
      await expect(
        MssContext.assertOwnSupervisor('other'),
      ).rejects.toBeDefined();
    });
  });

  it('does not limit a normal admin, the owner or an admin with a suspended MSS role', async () => {
    for (const mw of [
      build({ roles: [{ infoAccess: 'everyone' }] }),
      build({ owner: true, roles: [{ infoAccess: 'direct_reports_only' }] }),
      build({
        roles: [
          { infoAccess: 'everyone' },
          { infoAccess: 'direct_reports_only' },
        ],
      }),
    ]) {
      await inContext(mw, async () => {
        expect(await MssContext.scope()).toBeNull();
        await expect(
          MssContext.assertEmployee('stranger'),
        ).resolves.toBeUndefined();
      });
    }
  });

  it('ignores suspended assignments when deciding', async () => {
    const mw = build({
      roles: [
        { infoAccess: 'everyone', status: 'suspended' },
        { infoAccess: 'direct_reports_only', status: 'active' },
      ],
      reports: ['e1'],
    });
    await inContext(mw, async () => {
      expect(await MssContext.employeeIds()).toEqual(['e1']);
    });
  });
});
