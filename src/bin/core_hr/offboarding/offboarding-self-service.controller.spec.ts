import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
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
  };

  beforeEach(async () => {
    offboardingService = { getMyOffboardingSettings: jest.fn() };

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
            organizationId: ORG_ID,
          };
          return true;
        },
      })
      .overrideGuard(RoleGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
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
});
