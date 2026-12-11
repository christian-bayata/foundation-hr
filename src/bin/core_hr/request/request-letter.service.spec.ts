import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RequestLetterService } from './request-letter.service';

type AnyFn = (...args: any[]) => any;

describe('RequestLetterService', () => {
  const request: any = {
    _id: 'req1',
    organizationId: 'org',
    requestType: 'leave',
    requestNumber: 'RQ-021',
    employeeId: 'emp',
    status: 'pending',
    completedAt: null,
  };
  const updateById = jest.fn<AnyFn>(async (_id: string, data: any) => ({
    ...request,
    ...data,
  }));
  const settings = {
    templates: [
      {
        id: 't1',
        body: ' Dear {{first_name}},\n\nHi ',
        signatoryRoleIds: ['r1'],
      },
    ],
    templatesConfig: { letterhead: null },
  };
  const service = new RequestLetterService(
    { updateById } as any,
    { findByType: async () => ({ documentTemplateId: 't1' }) } as any,
    { ensure: async () => settings } as any,
    {
      findById: async () => ({
        firstName: 'Ada',
        lastName: 'Obi',
        email: 'ada@example.com',
        jobTitleCode: 'pd',
        departmentCode: 'ds',
        jobType: 'full_time',
      }),
    } as any,
    {
      findByOrganization: async () => [{ code: 'pd', name: 'Designer' }],
    } as any,
    { findByOrganization: async () => [{ code: 'ds', name: 'Design' }] } as any,
    { findOrg: async () => ({ name: 'Acme' }) } as any,
    { restrictedSignature: async () => null } as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('captures token values on creation, leaving today empty', async () => {
    const result: any = await service.onCreated(request);

    expect(result.tokens).toMatchObject({
      employee_name: 'Ada Obi',
      job_title: 'Designer',
      department: 'Design',
      employment_type: 'Full-time',
      request_id: 'RQ-021',
      today: null,
    });
    expect(result.issuedLetter).toBeUndefined();
  });

  it('snapshots the template and issue date on completion', async () => {
    const result: any = await service.onCompleted({
      ...request,
      status: 'approved',
      documentTemplateId: 't1',
      tokens: { first_name: 'Ada', today: null },
      completedAt: new Date('2026-12-10T10:00:00Z'),
    });

    expect(result.tokens.today).toBe('2026-12-10');
    expect(result.issuedLetter).toMatchObject({
      body: ' Dear {{first_name}},\n\nHi ',
      letterhead: 'Acme',
      signatoryRoleIds: ['r1'],
    });
  });

  it('issues nothing for a rejected request', async () => {
    await service.onCompleted({
      ...request,
      status: 'rejected',
      documentTemplateId: 't1',
      completedAt: new Date(),
    });

    expect(updateById).not.toHaveBeenCalled();
  });
});
