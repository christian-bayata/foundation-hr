import { HttpStatus } from '@nestjs/common';
import { AppResponse } from '../../../common/response/app-response';

/**
 * Reject any field a request carries that the endpoint does not edit. The
 * global ValidationPipe lets unknown fields through, and some of them (email,
 * birthday, middle name on the admin side) must be refused rather than
 * silently ignored.
 */
export function assertOnlyKeys(
  body: unknown,
  allowed: string[],
  path = '',
): void {
  if (!body || typeof body !== 'object') return;

  for (const key of Object.keys(body)) {
    if (
      !allowed.includes(key) &&
      (body as Record<string, unknown>)[key] !== undefined
    ) {
      AppResponse.error({
        message: `${path}${key} cannot be changed here.`,
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }
}
