import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { OffboardingSelfServiceController } from './offboarding-self-service.controller';
import { OffboardingService } from './offboarding.service';

const ORG_ID = '64f1b2c3d4e5f678901234ab';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

describe('OffboardingSelfServiceController (integration)', () => {
  let app: INestApplication<App>;
  let offboardingService: {
    getMyOffboardingSettings: jest.Mock<AnyPromiseFn>;
    listYourRequests: jest.Mock<AnyPromiseFn>;
    retrieveYourRequest: jest.Mock<AnyPromiseFn>;
  };

  beforeEach(async () => {
    offboardingService = {
      getMyOffboardingSettings: jest.fn(),
      listYourRequests: jest.fn(),
      retrieveYourRequest: jest.fn(),
    };

    const { Test } = await import('@nestjs/testing');
    const module = await Test.createTestingModule({
      controllers: [OffboardingSelfServiceController],
      providers: [
        { provide: OffboardingService, useValue: offboardingService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = {
            userId: 'usr123',
            employeeId: 'emp123',
            organizationId: ORG_ID,
          };
          return true;
        },
      })
      .overrideGuard(RoleGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /offboarding/settings/retrieve returns the settings', async () => {
    const data = { offboardingTypes: [], exitReasons: [] };
    offboardingService.getMyOffboardingSettings.mockResolvedValue(data);

    const response = await request(app.getHttpServer()).get(
      '/offboarding/settings/retrieve',
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(data);
    expect(offboardingService.getMyOffboardingSettings).toHaveBeenCalledWith(
      ORG_ID,
    );
  });

  it('GET /offboarding/requests/your/retrieve/all lists the employee\'s exits', async () => {
    const data = { data: [], count: 0 };
    offboardingService.listYourRequests.mockResolvedValue(data);

    const response = await request(app.getHttpServer()).get(
      '/offboarding/requests/your/retrieve/all?batch=2&limit=5&status=pending',
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(data);
    expect(offboardingService.listYourRequests).toHaveBeenCalledWith(
      ORG_ID,
      expect.objectContaining({ employeeId: 'emp123' }),
      expect.objectContaining({ batch: 2, limit: 5, status: 'pending' }),
    );
  });

  it('GET /offboarding/requests/your/retrieve/all rejects an unknown status', async () => {
    const response = await request(app.getHttpServer()).get(
      '/offboarding/requests/your/retrieve/all?status=bogus',
    );

    expect(response.status).toBe(400);
    expect(offboardingService.listYourRequests).not.toHaveBeenCalled();
  });

  it('GET /offboarding/requests/your/retrieve/single returns one exit', async () => {
    const data = { id: 'req1' };
    offboardingService.retrieveYourRequest.mockResolvedValue(data);

    const response = await request(app.getHttpServer()).get(
      '/offboarding/requests/your/retrieve/single?requestId=req1',
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(data);
    expect(offboardingService.retrieveYourRequest).toHaveBeenCalledWith(
      ORG_ID,
      expect.objectContaining({ employeeId: 'emp123' }),
      expect.objectContaining({ requestId: 'req1' }),
    );
  });

  it('GET /offboarding/requests/your/retrieve/single requires requestId', async () => {
    const response = await request(app.getHttpServer()).get(
      '/offboarding/requests/your/retrieve/single',
    );

    expect(response.status).toBe(400);
    expect(offboardingService.retrieveYourRequest).not.toHaveBeenCalled();
  });
});
