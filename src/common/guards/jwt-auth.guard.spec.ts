import { describe, it, expect } from '@jest/globals';
import { JwtAuthGuard } from './jwt-auth.guard';

const build = (payload: Record<string, any>, employeeStatus = 'active') => {
  const guard = new JwtAuthGuard(
    { verifyAsync: async () => payload } as any,
    { get: () => 'secret' } as any,
    { getAllAndOverride: () => false } as any,
    {
      model: () => ({
        findById: () => ({
          select: () => ({
            lean: () => ({ exec: async () => ({ status: employeeStatus }) }),
          }),
        }),
      }),
    } as any,
  );
  const run = async (headers: Record<string, string> = {}) => {
    const request: any = {
      headers: { authorization: 'Bearer t', ...headers },
    };
    await guard.canActivate({
      getHandler: () => null,
      getClass: () => null,
      switchToHttp: () => ({ getRequest: () => request }),
    } as any);
    return request.user;
  };
  return run;
};

const EMP = '507f1f77bcf86cd799439011';
const dual = {
  sub: 'admin1',
  email: 'a@b.com',
  employeeId: EMP,
  adminUserId: 'admin1',
  organizationId: 'org1',
};

describe('JwtAuthGuard user-type header', () => {
  it('acts as the admin when user-type is admin', async () => {
    const user = await build(dual)({ 'user-type': 'admin' });
    expect(user).toMatchObject({
      userId: 'admin1',
      adminUserId: 'admin1',
      employeeId: EMP,
      principalType: 'admin',
    });
  });

  it('acts as the employee when the header is absent', async () => {
    const user = await build(dual)();
    expect(user.userId).toBe(EMP);
    expect(user.adminUserId).toBeUndefined();
    expect(user.principalType).toBe('employee');
  });

  it('leaves an owner (admin only) as admin without the header', async () => {
    const user = await build({ ...dual, employeeId: undefined })();
    expect(user.userId).toBe('admin1');
    expect(user.adminUserId).toBe('admin1');
  });

  it('refuses user-type admin for an employee-only account', async () => {
    await expect(
      build({ sub: EMP, email: 'e@b.com', employeeId: EMP })({
        'user-type': 'admin',
      }),
    ).rejects.toBeDefined();
  });

  it('keeps a dual account with a suspended employee record as admin', async () => {
    const user = await build(dual, 'suspended')();
    expect(user.adminUserId).toBe('admin1');
    expect(user.employeeId).toBeUndefined();
  });
});
