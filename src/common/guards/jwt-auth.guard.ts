import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, isValidObjectId } from 'mongoose';
import { Employee } from '../../bin/core_hr/employee/entity/employee.schema';
import { EmployeeStatus } from '../../bin/core_hr/employee/enum/employee.enum';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { CurrentUser } from '../interfaces/request.interface';
import { PrincipalType } from '../../bin/generic/auth/enum/principal-type.enum';

export interface JwtPayload {
  sub: string;
  email: string;
  userType?: string;
  principalType?: PrincipalType;
  employeeId?: string;
  adminUserId?: string;
  organizationId?: string;
  sessionId?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Missing or invalid access token.');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    request.user = {
      userId: payload.sub,
      email: payload.email,
      userType: payload.userType,
      principalType: payload.principalType,
      employeeId: payload.employeeId,
      adminUserId: payload.adminUserId,
      organizationId: payload.organizationId,
      sessionId: payload.sessionId,
    };

    // Access tokens outlive a termination or suspension, so check the
    // employee each time.
    const blockedStatus = payload.employeeId
      ? await this.blockedEmployeeStatus(payload.employeeId)
      : null;
    if (blockedStatus) {
      if (!payload.adminUserId) {
        throw new UnauthorizedException(
          blockedStatus === EmployeeStatus.SUSPENDED
            ? 'This account has been suspended. Contact your HR administrator.'
            : 'This account has been deactivated. Contact your HR administrator.',
        );
      }
      // Someone who also has an admin account keeps admin access only.
      request.user.employeeId = undefined;
      request.user.principalType = PrincipalType.ADMIN;
    }

    this.applyUserType(request, payload);

    return true;
  }

  /**
   * Someone with both an admin and an employee account holds one token for
   * both, so the `user-type` header says which experience a request is for:
   * "admin" acts as the admin, anything else (or no header) acts as the
   * employee. Admin-only people (the owner) and employee-only people have a
   * single identity and are unaffected, except that asking for "admin" without
   * an admin account is refused.
   */
  private applyUserType(
    request: {
      headers?: Record<string, string | string[] | undefined>;
      user: CurrentUser;
    },
    payload: JwtPayload,
  ): void {
    const header = request.headers?.['user-type'];
    const wantsAdmin =
      String(Array.isArray(header) ? header[0] : (header ?? ''))
        .trim()
        .toLowerCase() === 'admin';
    const user = request.user;

    if (wantsAdmin && !payload.adminUserId) {
      throw new ForbiddenException('This account has no admin access.');
    }

    // Only someone who is both (and whose employee record still works) has a
    // choice to make.
    if (!payload.adminUserId || !user.employeeId) {
      return;
    }

    if (wantsAdmin) {
      user.principalType = PrincipalType.ADMIN;
      return;
    }

    user.userId = user.employeeId;
    user.adminUserId = undefined;
    user.principalType = PrincipalType.EMPLOYEE;
  }

  private async blockedEmployeeStatus(
    employeeId: string,
  ): Promise<EmployeeStatus | null> {
    if (!isValidObjectId(employeeId)) {
      return null;
    }

    const employee = await this.connection
      .model(Employee.name)
      .findById(employeeId)
      .select('status')
      .lean<{ status?: EmployeeStatus }>()
      .exec();

    return employee?.status === EmployeeStatus.TERMINATED ||
      employee?.status === EmployeeStatus.SUSPENDED
      ? employee.status
      : null;
  }

  private extractTokenFromHeader(request: {
    headers?: Record<string, string>;
  }): string | undefined {
    const authorization = request.headers?.['authorization'];
    if (!authorization) return undefined;
    const [type, token] = authorization.split(' ') as [
      string,
      string,
      ...string[],
    ];
    return type === 'Bearer' ? token : undefined;
  }
}
