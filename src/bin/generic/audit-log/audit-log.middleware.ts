import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { matchAuditRoute } from './audit-log.actions';
import { AuditedRequest, AuditLogService } from './audit-log.service';

/**
 * The client address. Each trusted proxy appends the address it saw to
 * X-Forwarded-For, so the client is `hops` entries from the right; anything
 * further left was supplied by the caller and can be forged.
 */
export function clientIp(
  forwardedFor: string | string[] | undefined,
  remoteAddress: string | undefined,
  hops = Number(process.env.TRUST_PROXY_HOPS ?? 1),
): string | null {
  const chain = String(forwardedFor ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const address =
    (hops > 0 ? chain[Math.max(0, chain.length - hops)] : undefined) ??
    remoteAddress;
  return address ? address.replace(/^::ffff:/, '') : null;
}

/**
 * Records admin actions in the audit log. This is middleware rather than an
 * interceptor so that requests refused by a guard are still recorded as
 * failed; the outcome is read once the response has finished.
 */
@Injectable()
export class AuditLogMiddleware implements NestMiddleware {
  constructor(private readonly auditLogService: AuditLogService) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    const match = matchAuditRoute(
      req.method,
      (req.originalUrl ?? req.url).split('?')[0]!,
    );
    if (!match) return next();

    const audited = (): AuditedRequest => ({
      ...match,
      query: (req.query ?? {}) as Record<string, any>,
      body: (req.body ?? {}) as Record<string, any>,
      user: (req as Request & { user?: AuditedRequest['user'] }).user,
    });

    // A deleted record can no longer be named once the handler has run.
    const keyword =
      req.method === 'DELETE'
        ? await this.auditLogService.resolveKeyword(audited())
        : null;

    let responseBody: unknown;
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      responseBody = body;
      return json(body);
    };

    const ipAddress = clientIp(
      req.headers['x-forwarded-for'],
      req.socket?.remoteAddress,
    );
    res.once('finish', () => {
      void this.auditLogService.record(audited(), {
        statusCode: res.statusCode,
        ipAddress,
        responseBody,
        keyword,
      });
    });

    next();
  }
}
