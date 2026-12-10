import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { RequestFlowService } from './request-flow.service';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const ROUTE_ID = '64f1b2c3d4e5f678901234cd';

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
      upsert: jest.fn(),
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
    );
  });

  describe('approval routes', () => {
    it('persists routes independently of request types', async () => {
      approvalRouteRepository.findByName.mockResolvedValue(null);
      approvalRouteRepository.create.mockResolvedValue({
        _id: ROUTE_ID,
        name: 'Standard approval',
        approvers: ['line_manager', 'finance'],
      });

      const result: any = await service.createApprovalRoute(ORG_ID, {
        name: '   Standard approval  ',
        approvers: ['line_manager', 'finance'] as any,
      });

      expect(approvalRouteRepository.create).toHaveBeenCalledWith({
        organizationId: ORG_ID,
        name: 'Standard approval',
        approvers: ['line_manager', 'finance'],
      });
      expect(result).toMatchObject({
        id: ROUTE_ID,
        name: 'Standard approval',
        approvers: ['line_manager', 'finance'],
      });
      expect(result).not.toHaveProperty('requestType');
    });

    it('rejects duplicate route names in an organization', async () => {
      approvalRouteRepository.findByName.mockResolvedValue({ _id: ROUTE_ID });

      await expect(
        service.createApprovalRoute(ORG_ID, {
          name: 'Standard approval',
          approvers: ['hr'] as any,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(approvalRouteRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('request types', () => {
    it('persists custom fields, direction, route and display fields', async () => {
      typeConfigRepository.findByType.mockResolvedValue(null);
      typeConfigRepository.upsert.mockImplementation(
        async (_org, _type, data) => ({
          _id: 'config-1',
          type: RequestType.EMPLOYMENT_LETTER_REQUEST,
          label: 'Employment letter',
          category: 'Letters',
          enabled: true,
          restricted: false,
          whoMayRaise: [],
          defaultWorkflowId: null,
          documentTemplateId: null,
          ...data,
        }),
      );

      const result: any = await service.updateType(ORG_ID, {
        requestType: RequestType.EMPLOYMENT_LETTER_REQUEST,
        label: 'Employment letter',
        category: 'Letters',
        direction: 'from_employee' as any,
        routeId: ROUTE_ID,
        whoRaises: 'hr_admin_and_manager' as any,
        customFields: [
          { label: 'Reason', type: 'textarea' as any },
          { label: 'Letter', type: 'dropdown' as any, options: ['A', 'B'] },
        ],
      });

      expect(typeConfigRepository.upsert).toHaveBeenCalledWith(
        ORG_ID,
        RequestType.EMPLOYMENT_LETTER_REQUEST,
        expect.objectContaining({
          label: 'Employment letter',
          category: 'Letters',
          direction: 'from_employee',
          routeId: ROUTE_ID,
          whoMayRaise: ['hr_admin', 'dept_manager'],
          customFields: [
            { label: 'Reason', type: 'textarea', options: [] },
            { label: 'Letter', type: 'dropdown', options: ['A', 'B'] },
          ],
        }),
      );
      expect(result.customFields).toHaveLength(2);
      expect(result.routeId).toBe(ROUTE_ID);
    });

    it('exposes the new configuration in the type catalog', async () => {
      typeConfigRepository.findByOrganization.mockResolvedValue([
        {
          type: RequestType.EMPLOYMENT_LETTER_REQUEST,
          label: 'Offer letter',
          category: 'Letters',
          direction: 'from_employee',
          routeId: ROUTE_ID,
          customFields: [{ label: 'Reason', type: 'textarea', options: [] }],
          enabled: true,
          restricted: false,
          whoMayRaise: ['employee'],
        },
      ]);

      const result = await service.getTypeCatalog(ORG_ID);
      const type = result.requestTypes.find(
        (entry) => entry.type === RequestType.EMPLOYMENT_LETTER_REQUEST,
      );

      expect(type).toMatchObject({
        label: 'Offer letter',
        direction: 'from_employee',
        routeId: ROUTE_ID,
        customFields: [{ label: 'Reason', type: 'textarea', options: [] }],
      });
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
        signatureMethod: 'draw_type',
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
        restrictedVisibleTo: 'raiser_approvers_hr',
        hideRestrictedFromLists: true,
        logViews: true,
        keepCompletedYears: '7',
        keepWithdrawnMonths: '12',
        allowExport: 'hr',
      });
    });
  });
});
