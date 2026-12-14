import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { RequestFlowService } from './request-flow.service';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const ROUTE_ID = '64f1b2c3d4e5f678901234cd';
const ROLES = [
  { id: 'hr', parentSystemRole: 'hr_admin' },
  { id: 'finance', parentSystemRole: 'finance' },
  { id: 'staff', parentSystemRole: 'employee' },
];

describe('RequestFlowService settings', () => {
  let service: RequestFlowService;
  let approvalRouteRepository: Record<string, jest.Mock<any>>;
  let typeConfigRepository: Record<string, jest.Mock<any>>;
  let settingsRepository: Record<string, jest.Mock<any>>;

  beforeEach(() => {
    approvalRouteRepository = {
      create: jest.fn(),
      findByOrganization: jest.fn(),
      findByName: jest.fn(),
      findById: jest.fn(),
      updateById: jest.fn(),
      deleteById: jest.fn(),
    };
    typeConfigRepository = {
      findByOrganization: jest.fn(),
      findByType: jest.fn(),
      findById: jest.fn(),
      upsert: jest.fn(),
      deleteByType: jest.fn(),
    };
    settingsRepository = {
      ensure: jest.fn(),
      update: jest.fn(),
    };

    const empty = {} as any;
    service = new RequestFlowService(
      empty,
      approvalRouteRepository as any,
      empty,
      empty,
      empty,
      typeConfigRepository as any,
      settingsRepository as any,
      empty,
      empty,
      empty,
      empty,
      empty,
      {
        onCreated: async (request: any) => request,
        onCompleted: async (request: any) => request,
      } as any,
      {
        roles: async () => ROLES,
        systemRole: (roles: any[], key: string) =>
          roles.find((role) => role.parentSystemRole === key),
      } as any,
      { ensure: async () => {} } as any,
    );
  });

  describe('preview direction', () => {
    it('answers in to_employee and from_employee', () => {
      const words = (direction: string) =>
        (service as any).toRequestTypeDirection(direction);
      expect(words('outgoing')).toBe('to_employee');
      expect(words('incoming')).toBe('from_employee');
      expect(words('self_service')).toBe('from_employee');
    });
  });

  describe('approval routes', () => {
    it('persists role ids in order, independently of request types', async () => {
      approvalRouteRepository.findByName.mockResolvedValue(null);
      approvalRouteRepository.create.mockImplementation(async (data) => ({
        _id: ROUTE_ID,
        ...data,
      }));

      const result: any = await service.createApprovalRoute(ORG_ID, {
        name: '   Standard approval  ',
        approverRoleIds: ['finance', 'hr'],
      });

      expect(result).toMatchObject({
        id: ROUTE_ID,
        name: 'Standard approval',
        approverRoleIds: ['finance', 'hr'],
      });
    });

    it.each(['staff', 'unknown'])('rejects %s as an approver', async (id) => {
      approvalRouteRepository.findByName.mockResolvedValue(null);

      await expect(
        service.createApprovalRoute(ORG_ID, {
          name: 'Standard approval',
          approverRoleIds: [id],
        }),
      ).rejects.toThrow('Approver role is not valid.');
      expect(approvalRouteRepository.create).not.toHaveBeenCalled();
    });

    it('rejects duplicate route names in an organization', async () => {
      approvalRouteRepository.findByName.mockResolvedValue({ _id: ROUTE_ID });

      await expect(
        service.createApprovalRoute(ORG_ID, {
          name: 'Standard approval',
          approverRoleIds: ['hr'],
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(approvalRouteRepository.create).not.toHaveBeenCalled();
    });

    it('refuses to delete a route a request type still uses', async () => {
      approvalRouteRepository.findById.mockResolvedValue({ _id: ROUTE_ID });
      typeConfigRepository.findByOrganization.mockResolvedValue([
        { type: 'reimbursement', label: 'Reimbursement', routeId: ROUTE_ID },
      ]);

      await expect(
        service.deleteApprovalRoute(ORG_ID, ROUTE_ID),
      ).rejects.toThrow('This route is used by: Reimbursement');
      expect(approvalRouteRepository.deleteById).not.toHaveBeenCalled();
    });
  });

  describe('request types', () => {
    const existing = {
      type: RequestType.EMPLOYMENT_LETTER_REQUEST,
      label: 'Employment letter',
      direction: 'from_employee',
      raiserRoleIds: ['staff'],
    };

    beforeEach(() => {
      typeConfigRepository.findByType.mockResolvedValue(existing);
      typeConfigRepository.upsert.mockImplementation(
        async (_org, _type, data) => ({ ...existing, ...data }),
      );
    });

    it('accepts only the Employee role on a from_employee type', async () => {
      await expect(
        service.updateType(ORG_ID, {
          requestType: existing.type,
          raiserRoleIds: ['hr'],
        }),
      ).rejects.toThrow('Only the Employee role');
      expect(typeConfigRepository.upsert).not.toHaveBeenCalled();
    });

    it('refuses the Employee role on a to_employee type', async () => {
      await expect(
        service.updateType(ORG_ID, {
          requestType: existing.type,
          direction: 'to_employee' as any,
        }),
      ).rejects.toThrow('Employees cannot raise');
    });

    it('stores the whole field list, keeping keys and generating new ones', async () => {
      const result: any = await service.updateType(ORG_ID, {
        requestType: existing.type,
        fields: [
          {
            key: 'letterType',
            label: 'Kind of letter',
            type: 'dropdown',
            options: ['A', 'B'],
            required: true,
          },
          { label: 'Needed by', type: 'date', required: false },
        ] as any,
      });

      expect(typeConfigRepository.upsert.mock.calls[0][2].fields).toEqual([
        {
          key: 'letterType',
          label: 'Kind of letter',
          type: 'dropdown',
          options: ['A', 'B'],
          required: true,
        },
        { key: 'neededBy', label: 'Needed by', type: 'date', required: false },
      ]);
      expect(result.fields).toHaveLength(2);
      expect(result).not.toHaveProperty('customFields');
    });

    it('shows a type saved before editable fields with its built-in form', async () => {
      const result: any = await service.updateType(ORG_ID, {
        requestType: existing.type,
        label: 'Employment letter',
      });

      expect(result.fields.map((field: any) => field.key)).toEqual([
        'letterType',
        'addressedTo',
        'purpose',
        'neededBy',
        'noteFromEmployee',
      ]);
    });

    it('updates a type the organization created', async () => {
      const result: any = await service.updateType(ORG_ID, {
        requestType: 'laptop_request',
        label: 'Laptop',
      });

      expect(result.label).toBe('Laptop');
    });
  });

  describe('deleting a request type', () => {
    it('deletes a type the organization added, by key', async () => {
      typeConfigRepository.findByType.mockResolvedValue({ type: 'laptop' });

      await service.deleteTypeConfig(ORG_ID, 'laptop');

      expect(typeConfigRepository.deleteByType).toHaveBeenCalledWith(
        ORG_ID,
        'laptop',
      );
    });

    it('deletes a default type, by id', async () => {
      typeConfigRepository.findByType.mockResolvedValue(null);
      typeConfigRepository.findById.mockResolvedValue({
        type: 'reimbursement',
      });

      await service.deleteTypeConfig(ORG_ID, ROUTE_ID);

      expect(typeConfigRepository.deleteByType).toHaveBeenCalledWith(
        ORG_ID,
        'reimbursement',
      );
    });

    it('says when the organization has no such type', async () => {
      typeConfigRepository.findByType.mockResolvedValue(null);
      typeConfigRepository.findById.mockResolvedValue(null);

      await expect(service.deleteTypeConfig(ORG_ID, 'nope')).rejects.toThrow(
        'Request type not found',
      );
      expect(typeConfigRepository.deleteByType).not.toHaveBeenCalled();
    });
  });

  describe('document templates', () => {
    const BODY = '  Dear {{first_name}},\n\nThis letter confirms...  ';

    beforeEach(() => {
      settingsRepository.update.mockImplementation(async (_org, data: any) => ({
        templates: [],
        ...data,
      }));
    });

    it('creates a template with a new id and stores the body as sent', async () => {
      settingsRepository.ensure.mockResolvedValue({ templates: [] });

      const result: any = await service.upsertTemplate(ORG_ID, {} as any, {
        name: 'Exit letter',
        body: BODY,
        signatoryRoleIds: ['role1'],
      });

      expect(result).toMatchObject({
        id: expect.any(String),
        body: BODY,
        signatoryRoleIds: ['role1'],
        tokens: { first_name: null, today: null },
      });
    });

    it('updates the template whose id is sent, keeping omitted fields', async () => {
      settingsRepository.ensure.mockResolvedValue({
        templates: [
          { id: 't1', name: 'Old', body: BODY, signatoryRoleIds: ['role1'] },
        ],
      });

      await service.upsertTemplate(ORG_ID, {} as any, {
        id: 't1',
        name: 'New',
      });

      expect(settingsRepository.update).toHaveBeenCalledWith(ORG_ID, {
        templates: [
          { id: 't1', name: 'New', body: BODY, signatoryRoleIds: ['role1'] },
        ],
      });
    });

    it('refuses to delete a template a request type still uses', async () => {
      typeConfigRepository.findByOrganization.mockResolvedValue([
        { type: 'leave', label: 'Leave', documentTemplateId: 't1' },
      ]);

      await expect(service.deleteTemplate(ORG_ID, 't1')).rejects.toThrow(
        'This template is used by: Leave',
      );
      expect(settingsRepository.update).not.toHaveBeenCalled();
    });

    it('clears the letterhead without touching the other config', async () => {
      const stored = {
        templates: [],
        templatesConfig: { letterhead: 'Acme', storeIssuedDocs: false },
      };
      settingsRepository.ensure.mockResolvedValue(stored);

      const result = await service.updateTemplatesConfig(ORG_ID, {
        letterhead: null,
      });

      expect(result).toEqual({
        letterhead: null,
        storeIssuedDocs: false,
      });
    });
  });

  describe('reminder policy', () => {
    beforeEach(() => {
      settingsRepository.update.mockImplementation(async (_org, data: any) => ({
        templates: [],
        ...data,
      }));
    });

    it('gives defaults to an org with only the old reminder values', async () => {
      settingsRepository.ensure.mockResolvedValue({
        templates: [],
        reminder: { slaWorkingDays: 10 },
      });
      typeConfigRepository.findByOrganization.mockResolvedValue([]);

      const settings = await service.getSettings(ORG_ID);

      expect(settings.reminder).toEqual({
        slaWorkingDays: 3,
        firstReminderAfterDays: 1,
        secondReminderAfterDays: 2,
        escalation: 'next',
        notifyRequester: 'every',
        weeklyHrDigest: 'monday',
      });
    });

    it('keeps a reminder that is switched off as null', async () => {
      settingsRepository.ensure.mockResolvedValue({ templates: [] });

      await expect(
        service.updateReminderPolicy(ORG_ID, {
          firstReminderAfterDays: null,
          secondReminderAfterDays: null,
        }),
      ).resolves.toMatchObject({
        firstReminderAfterDays: null,
        secondReminderAfterDays: null,
      });
    });

    it.each([
      [{ slaWorkingDays: 1 }],
      [{ firstReminderAfterDays: null }],
      [{ secondReminderAfterDays: 4 }],
    ])('rejects %o against the default policy', async (change) => {
      settingsRepository.ensure.mockResolvedValue({ templates: [] });

      await expect(
        service.updateReminderPolicy(ORG_ID, change),
      ).rejects.toThrow();
      expect(settingsRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('visibility policy', () => {
    it('gives defaults to an org with only the old visibility values', async () => {
      settingsRepository.ensure.mockResolvedValue({
        templates: [],
        visibility: { completedRetentionYears: 2 },
      });
      typeConfigRepository.findByOrganization.mockResolvedValue([]);

      const settings = await service.getSettings(ORG_ID);

      expect(settings.visibility).toEqual({
        restrictedVisibleTo: ['approvers'],
        logViews: true,
        keepCompletedYears: '7',
        keepWithdrawnMonths: '12',
        allowExport: 'hr',
      });
    });
  });
});
