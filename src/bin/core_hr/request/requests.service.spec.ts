import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RequestApprovalService } from './request-approval.service';
import { RequestsService } from './requests.service';

const ORG = 'org';
const EMP = '64f1b2c3d4e5f678901234ab';
const role = (
  id: string,
  parentSystemRole: string,
  infoAccess = 'everyone',
) => ({
  _id: id,
  name: id,
  isSystemRole: true,
  parentSystemRole,
  infoAccess,
});
const ROLES = [
  role('manager', 'dept_manager', 'direct_reports_only'),
  role('hr', 'hr_admin'),
  role('finance', 'finance'),
  role('staff', 'employee', 'direct_reports_only'),
];

const admin = (userId: string) => ({
  userId,
  email: `${userId}@x.com`,
  organizationId: ORG,
});
const ess = {
  userId: EMP,
  email: 'sub@x.com',
  employeeId: EMP,
  organizationId: ORG,
};

/** Just enough of a query to find what the service looks for. */
const matches = (record: any, where: Record<string, any>): boolean =>
  Object.entries(where).every(([path, expected]) => {
    if (path === '$or') {
      return (expected as any[]).some((part) => matches(record, part));
    }
    if (path.startsWith('signatures.')) {
      return (record.signatures ?? []).some((item: any) =>
        (expected.$in ?? []).includes(item[path.split('.')[1]]),
      );
    }
    if (path === 'document.signatoryRoleIds') {
      return (record.document?.signatoryRoleIds ?? []).some((id: string) =>
        (expected.$in ?? []).includes(id),
      );
    }
    const value = path
      .split('.')
      .reduce((item: any, key) => item?.[key], record);
    const list = path.startsWith('route.approvers.')
      ? (record.route?.approvers ?? []).map((a: any) => a[path.split('.')[2]])
      : null;
    if (expected && typeof expected === 'object' && '$ne' in expected) {
      return value !== expected.$ne;
    }
    if (expected && typeof expected === 'object' && '$in' in expected) {
      return (list ?? [value]).some((item: any) => expected.$in.includes(item));
    }
    if (expected && typeof expected === 'object' && '$lte' in expected) {
      return value && value <= expected.$lte;
    }
    return value === expected;
  });

describe('RequestsService', () => {
  let service: RequestsService;
  let stored: any[];
  let assignments: { userId: string; roleId: string }[];
  let visibleTo: string[];
  let emailsOn: boolean;
  let notifyRequester: string;
  let config: any;
  let signatories: string[];
  let storeDocs: boolean;
  let filed: any[];
  const FILE = { url: 'https://x/RQ-001 letter.pdf', publicId: 'p1' };
  let dispatch: jest.Mock<any>;
  let email: jest.Mock<any>;
  const employees: Record<string, any> = {
    [EMP]: {
      _id: EMP,
      organizationId: ORG,
      email: 'sub@x.com',
      firstName: 'Ada',
      lastName: 'Obi',
      supervisorId: 'boss',
      departmentCode: 'D1',
      jobTitleCode: 'JT1',
      employeeType: 'employee',
      employeeId: 'FHR-1',
    },
  };

  const copy = (value: any): any => {
    if (value instanceof Date || typeof value !== 'object' || value === null) {
      return value instanceof Date ? new Date(value) : value;
    }
    return Array.isArray(value)
      ? value.map(copy)
      : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
  };

  const document = (data: any) => ({
    _id: String(stored.length + 1).padStart(24, '0'),
    activity: [],
    values: [],
    attachments: [],
    markModified: () => undefined,
    ...data,
  });

  beforeEach(() => {
    stored = [];
    assignments = [
      { userId: 'boss', roleId: 'manager' },
      { userId: 'hradmin', roleId: 'hr' },
      { userId: 'money', roleId: 'finance' },
    ];
    visibleTo = ['approvers', 'employee'];
    emailsOn = true;
    notifyRequester = 'every';
    signatories = ['hr'];
    storeDocs = true;
    filed = [];
    dispatch = jest.fn<any>();
    email = jest.fn<any>();
    config = {
      type: 'employment_letter_request',
      label: 'Employment letter',
      enabled: true,
      restricted: false,
      direction: 'to_employee',
      raiserRoleIds: ['hr'],
      routeId: 'route1',
      documentTemplateId: 't1',
      attachmentsRequired: false,
      fields: [
        { key: 'purpose', label: 'Purpose', type: 'text', required: true },
        { key: 'note', label: 'Note', type: 'textarea', required: false },
      ],
    };

    const approval = new RequestApprovalService(
      { findByOrganization: async () => ROLES } as any,
      {
        findByOrganization: async () => assignments,
        findByUserAndOrganization: async (userId: string) =>
          assignments
            .filter((item) => item.userId === userId)
            .map((item) => ({ roleId: { _id: item.roleId } })),
      } as any,
      { findUser: async () => null } as any,
      { isOwner: async () => false, findOrg: async () => null } as any,
      {
        findById: async (id: string) => employees[id] ?? null,
        findMany: async (where: any) =>
          (where._id?.$in ?? [])
            .map((id: string) => employees[id])
            .filter(Boolean),
        findOne: async () => null,
        findIds: async (where: any) =>
          where.$or[0].supervisorId === 'boss' ? [EMP] : [],
      } as any,
      {} as any,
      {
        ensure: async () => ({
          visibilityPolicy: { restrictedVisibleTo: visibleTo },
        }),
      } as any,
      { findByOrganization: async () => [] } as any,
    );

    service = new RequestsService(
      {
        create: async (data: any) => {
          const record = document(data);
          stored.push(record);
          return record;
        },
        build: (data: any) => {
          const record = document(data);
          stored.push(record);
          return record;
        },
        // A copy, as a database gives: a call that fails saves nothing.
        findById: async (id: string) => {
          const found = stored.find((r) => r._id === id);
          return found ? copy(found) : null;
        },
        findAll: async (where: any) =>
          stored.filter((record) => matches(record, where)),
        count: async () => stored.length,
        save: async (record: any) => {
          const at = stored.findIndex((r) => r._id === record._id);
          if (at >= 0) stored[at] = record;
          return record;
        },
        deleteById: async (id: string) => {
          stored = stored.filter((r) => r._id !== id);
          return null;
        },
      } as any,
      { findByType: async () => config } as any,
      {
        findById: async () => ({
          _id: 'route1',
          name: 'Manager then Finance',
          approverRoleIds: ['manager', 'finance'],
        }),
      } as any,
      {
        ensure: async () => ({
          templates: [
            {
              id: 't1',
              name: 'Proof of employment',
              body: 'Dear {{first_name}}',
              signatoryRoleIds: signatories,
            },
          ],
          reminderPolicy: { slaWorkingDays: 3, notifyRequester },
          visibilityPolicy: { restrictedVisibleTo: visibleTo, logViews: true },
          templatesConfig: { storeIssuedDocs: storeDocs },
        }),
      } as any,
      { next: async () => `RQ-00${stored.length}` } as any,
      { create: jest.fn<any>(), findByRequest: async () => [] } as any,
      approval,
      { ensure: async () => undefined } as any,
      {
        findById: async (id: string) => employees[id] ?? null,
        findMany: async (where: any) =>
          (where._id?.$in ?? [])
            .map((id: string) => employees[id])
            .filter(Boolean),
        updateById: async (id: string, data: any) => {
          filed.push({ id, ...data });
          return null;
        },
      } as any,
      {
        findUser: async ({ _id }: any) => ({
          firstName: _id,
          lastName: '',
          email: `${_id}@x.com`,
        }),
      } as any,
      {
        dispatch,
        emailsEnabled: async () => emailsOn,
        companyName: async () => 'Mavins',
        emailAllowed: async (_type: unknown, who: any) => ({
          adminUserIds: who.adminUserIds ?? [],
          employeeIds: who.employeeIds ?? [],
          employeeEmails: who.employeeEmails ?? [],
        }),
      } as any,
      { emailDispatcher: email } as any,
      { findOrg: async () => ({ name: 'Mavins' }) } as any,
      {
        findByOrganization: async () => [
          { code: 'JT1', name: 'Payroll Analyst' },
        ],
      } as any,
      {
        findByOrganization: async () => [{ code: 'D1', name: 'Finance' }],
      } as any,
    );
  });

  const send = (values: any[] = [{ key: 'purpose', value: 'Visa' }]) =>
    service.send(
      ORG,
      admin('hradmin') as any,
      {
        requestType: config.type,
        employeeId: EMP,
        values,
        attachments: [],
      } as any,
    );

  const statuses = (result: any) =>
    result.route.approvers.map((step: any) => step.status);

  describe('send', () => {
    it('waits for the employee and takes the snapshots', async () => {
      const result: any = await send();
      expect(result.employeeStep.autoReason).toBeNull();

      expect(result).toMatchObject({
        status: 'awaiting_employee',
        requestNumber: 'RQ-001',
        employeeStep: { status: 'current' },
        document: { name: 'Proof of employment', signatoryRoleIds: ['hr'] },
        values: [
          { key: 'purpose', label: 'Purpose', type: 'text', value: 'Visa' },
        ],
        availableActions: ['view', 'nudge', 'withdraw'],
      });
      expect(statuses(result)).toEqual(['pending', 'pending']);
      expect(result.route.approvers[0].roleName).toBe('manager');
      expect(result.sentAt).not.toBeNull();
      expect(result.activity.map((entry: any) => entry.type)).toEqual(['sent']);
      // The request shows on the activity feed instead of notifying anyone.
      expect(dispatch).not.toHaveBeenCalled();
    });

    it('creates a new request from the body, leaving the draft alone', async () => {
      const { id } = await service.saveDraft(
        ORG,
        admin('hradmin') as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Visa' }],
        } as any,
      );
      const result: any = await service.send(
        ORG,
        admin('hradmin') as any,
        {
          requestType: config.type,
          employeeId: EMP,
          values: [{ key: 'purpose', value: 'Visa' }],
        } as any,
      );

      expect(result.id).not.toBe(id);
      expect(result.status).toBe('awaiting_employee');
      expect(stored).toHaveLength(2);
      expect(stored.find((r) => r._id === id).status).toBe('draft');
    });

    it('saves a draft with any known key, even incomplete, but not unknown keys', async () => {
      await expect(
        service.saveDraft(
          ORG,
          admin('hradmin') as any,
          {
            requestType: config.type,
            values: [{ key: 'nope', value: 'x' }],
          } as any,
        ),
      ).rejects.toThrow('not a field');
      const { id } = await service.saveDraft(
        ORG,
        admin('hradmin') as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Visa' }],
        } as any,
      );
      expect(stored.find((r) => r._id === id).values[0].key).toBe('purpose');
    });

    it.each([
      ['a missing required field', [], [], 'is required'],
      ['an unknown field', [{ key: 'other', value: 'x' }], [], 'not a field'],
      [
        'a file that is not a pdf',
        [{ key: 'purpose', value: 'Visa' }],
        [{ fileName: 'a.png', url: 'u', format: 'png' }],
        'must be a PDF',
      ],
    ])('refuses %s', async (_name, values, attachments, message) => {
      await expect(
        service.send(
          ORG,
          admin('hradmin') as any,
          {
            requestType: config.type,
            employeeId: EMP,
            values,
            attachments,
          } as any,
        ),
      ).rejects.toThrow(message);
      expect(stored).toHaveLength(0);
    });

    it('needs an attachment when the type asks for one', async () => {
      config.attachmentsRequired = true;

      await expect(send()).rejects.toThrow('Attach at least one PDF');
    });

    it('refuses an admin whose role may not raise the type', async () => {
      await expect(
        service.send(
          ORG,
          admin('money') as any,
          {
            requestType: config.type,
            employeeId: EMP,
            values: [{ key: 'purpose', value: 'Visa' }],
          } as any,
        ),
      ).rejects.toThrow('Your role cannot raise');
    });

    it('refuses a type the employee raises', async () => {
      config.direction = 'from_employee';

      await expect(send()).rejects.toThrow('Only the employee');
    });
  });

  describe('the flow', () => {
    it('goes through the employee and every approver, then issues the letter', async () => {
      const sent: any = await send();
      const id = sent.id;

      const accepted: any = await service.selfAccept(ORG, ess as any, id);
      expect(accepted.status).toBe('in_review');
      expect(statuses(accepted)).toEqual(['current', 'pending']);
      expect(accepted.dueAt).not.toBeNull();

      const first: any = await service.approve(
        ORG,
        admin('boss') as any,
        id,
        'Agreed',
      );
      expect(first.status).toBe('in_review');
      expect(first.route.approvers[0]).toMatchObject({
        status: 'approved',
        note: 'Agreed',
        actedBy: { userId: 'boss' },
      });
      expect(statuses(first)).toEqual(['approved', 'current']);

      const done: any = await service.approve(ORG, admin('money') as any, id);
      // The letter needs HR's signature first.
      expect(done.status).toBe('awaiting_signatures');
      expect(done.issuedAt).toBeNull();
      expect(done.document.tokens).toBeUndefined();
      expect(done.signatures).toMatchObject([
        { roleName: 'hr', isEmployee: false, status: 'pending' },
      ]);
      expect(done.availableActions).toContain('view_document');
      expect(done.availableActions).not.toContain('withdraw');

      await expect(
        service.sign(
          ORG,
          admin('boss') as any,
          {
            requestId: id,
            signature: { url: 'u' },
          } as any,
        ),
      ).rejects.toThrow();
      await expect(
        service.sign(
          ORG,
          admin('hradmin') as any,
          {
            requestId: id,
            signature: { url: 'https://x/sig.png', publicId: 'abc' },
          } as any,
        ),
      ).rejects.toThrow('issuedFile is required to issue this document');
      const signed: any = await service.sign(
        ORG,
        admin('hradmin') as any,
        {
          requestId: id,
          signature: { url: 'https://x/sig.png', publicId: 'abc' },
          issuedFile: FILE,
        } as any,
      );
      expect(signed).toMatchObject({ status: 'completed', dueAt: null });
      expect(signed.issuedAt).not.toBeNull();
      expect(signed.tokens.today).not.toBeNull();
      expect(signed.signatures[0]).toMatchObject({
        status: 'signed',
        signedBy: { userId: 'hradmin' },
        image: { url: 'https://x/sig.png', publicId: 'abc' },
      });
      expect(signed.activity.map((entry: any) => entry.type)).toEqual([
        'sent',
        'accepted',
        'approved',
        'approved',
        'signed',
        'issued',
      ]);
      expect(signed.activity[4].target).toBe('hr');
      expect(signed.issuedLetter).toEqual({
        name: 'Proof of employment.pdf',
        url: FILE.url,
      });
      expect(filed).toEqual([
        {
          id: EMP,
          documents: [
            {
              name: 'Proof of employment',
              uploadedBy: 'hradmin',
              type: 'employerIssuedDocuments',
              uploadDate: expect.any(Date),
              url: FILE.url,
            },
          ],
        },
      ]);
    });

    it('lets only someone who can act on the current step approve', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      await expect(
        service.approve(ORG, admin('money') as any, id),
      ).rejects.toThrow('cannot approve');
      // A manager of someone else's reports does not count.
      assignments.push({ userId: 'other', roleId: 'manager' });
      await expect(
        service.approve(ORG, admin('other') as any, id),
      ).rejects.toThrow();
    });

    it('stops at a decline, leaving later approvers pending', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      const result: any = await service.decline(
        ORG,
        admin('boss') as any,
        id,
        'Not eligible',
        'Not this year',
      );

      expect(result).toMatchObject({
        status: 'declined',
        declineReason: 'Not eligible',
      });
      expect(statuses(result)).toEqual(['declined', 'pending']);
      expect(result.availableActions).toEqual(['view']);
    });

    it('can be queried by the employee, then resent', async () => {
      const { id }: any = await send();

      const queried: any = await service.selfQuery(ORG, ess as any, id, 'Why?');
      expect(queried).toMatchObject({
        status: 'queried',
        employeeStep: { status: 'queried', message: 'Why?' },
      });
      expect(queried.availableActions).toEqual(['view']);

      const resent: any = await service.resend(
        ORG,
        admin('hradmin') as any,
        {
          requestId: id,
          values: [{ key: 'purpose', value: 'Mortgage' }],
        } as any,
      );
      expect(resent).toMatchObject({
        status: 'awaiting_employee',
        employeeStep: { status: 'current' },
        values: [{ key: 'purpose', value: 'Mortgage' }],
      });
      expect(statuses(resent)).toEqual(['pending', 'pending']);
    });

    it('completes at once when the employee accepts and nobody approves', async () => {
      config.routeId = null;
      const { id }: any = await send();

      const result: any = await service.selfAccept(ORG, ess as any, id);

      expect(result.status).toBe('awaiting_signatures');
      expect(result.issuedAt).toBeNull();
    });

    it('completes on the last approval when the template needs no signature', async () => {
      signatories = [];
      config.routeId = null;
      const { id }: any = await send();

      await expect(service.selfAccept(ORG, ess as any, id)).rejects.toThrow(
        'issuedFile is required',
      );
      const result: any = await service.selfAccept(ORG, ess as any, id, FILE);

      expect(result.status).toBe('completed');
      expect(result.signatures).toEqual([]);
      expect(result.issuedAt).not.toBeNull();
    });

    it('keeps the letter off the employee file when the toggle is off, and ignores the file when nothing is issued', async () => {
      storeDocs = false;
      const { id }: any = await send();
      const early: any = await service.selfAccept(ORG, ess as any, id, FILE);
      expect(early.issuedLetter).toBeNull();

      await service.approve(ORG, admin('boss') as any, id, undefined, FILE);
      await service.approve(ORG, admin('money') as any, id, undefined, FILE);
      const done: any = await service.sign(
        ORG,
        admin('hradmin') as any,
        {
          requestId: id,
          signature: { url: 'u' },
          issuedFile: FILE,
        } as any,
      );

      expect(done.issuedLetter.url).toBe(FILE.url);
      expect(filed).toEqual([]);
    });

    it('returns all ten tokens with display names, empty without a template', async () => {
      const result: any = await send();
      expect(result.tokens).toEqual({
        employee_name: 'Ada Obi',
        first_name: 'Ada',
        last_name: 'Obi',
        employee_id: 'FHR-1',
        email: 'sub@x.com',
        job_title: 'Payroll Analyst',
        department: 'Finance',
        employment_type: 'Employee',
        request_id: 'RQ-001',
        today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      });
      expect(result.employee).toMatchObject({
        department: 'Finance',
        jobTitle: 'Payroll Analyst',
      });

      config.documentTemplateId = null;
      const plain: any = await send();
      expect(Object.keys(plain.tokens)).toHaveLength(10);
      expect(Object.values(plain.tokens).every((v) => v === null)).toBe(true);
    });

    it('lets HR Admin approve and sign any step, recording who did it', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      const open: any = await service.retrieve(
        ORG,
        admin('hradmin') as any,
        id,
      );
      expect(open.availableActions).toEqual(
        expect.arrayContaining(['approve', 'decline']),
      );
      const first: any = await service.approve(
        ORG,
        admin('hradmin') as any,
        id,
      );
      expect(first.route.approvers[0]).toMatchObject({
        status: 'approved',
        actedBy: { userId: 'hradmin', roleName: 'hr', onBehalf: true },
      });
      expect(
        first.activity.find((entry: any) => entry.type === 'approved'),
      ).toMatchObject({
        actor: { userId: 'hradmin', roleName: 'hr', onBehalf: true },
        target: first.route.approvers[0].roleName,
      });
      await service.approve(ORG, admin('hradmin') as any, id);
      const signed: any = await service.sign(
        ORG,
        admin('hradmin') as any,
        {
          requestId: id,
          signature: { url: 'u' },
          issuedFile: FILE,
        } as any,
      );
      // 'hr' is the signatory role and HR Admin holds it: not on behalf.
      expect(signed.signatures[0].signedBy).toMatchObject({
        userId: 'hradmin',
        roleName: 'hr',
        onBehalf: false,
      });
      expect(signed.status).toBe('completed');

      // Someone else without the role still cannot.
      const other: any = await send();
      await service.selfAccept(ORG, ess as any, other.id);
      await expect(
        service.approve(ORG, admin('money') as any, other.id),
      ).rejects.toThrow();
    });

    it('shows the role holder as acting for their own role, not on behalf', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      const done: any = await service.approve(ORG, admin('boss') as any, id);

      expect(done.route.approvers[0].actedBy).toMatchObject({
        userId: 'boss',
        roleName: 'manager',
        onBehalf: false,
      });
    });

    it('returns the draft shape from save and from update', async () => {
      const saved: any = await service.saveDraft(
        ORG,
        admin('hradmin') as any,
        {
          requestType: config.type,
          employeeId: EMP,
          values: [{ key: 'purpose', value: 'Visa' }],
        } as any,
      );
      expect(saved).toMatchObject({
        requestType: config.type,
        values: [{ key: 'purpose', value: 'Visa' }],
        employee: { employeeId: EMP },
      });
      const updated: any = await service.updateDraft(
        ORG,
        admin('hradmin') as any,
        {
          draftId: saved.id,
          values: [{ key: 'purpose', value: 'Loan' }],
        } as any,
      );
      expect(updated).toMatchObject({
        id: saved.id,
        values: [{ key: 'purpose', value: 'Loan' }],
      });
    });

    it('lets the employee sign their own signature, in any order', async () => {
      signatories = ['staff', 'hr'];
      config.routeId = null;
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      const own: any = await service.selfRetrieve(ORG, ess as any, id);
      expect(own.availableActions).toContain('sign');
      expect(own.signatures.map((item: any) => item.isEmployee)).toEqual([
        true,
        false,
      ]);
      await service.sign(
        ORG,
        admin('hradmin') as any,
        {
          requestId: id,
          signature: { url: 'u' },
        } as any,
      );
      const done: any = await service.selfSign(
        ORG,
        ess as any,
        {
          requestId: id,
          signature: { url: 'u2' },
          issuedFile: FILE,
        } as any,
      );

      expect(done.status).toBe('completed');
      expect(done.signatures[0].signedBy.userId).toBe(EMP);
    });

    it('lets the raiser withdraw, but only while it is open', async () => {
      const { id }: any = await send();

      await expect(
        service.withdraw(ORG, admin('boss') as any, id, 'admin'),
      ).rejects.toThrow();
      const result: any = await service.withdraw(
        ORG,
        admin('hradmin') as any,
        id,
        'admin',
      );
      expect(result.status).toBe('withdrawn');
      expect(stored.find((r) => r._id === id).employeeStep.status).toBe(
        'pending',
      );
      await expect(
        service.withdraw(ORG, admin('hradmin') as any, id, 'admin'),
      ).rejects.toThrow();
    });
  });

  describe('restricted types', () => {
    beforeEach(() => {
      config.restricted = true;
    });

    it('marks every approver automatically when approvers cannot see it', async () => {
      visibleTo = ['employee'];
      const { id }: any = await send();

      const done: any = await service.selfAccept(ORG, ess as any, id);

      expect(statuses(done)).toEqual(['auto', 'auto']);
      expect(done.status).toBe('awaiting_signatures');
      expect(
        done.activity.filter((e: any) => e.type === 'auto_marked'),
      ).toHaveLength(2);
    });

    it('marks the employee automatically when they cannot see it', async () => {
      visibleTo = ['approvers'];

      const result: any = await send();

      expect(result.employeeStep).toMatchObject({
        status: 'auto',
        autoReason: 'restricted',
      });
      expect(result.status).toBe('in_review');
      expect(statuses(result)).toEqual(['current', 'pending']);
      expect(dispatch).not.toHaveBeenCalledWith(
        expect.objectContaining({ recipientEmails: ['sub@x.com'] }),
      );
    });

    it('hides it from the employee, and from approvers when they are left out', async () => {
      visibleTo = ['approvers'];
      const { id }: any = await send();

      await expect(service.selfRetrieve(ORG, ess as any, id)).rejects.toThrow(
        'Request not found',
      );
      expect(
        (
          await service.selfList(
            ORG,
            ess as any,
            { scope: 'sent_to_me' } as any,
          )
        ).count,
      ).toBe(0);

      visibleTo = ['employee'];
      await expect(
        service.retrieve(ORG, admin('boss') as any, id),
      ).rejects.toThrow('Request not found');
      // HR admins and the raiser always can.
      await expect(
        service.retrieve(ORG, admin('hradmin') as any, id),
      ).resolves.toMatchObject({ id });
    });
  });

  describe('emails', () => {
    const sent = () =>
      email.mock.calls.map(([mail]: any) => `${mail.to}: ${mail.subject}`);
    const raise = async () => {
      config.direction = 'from_employee';
      config.raiserRoleIds = ['staff'];
      config.documentTemplateId = null;
      return (await service.selfSend(
        ORG,
        ess as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Visa' }],
          attachments: [],
        } as any,
      )) as any;
    };

    it('asks each approver in turn, then tells the employee it is approved', async () => {
      const { id } = await raise();
      expect(sent()).toEqual(['boss@x.com: Ada Obi: employment letter']);
      expect(email.mock.calls[0][0].text).toContain('After you: finance');

      email.mockClear();
      await service.approve(ORG, admin('boss') as any, id);
      expect(sent()).toEqual(['money@x.com: Ada Obi: employment letter']);
      expect(email.mock.calls[0][0].text).not.toContain('After you');

      email.mockClear();
      await service.approve(ORG, admin('money') as any, id);
      expect(sent()).toEqual(['sub@x.com: Approved: employment letter']);
      expect(email.mock.calls[0][0].text).toContain(
        'Approved by: boss and money',
      );
    });

    it('waits for the employee before asking an approver', async () => {
      const { id }: any = await send();
      expect(email).not.toHaveBeenCalled();

      await service.selfAccept(ORG, ess as any, id);
      expect(sent()).toEqual([
        'boss@x.com: hradmin: employment letter for Ada Obi',
      ]);
    });

    it('tells the admin who sent it that a signature is still needed', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);
      await service.approve(ORG, admin('boss') as any, id);
      email.mockClear();

      await service.approve(ORG, admin('money') as any, id);

      expect(sent()).toEqual([
        'hradmin@x.com: Approved: employment letter for Ada Obi',
      ]);
      expect(email.mock.calls[0][0].text).toContain(
        'It is waiting to be signed',
      );
    });

    it('gives the reason when it is declined', async () => {
      const { id } = await raise();
      email.mockClear();

      await service.decline(
        ORG,
        admin('boss') as any,
        id,
        'Not eligible',
        'Not this year',
      );

      expect(sent()).toEqual([
        'sub@x.com: About your request: employment letter',
      ]);
      expect(email.mock.calls[0][0].text).toContain('Not this year');
    });

    it('does not tell the person who asked when the policy says never', async () => {
      notifyRequester = 'never';
      const { id } = await raise();
      await service.approve(ORG, admin('boss') as any, id);
      email.mockClear();

      await service.approve(ORG, admin('money') as any, id);

      expect(email).not.toHaveBeenCalled();
    });

    it('sends nothing when the organization turned emails off', async () => {
      emailsOn = false;
      const { id } = await raise();
      await service.approve(ORG, admin('boss') as any, id);
      await service.approve(ORG, admin('money') as any, id);

      expect(email).not.toHaveBeenCalled();
    });

    it('keeps the approval when an email fails', async () => {
      const { id } = await raise();
      email.mockRejectedValue(new Error('down'));

      const result: any = await service.approve(ORG, admin('boss') as any, id);

      expect(statuses(result)).toEqual(['approved', 'current']);
    });
  });

  describe('nudge', () => {
    it('reminds the employee without changing the request', async () => {
      const { id }: any = await send();
      dispatch.mockClear();

      const result: any = await service.nudge(ORG, admin('hradmin') as any, id);

      expect(result.status).toBe('awaiting_employee');
      expect(result.employeeStep.status).toBe('current');
      expect(statuses(result)).toEqual(['pending', 'pending']);
      expect(result.activity.at(-1)).toMatchObject({
        type: 'nudged',
        target: 'Employee',
      });
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch.mock.calls[0][0]).toMatchObject({
        type: 'request_nudged',
        recipientEmails: ['sub@x.com'],
        includeAdmins: false,
      });
      expect(email).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'sub@x.com' }),
      );
    });

    it('reminds whoever can act on the current step', async () => {
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);
      dispatch.mockClear();

      await service.nudge(ORG, admin('hradmin') as any, id);

      expect(dispatch.mock.calls[0][0].recipientUserIds).toEqual(['boss']);
      expect(email).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'boss@x.com',
          subject: expect.stringMatching(/^Still waiting: .+ for /),
          fromName: 'Mavins via Foundation HR',
        }),
      );
    });

    it('sends no email when the organization turned emails off', async () => {
      emailsOn = false;
      const { id }: any = await send();

      await service.nudge(ORG, admin('hradmin') as any, id);

      expect(dispatch).toHaveBeenCalled();
      expect(email).not.toHaveBeenCalled();
    });

    it('is for the raiser, while the request is open', async () => {
      const { id }: any = await send();

      await expect(
        service.nudge(ORG, admin('boss') as any, id),
      ).rejects.toThrow();
      await service.selfQuery(ORG, ess as any, id, 'Why?');
      await expect(
        service.nudge(ORG, admin('hradmin') as any, id),
      ).rejects.toThrow('cannot nudge');
    });
  });

  describe('self-service', () => {
    beforeEach(() => {
      config.direction = 'from_employee';
      config.raiserRoleIds = ['staff'];
      config.documentTemplateId = null;
    });

    it('raises a request that goes straight to review', async () => {
      const result: any = await service.selfSend(
        ORG,
        ess as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Laptop' }],
        } as any,
      );

      expect(result).toMatchObject({
        status: 'in_review',
        employeeStep: null,
        raisedAt: expect.any(String),
        sentAt: null,
      });
      expect(statuses(result)).toEqual(['current', 'pending']);
      expect(result.availableActions).toEqual(['view', 'withdraw']);
      expect(result.activity[0].type).toBe('raised');
    });

    it('lists what the employee raised and what was sent to them', async () => {
      await service.selfSend(
        ORG,
        ess as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Laptop' }],
        } as any,
      );

      expect(await service.selfSummary(ORG, ess as any)).toEqual({
        raised: { total: 1 },
        sentToMe: { total: 0 },
        needsResponse: 0,
      });
      expect(
        (await service.selfList(ORG, ess as any, {} as any)).data[0],
      ).toMatchObject({ status: 'in_review', employeeStep: null });
    });

    it('lets the employee withdraw their own request while it is in review', async () => {
      const { id }: any = await service.selfSend(
        ORG,
        ess as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Laptop' }],
        } as any,
      );

      const result: any = await service.withdraw(ORG, ess as any, id, 'ess');

      expect(result.status).toBe('withdrawn');
    });

    it('refuses a type that HR sends', async () => {
      config.direction = 'to_employee';

      await expect(
        service.selfSend(
          ORG,
          ess as any,
          {
            requestType: config.type,
            values: [{ key: 'purpose', value: 'Laptop' }],
          } as any,
        ),
      ).rejects.toThrow('sent by HR');
    });
  });

  describe('lists', () => {
    it('shows drafts only to the admin who saved them, in "your"', async () => {
      await service.saveDraft(
        ORG,
        admin('hradmin') as any,
        {
          requestType: config.type,
        } as any,
      );

      const own = await service.list(ORG, admin('hradmin') as any, {} as any);
      const other = await service.list(ORG, admin('boss') as any, {} as any);

      expect(own.data[0]).toMatchObject({
        status: 'draft',
        requestNumber: null,
        employee: null,
        availableActions: ['view', 'edit', 'send', 'delete'],
      });
      expect(other.count).toBe(0);
    });

    it('filters by status and search, and finds what needs my approval', async () => {
      const { id }: any = await send();
      await send();
      await service.selfAccept(ORG, ess as any, id);

      const mine = (query: any) =>
        service.list(ORG, admin('hradmin') as any, query);
      expect((await mine({ status: 'in_review' })).count).toBe(1);
      expect((await mine({ search: 'ada' })).count).toBe(2);
      expect((await mine({ search: 'nobody' })).count).toBe(0);
      expect((await mine({ limit: 1 })).data).toHaveLength(1);

      const turn = await service.list(
        ORG,
        admin('boss') as any,
        {
          scope: 'employee',
          myTurn: true,
        } as any,
      );
      // Raised by HR, not by an employee: not in the employee tab.
      expect(turn.count).toBe(0);
      expect(await service.summary(ORG, admin('hradmin') as any)).toEqual({
        your: { total: 2 },
        employee: { total: 0 },
        // HR Admin can act on the in-review request whatever its step.
        approvals: { total: 1, waiting: 1 },
      });
    });

    it("counts a signature that waits on me, and the employee's own", async () => {
      config.routeId = null;
      const { id }: any = await send();
      await service.selfAccept(ORG, ess as any, id);

      const summary: any = await service.summary(ORG, admin('hradmin') as any);
      const turn: any = await service.list(
        ORG,
        admin('hradmin') as any,
        { scope: 'approvals', myTurn: true } as any,
      );
      expect(summary.approvals).toEqual({ total: 1, waiting: 1 });
      expect(turn.data[0].availableActions).toContain('sign');
      expect(turn.data[0].signatures[0].status).toBe('pending');
    });

    it('lists what waits on me or I already acted on, in both directions', async () => {
      const { id }: any = await send();
      const none: any = await service.list(
        ORG,
        admin('boss') as any,
        { scope: 'approvals' } as any,
      );
      expect(none.count).toBe(0);

      await service.selfAccept(ORG, ess as any, id);
      const waiting: any = await service.list(
        ORG,
        admin('boss') as any,
        { scope: 'approvals', myTurn: true } as any,
      );
      expect(waiting.data[0].availableActions).toEqual([
        'view',
        'approve',
        'decline',
      ]);
      expect(
        (await service.summary(ORG, admin('boss') as any)).approvals,
      ).toEqual({ total: 1, waiting: 1 });

      const notReached: any = await service.list(
        ORG,
        admin('money') as any,
        { scope: 'approvals' } as any,
      );
      expect(notReached.count).toBe(0);

      await service.approve(ORG, admin('boss') as any, id);
      const history: any = await service.list(
        ORG,
        admin('boss') as any,
        { scope: 'approvals' } as any,
      );
      const turn: any = await service.list(
        ORG,
        admin('boss') as any,
        { scope: 'approvals', myTurn: true } as any,
      );
      expect(history.count).toBe(1);
      expect(turn.count).toBe(0);
    });

    it('shows employee-raised requests to approvers who can act on them', async () => {
      config.direction = 'from_employee';
      config.raiserRoleIds = ['staff'];
      await service.selfSend(
        ORG,
        ess as any,
        {
          requestType: config.type,
          values: [{ key: 'purpose', value: 'Laptop' }],
        } as any,
      );

      const turn = await service.list(
        ORG,
        admin('boss') as any,
        {
          scope: 'employee',
          myTurn: true,
        } as any,
      );
      const other = await service.list(
        ORG,
        admin('money') as any,
        {
          scope: 'employee',
          myTurn: true,
        } as any,
      );

      expect(turn.data[0].availableActions).toEqual([
        'view',
        'approve',
        'decline',
      ]);
      // Finance is next, not current.
      expect(other.count).toBe(0);
      expect(
        (
          await service.list(
            ORG,
            admin('money') as any,
            { scope: 'employee' } as any,
          )
        ).count,
      ).toBe(1);
    });
  });
});
