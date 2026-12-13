import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { RequestFlowSettingsController } from './request-flow-settings.controller';
import { RequestFlowService } from './request-flow.service';
import { RequestsService } from './requests.service';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const ROUTE_ID = '64f1b2c3d4e5f678901234cd';
type AnyPromiseFn = (...args: any[]) => Promise<any>;

describe('RequestFlowSettingsController (integration)', () => {
  let app: INestApplication<App>;
  let service: Record<string, jest.Mock<AnyPromiseFn>>;

  beforeEach(async () => {
    jest.clearAllMocks();

    service = {
      createApprovalRoute: jest.fn(),
      getApprovalRoutes: jest.fn(),
      updateApprovalRoute: jest.fn(),
      deleteApprovalRoute: jest.fn(),
      updateType: jest.fn(),
      upsertTypeConfig: jest.fn(),
      deleteTypeConfig: jest.fn(),
      getTypeCatalog: jest.fn(),
      upsertTemplate: jest.fn(),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      controllers: [RequestFlowSettingsController],
      providers: [
        { provide: RequestFlowService, useValue: service },
        { provide: RequestsService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = {
            userId: 'usr123',
            email: 'admin@example.com',
            organizationId: ORG_ID,
          };
          return true;
        },
      })
      .overrideGuard(RoleGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('approval routes', () => {
    it('creates a reusable route with an ordered approver list', async () => {
      const created = {
        id: ROUTE_ID,
        name: 'Standard approval',
        approverRoleIds: ['r1', 'r2'],
      };
      service.createApprovalRoute.mockResolvedValue(created);

      const response = await request(app.getHttpServer())
        .post('/setting/request-management/route/create')
        .send({
          name: 'Standard approval',
          approverRoleIds: created.approverRoleIds,
        });

      expect(response.status).toBe(201);
      expect(response.body.data).toEqual(created);
      expect(service.createApprovalRoute).toHaveBeenCalledWith(ORG_ID, {
        name: 'Standard approval',
        approverRoleIds: created.approverRoleIds,
      });
    });

    it('rejects the retired approver keys', async () => {
      const response = await request(app.getHttpServer())
        .post('/setting/request-management/route/create')
        .send({ name: 'Invalid', approvers: ['hr'] });

      expect(response.status).toBe(400);
      expect(service.createApprovalRoute).not.toHaveBeenCalled();
    });

    it('retrieves all routes without a request type filter', async () => {
      service.getApprovalRoutes.mockResolvedValue([]);

      const response = await request(app.getHttpServer()).get(
        '/setting/request-management/route/retrieve/all',
      );

      expect(response.status).toBe(200);
      expect(service.getApprovalRoutes).toHaveBeenCalledWith(ORG_ID);
    });

    it('updates a route', async () => {
      const payload = { routeId: ROUTE_ID, approverRoleIds: ['r1', 'r2'] };
      service.updateApprovalRoute.mockResolvedValue({
        id: ROUTE_ID,
        name: 'Finance approval',
        approverRoleIds: payload.approverRoleIds,
      });

      const response = await request(app.getHttpServer())
        .patch('/setting/request-management/route/update')
        .send(payload);

      expect(response.status).toBe(200);
      expect(service.updateApprovalRoute).toHaveBeenCalledWith(ORG_ID, payload);
    });

    it('rejects an empty approver list on update', async () => {
      const response = await request(app.getHttpServer())
        .patch('/setting/request-management/route/update')
        .send({ routeId: ROUTE_ID, approverRoleIds: [] });

      expect(response.status).toBe(400);
      expect(service.updateApprovalRoute).not.toHaveBeenCalled();
    });

    it('requires a route id when deleting', async () => {
      const response = await request(app.getHttpServer()).delete(
        '/setting/request-management/route/delete',
      );

      expect(response.status).toBe(400);
      expect(service.deleteApprovalRoute).not.toHaveBeenCalled();
    });
  });

  describe('request types', () => {
    it('accepts all UI fields on update', async () => {
      const payload = {
        requestType: 'employment_letter_request',
        label: 'Employment letter',
        category: 'Letters',
        direction: 'from_employee',
        routeId: ROUTE_ID,
        raiserRoleIds: ['r1', 'r2'],
        fields: [
          { key: 'reason', label: 'Reason', type: 'textarea', required: false },
          {
            label: 'Letter type',
            type: 'dropdown',
            options: ['A', 'B'],
            required: true,
          },
          { label: 'Receipt', type: 'file', required: true },
        ],
      };
      service.updateType.mockResolvedValue({ type: payload.requestType });

      const response = await request(app.getHttpServer())
        .patch('/setting/request-management/type/update')
        .send(payload);

      expect(response.status).toBe(200);
      expect(service.updateType).toHaveBeenCalledWith(ORG_ID, payload);
    });
  });

  describe('request type fields', () => {
    const url = '/setting/request-management/type';

    it.each(['save', 'update'])('refuses customFields on %s', async (path) => {
      const response = await request(app.getHttpServer())
        [path === 'save' ? 'post' : 'patch'](`${url}/${path}`)
        .send({
          requestType: 'laptop',
          customFields: [{ label: 'Reason', type: 'text' }],
        });

      expect(response.status).toBe(400);
    });

    it('refuses a field with an unknown type, or without required', async () => {
      for (const field of [
        { label: 'A', type: 'select', required: true },
        { label: 'A', type: 'text' },
      ]) {
        const response = await request(app.getHttpServer())
          .post(`${url}/save`)
          .send({ requestType: 'laptop', fields: [field] });
        expect(response.status).toBe(400);
      }
      expect(service.upsertTypeConfig).not.toHaveBeenCalled();
    });

    it('deletes any type by its key or id', async () => {
      service.deleteTypeConfig.mockResolvedValue('Request type deleted');

      const response = await request(app.getHttpServer())
        .delete(`${url}/delete`)
        .query({ requestType: 'laptop_request' });

      expect(response.status).toBe(200);
      expect(service.deleteTypeConfig).toHaveBeenCalledWith(
        ORG_ID,
        'laptop_request',
      );
    });
  });

  describe('document templates', () => {
    it('saves tokenised letter bodies without a request type', async () => {
      const payload = {
        id: 'template-1',
        name: 'Employment letter',
        body: 'Dear {{employeeName}}, your {{employmentDate}} letter is ready.',
        signatoryRoleIds: ['role1'],
      };
      service.upsertTemplate.mockResolvedValue(payload);

      const response = await request(app.getHttpServer())
        .post('/setting/request-management/template/save')
        .send(payload);

      expect(response.status).toBe(200);
      expect(service.upsertTemplate).toHaveBeenCalledWith(
        ORG_ID,
        expect.any(Object),
        payload,
      );
    });

    it('rejects signatory roles that are not a list', async () => {
      const response = await request(app.getHttpServer())
        .post('/setting/request-management/template/save')
        .send({ name: 'Employment letter', signatoryRoleIds: 'role1' });

      expect(response.status).toBe(400);
      expect(service.upsertTemplate).not.toHaveBeenCalled();
    });
  });
});
