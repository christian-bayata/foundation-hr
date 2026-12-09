import { SetMetadata } from '@nestjs/common';
import { PermissionModule } from '../../bin/generic/auth/enum/module.enum';

export const REQUIRES_MODULE_KEY = 'requiresModule';

/** "any" means any admin role will do; the data is scoped, not the endpoint. */
export type RequiredModule = PermissionModule | 'any';

/**
 * Lets an admin through a guarded route on the strength of their role's
 * `modulePermissions` for this module: `view` for reads, `edit` for writes.
 * It adds to the route's `@Roles` / settings rules rather than replacing them,
 * so owners and HR admins are unaffected, and a role that only grants the
 * Employee system role never qualifies. Enforced by {@link RoleGuard}.
 */
export const RequiresModule = (module: RequiredModule) =>
  SetMetadata(REQUIRES_MODULE_KEY, module);
