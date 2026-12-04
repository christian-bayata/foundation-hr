import {
  CanActivate,
  ExecutionContext,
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
import { PrincipalType } from '../../bin/generic/auth/enum/principal-type.enum';

export interface JwtPayload {
  sub: string;
  email: string;
  userType?: string;
  principalType?: PrincipalType;
  employeeId?: string;
  adminUserId?: string;
  organizationId?: string;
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
    };

    // Access tokens outlive a termination, so check the employee each time.
    if (
      payload.employeeId &&
      (await this.isTerminatedEmployee(payload.employeeId))
    ) {
      if (!payload.adminUserId) {
        throw new UnauthorizedException(
          'This account has been deactivated. Contact your HR administrator.',
        );
      }
      // Someone who also has an admin account keeps admin access only.
      request.user.employeeId = undefined;
      request.user.principalType = PrincipalType.ADMIN;
    }

    return true;
  }

  private async isTerminatedEmployee(employeeId: string): Promise<boolean> {
    if (!isValidObjectId(employeeId)) {
      return false;
    }

    const employee = await this.connection
      .model(Employee.name)
      .findById(employeeId)
      .select('status')
      .lean<{ status?: EmployeeStatus }>()
      .exec();

    return employee?.status === EmployeeStatus.TERMINATED;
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
