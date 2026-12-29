import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { forbidden } from '../util/fail';
import { canReadAll, PERFORMANCE_ADMIN_KEY } from './actor';
import { AccessService } from './access.service';

@Injectable()
export class PerformanceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const actor = await this.access.resolve(request.user);
    if (!actor)
      return forbidden('You do not have access to performance management');

    const adminOnly = this.reflector.getAllAndOverride<boolean>(
      PERFORMANCE_ADMIN_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (adminOnly) {
      const allowed =
        request.method === 'GET' ? canReadAll(actor) : actor.isAdmin;
      if (!allowed) return forbidden('Only a performance admin can do this');
    }

    request.performanceActor = actor;
    return true;
  }
}

/** Authenticates, and puts the caller on the request for `@CurrentActor()`. */
export const PerformanceRoute = () =>
  applyDecorators(UseGuards(JwtAuthGuard, PerformanceGuard));
