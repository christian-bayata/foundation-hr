import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  AUDIT_ROUTES,
  matchAuditRoute,
  UNAUDITED_ROUTES,
} from './audit-log.actions';
import { clientIp } from './audit-log.middleware';

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? controllerFiles(join(dir, entry.name))
      : entry.name.endsWith('.controller.ts')
        ? [join(dir, entry.name)]
        : [],
  );
}

function mutationRoutes(): string[] {
  const routes: string[] = [];
  for (const file of controllerFiles(join(__dirname, '../../..'))) {
    let prefix = '';
    const source = readFileSync(file, 'utf8');
    const pattern =
      /@Controller\(\s*'([^']*)'\s*\)|@(Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g;
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) prefix = match[1];
      else {
        const path = [prefix, match[3] ?? '']
          .map((part) => part.replace(/^\/+|\/+$/g, ''))
          .filter(Boolean)
          .join('/');
        routes.push(`${match[2]!.toUpperCase()} ${path}`);
      }
    }
  }
  return routes;
}

describe('audit log routes', () => {
  const routes = mutationRoutes();
  const mapped = new Set(AUDIT_ROUTES.map((r) => `${r.method} ${r.path}`));

  // Fails when someone adds an endpoint without deciding how it is audited.
  it('covers every mutation endpoint', () => {
    expect(routes.length).toBeGreaterThan(150);
    expect(
      routes.filter((r) => !mapped.has(r) && !UNAUDITED_ROUTES.has(r)),
    ).toEqual([]);
  });

  it('has no entries for endpoints that do not exist', () => {
    expect([...mapped].filter((r) => !routes.includes(r))).toEqual([]);
  });

  it('uses a unique action value per endpoint', () => {
    const actions = AUDIT_ROUTES.map((r) => r.action);
    expect(actions.filter((a, i) => actions.indexOf(a) !== i)).toEqual([]);
  });

  it('matches paths with params and ignores reads', () => {
    expect(
      matchAuditRoute('DELETE', '/api/v1/setting/access-control/role/delete/abc'),
    ).toMatchObject({ route: { action: 'role_deleted' }, params: { id: 'abc' } });
    expect(
      matchAuditRoute('GET', '/api/v1/setting/access-control/role/retrieve/abc'),
    ).toBeNull();
  });
});

describe('clientIp', () => {
  it('ignores addresses the caller put in front of the proxy entry', () => {
    expect(clientIp('1.1.1.1, 102.89.34.12', '10.0.0.1', 1)).toBe('102.89.34.12');
    expect(clientIp('1.1.1.1, 102.89.34.12, 172.16.0.2', '10.0.0.1', 2)).toBe('102.89.34.12');
  });

  it('uses the socket address without a proxy', () => {
    expect(clientIp(undefined, '::ffff:127.0.0.1', 1)).toBe('127.0.0.1');
    expect(clientIp('1.1.1.1', '127.0.0.1', 0)).toBe('127.0.0.1');
  });
});
