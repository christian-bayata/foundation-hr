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
    it('stores tokenised bodies and signature requirements without a request type', async () => {
      const existingSettings = {
        templates: [
          {
            id: 'legacy',
            name: 'Legacy',
            requestType: RequestType.QUERY_REQUEST,
            signatureRequired: true,
            storeIssuedDocs: true,
          },
        ],
      };
      settingsRepository.ensure.mockResolvedValue(existingSettings);
      settingsRepository.update.mockImplementation(async (_org, data: any) => ({
        ...existingSettings,
        ...data,
      }));

      await service.upsertTemplate(ORG_ID, {} as any, {
        id: 'template-1',
        name: 'Employment letter',
        body: 'Dear {{employeeName}}, your {{employmentDate}} letter is ready.',
        signatureRequirement: 'employee_only' as any,
      });

      expect(settingsRepository.update).toHaveBeenCalledWith(
        ORG_ID,
        expect.objectContaining({
          templates: expect.arrayContaining([
            expect.objectContaining({
              id: 'template-1',
              requestType: null,
              body: 'Dear {{employeeName}}, your {{employmentDate}} letter is ready.',
              signatureRequirement: 'employee_only',
              signatureRequired: true,
            }),
          ]),
        }),
      );
    });

    it('normalizes signature requirement aliases', async () => {
      settingsRepository.ensure.mockResolvedValue({ templates: [] });
      settingsRepository.update.mockImplementation(async (_org, data: any) => ({
        templates: data.templates,
      }));

      await service.upsertTemplate(ORG_ID, {} as any, {
        id: 'template-2',
        name: 'Confirmation letter',
        body: 'Hello {{employeeName}}',
        signaturesNeeded: 'employee' as any,
      });

      expect(settingsRepository.update).toHaveBeenCalledWith(
        ORG_ID,
        expect.objectContaining({
          templates: [
            expect.objectContaining({
              signatureRequirement: 'employee_only',
            }),
          ],
        }),
      );
    });

    it('converts legacy boolean signatures when reading settings', async () => {
      settingsRepository.ensure.mockResolvedValue({
        templates: [
          {
            id: 'legacy',
            name: 'Legacy',
            requestType: RequestType.QUERY_REQUEST,
            signatureRequired: true,
            storeIssuedDocs: true,
          },
        ],
      });
      typeConfigRepository.findByOrganization.mockResolvedValue([]);

      const settings = await service.getSettings(ORG_ID);

      expect(settings.templates[0]).toMatchObject({
        requestType: RequestType.QUERY_REQUEST,
        signatureRequirement: 'employee_and_line_manager',
        signatureRequired: true,
        body: null,
      });
    });
  });
});
