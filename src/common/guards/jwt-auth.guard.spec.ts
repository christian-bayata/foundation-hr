import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PrincipalType } from '../../bin/generic/auth/enum/principal-type.enum';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const EMPLOYEE_ID = '64f1b2c3d4e5f678901234bb';
const ADMIN_ID = '64f1b2c3d4e5f678901234cc';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: jest.Mock<AnyPromiseFn> };
  let employeeStatus: string | null;
  let request: Record<string, any>;

  const context = () =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as any;

  beforeEach(() => {
    employeeStatus = 'active';
    request = { headers: { authorization: 'Bearer token' } };
    jwtService = { verifyAsync: jest.fn<AnyPromiseFn>() };

    const query: any = {
      select: () => query,
      lean: () => query,
      exec: async () => (employeeStatus ? { status: employeeStatus } : null),
    };
    const connection = { model: () => ({ findById: () => query }) };

    guard = new JwtAuthGuard(
      jwtService as any,
      { get: () => 'secret' } as any,
      { getAllAndOverride: () => false } as any,
      connection as any,
    );
  });

  it('lets an active employee through', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: EMPLOYEE_ID,
      email: 'john@example.com',
      employeeId: EMPLOYEE_ID,
      principalType: PrincipalType.EMPLOYEE,
    });

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(request.user.employeeId).toBe(EMPLOYEE_ID);
  });

  it('rejects a terminated employee even with a valid token', async () => {
    employeeStatus = 'terminated';
    jwtService.verifyAsync.mockResolvedValue({
      sub: EMPLOYEE_ID,
      email: 'john@example.com',
      employeeId: EMPLOYEE_ID,
      principalType: PrincipalType.EMPLOYEE,
    });

    await expect(guard.canActivate(context())).rejects.toThrow(
      'This account has been deactivated. Contact your HR administrator.',
    );
  });

  it('keeps admin access only for a terminated employee who is also an admin', async () => {
    employeeStatus = 'terminated';
    jwtService.verifyAsync.mockResolvedValue({
      sub: ADMIN_ID,
      email: 'john@example.com',
      employeeId: EMPLOYEE_ID,
      adminUserId: ADMIN_ID,
      principalType: PrincipalType.BOTH,
    });

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(request.user.employeeId).toBeUndefined();
    expect(request.user.principalType).toBe(PrincipalType.ADMIN);
  });

  it('does not look up employees for an admin-only token', async () => {
    employeeStatus = 'terminated';
    jwtService.verifyAsync.mockResolvedValue({
      sub: ADMIN_ID,
      email: 'admin@example.com',
      adminUserId: ADMIN_ID,
      principalType: PrincipalType.ADMIN,
    });

    await expect(guard.canActivate(context())).resolves.toBe(true);
  });

  it('rejects an invalid token', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('bad'));

    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
