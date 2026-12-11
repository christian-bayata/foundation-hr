import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RequestDefaultsService } from './request-defaults.service';

type AnyFn = (...args: any[]) => any;

const ROLES = [
  'company_owner',
  'hr_admin',
  'hr_ops',
  'dept_manager',
  'employee',
  'it_admin',
  'finance',
].map((key) => ({ _id: `id-${key}`, parentSystemRole: key }));

describe('RequestDefaultsService', () => {
  let storedRoutes: any[];
  let storedTypes: any[];
  let settings: any;
  const routes = {
    findRaw: jest.fn<AnyFn>(async () => storedRoutes),
    rewrite: jest.fn<AnyFn>(),
    deleteById: jest.fn<AnyFn>(),
    create: jest.fn<AnyFn>(async (data: any) => ({
      _id: `route:${data.name}`,
      ...data,
    })),
  };
  const types = {
    findRaw: jest.fn<AnyFn>(async () => storedTypes),
    rewrite: jest.fn<AnyFn>(),
    upsert: jest.fn<AnyFn>(),
    deleteByType: jest.fn<AnyFn>(),
    findByOrganization: jest.fn<AnyFn>(async () => []),
  };
  const settingsRepository = {
    ensure: jest.fn<AnyFn>(async () => settings),
    update: jest.fn<AnyFn>(async (_org: string, data: any) => {
      settings = { ...settings, ...data };
    }),
    findRaw: jest.fn<AnyFn>(async () => [{ _id: 'settings' }]),
    rewrite: jest.fn<AnyFn>(),
  };
  let service: RequestDefaultsService;

  beforeEach(() => {
    jest.clearAllMocks();
    storedRoutes = [];
    storedTypes = [];
    settings = { defaultsVersion: 0, templates: [] };
    service = new RequestDefaultsService(
      { findSystemRoles: async () => ROLES } as any,
      routes as any,
      types as any,
      settingsRepository as any,
      { updateMany: jest.fn() } as any,
    );
  });

  const saved = (type: string) =>
    types.upsert.mock.calls.find((call) => call[1] === type)?.[2] as any;

  it('seeds routes, templates and types for a new organization', async () => {
    await service.ensure('org');

    expect(routes.create).toHaveBeenCalledTimes(5);
    expect(settings.templates).toHaveLength(11);
    expect(types.upsert).toHaveBeenCalledTimes(15);
    expect(saved('confirmation_request')).toBeUndefined();
    expect(saved('employee_termination')).toMatchObject({
      routeId: 'route:Exit',
      restricted: true,
      raiserRoleIds: ['id-company_owner', 'id-hr_admin', 'id-hr_ops'],
    });
    expect(saved('reimbursement')).toMatchObject({
      direction: 'from_employee',
      raiserRoleIds: ['id-employee'],
      documentTemplateId: null,
    });
  });

  it('converts old routes and deletes the retired one', async () => {
    storedRoutes = [
      { _id: 'old', name: 'HOD to manager', approvers: ['line_manager'] },
      {
        _id: 'mine',
        name: 'Mine',
        approvers: ['line_manager', 'head_of_department', 'employee', 'it'],
      },
    ];

    await service.ensure('org');

    expect(routes.deleteById).toHaveBeenCalledWith('org', 'old');
    expect(routes.rewrite).toHaveBeenCalledWith(
      'mine',
      { approverRoleIds: ['id-dept_manager', 'id-it_admin'] },
      ['approvers'],
    );
  });

  it('keeps an edited type, converting its values and linking defaults', async () => {
    storedTypes = [
      {
        _id: 'cfg',
        type: 'query_request',
        direction: 'to_employee',
        whoMayRaise: ['hr_admin', 'employee'],
        customFields: [{ label: 'Kind', type: 'select' }],
      },
    ];

    await service.ensure('org');

    expect(types.rewrite).toHaveBeenCalledWith(
      'cfg',
      expect.objectContaining({
        raiserRoleIds: ['id-hr_admin'],
        customFields: [{ label: 'Kind', type: 'dropdown' }],
        routeId: 'route:Manager → HR',
        documentTemplateId: expect.any(String),
      }),
      ['whoMayRaise'],
    );
  });

  it('resets visibility, removes retired settings and runs once', async () => {
    await service.ensure('org');
    await service.ensure('org');

    expect(settingsRepository.rewrite).toHaveBeenCalledTimes(1);
    expect(settingsRepository.rewrite).toHaveBeenCalledWith(
      'settings',
      {
        'visibilityPolicy.restrictedVisibleTo': ['approvers'],
        defaultsVersion: 1,
      },
      [
        'visibilityPolicy.hideRestrictedFromLists',
        'templatesConfig.signatureMethod',
        'delegation',
      ],
    );
  });
});
