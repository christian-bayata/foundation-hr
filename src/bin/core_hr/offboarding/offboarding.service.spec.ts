import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { AppException } from '../../../common/response/app-exception';
import { OffboardingService } from './offboarding.service';
import { ExitChecklistKind, ExitRequestStatus } from './enum/offboarding.enum';
import { EmployeeRequestStatus } from '../request/enum/request.enum';
import { EmployeeRequestStepStatus } from '../request/enum/request.enum';
import { RequestType } from '../../generic/setting/request-management/enum/request-management.enum';
import { TerminationType } from '../request/dto/forms/form-option.enums';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const REQUEST_ID = '64f1b2c3d4e5f678901234ba';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234bb';

const user = { userId: 'usr123', email: 'admin@example.com' };

const settings = {
  offboardingTypes: [
    { id: 'resignation', label: 'Resignation' },
    { id: 'layoff', label: 'Layoff' },
  ],
  exitReasons: [
    { id: 'better_offer', label: 'Better offer' },
    { id: 'retirement', label: 'Retirement' },
  ],
  exitChecklist: [
    { id: 'exit_interview', label: 'Exit interview', description: 'Exit interview', selected: true },
    { id: 'handover', label: 'Handover', description: 'Handover', selected: true },
  ],
};

const documents = {
  employerExitDocuments: [
    { id: 'relieving_letter', name: 'Relieving letter', url: null, fileType: 'pdf', requiresSignature: true },
  ],
  complianceChecklist: [{ id: 'it_clearance', label: 'IT clearance', description: null, selected: true }],
  internalVerifications: [
    { id: 'payroll_cleared', label: 'Payroll cleared', description: null, selected: true },
    { id: 'unused', label: 'Not used', description: null, selected: false },
  ],
  dataRetentionPeriod: 90,
  dataRetentionPeriodLabel: '90 days',
};

const workflowResponse = {
  requestTypes: [
    {
      type: RequestType.EMPLOYEE_TERMINATION,
      label: 'Employee termination',
      workflows: [
        { id: 'wf1', name: 'Exit workflow', isDefault: true, steps: [] },
      ],
    },
  ],
};

const offboardingWorkflow = {
  onboarding: [],
  leave: [],
  offboarding: [
    {
      id: 'sys-exit',
      stepName: 'Exit initiation',
      responsibleParty: 'Admin or employee',
      taskType: null,
      dueDate: null,
      instructions: null,
      attachmentUrls: [],
      completionRequirements: [
        { step: 'Admin or employee initiates the exit', isCompleted: false },
        { step: 'Last working day, exit type and reason are set', isCompleted: false },
      ],
      isSystem: true,
      isCompleted: false,
    },
    {
      id: 'return-laptop',
      stepName: 'Return laptop',
      responsibleParty: 'IT',
      taskType: 'Return equipment',
      dueDate: '3_days_before_last_day',
      instructions: null,
      attachmentUrls: [],
      completionRequirements: [
        { step: 'Laptop returned', isCompleted: false },
        { step: 'Access revoked', isCompleted: false },
      ],
      isSystem: false,
      isCompleted: false,
    },
    {
      id: 'exit-interview',
      stepName: 'Exit interview',
      responsibleParty: 'HR',
      taskType: null,
      dueDate: 'on_exit_initiation',
      instructions: null,
      attachmentUrls: [],
      completionRequirements: [],
      isSystem: false,
      isCompleted: false,
    },
  ],
};

const buildEmployee = (overrides: Record<string, any> = {}) => ({
  _id: EMPLOYEE_ID,
  organizationId: ORG_ID,
  employeeId: EMPLOYEE_ID,
  employeeUniqueId: 'E-0001',
  employeeName: 'John Doe',
  email: 'john.doe@example.com',
  avatarUrl: null,
  jobTitle: 'Engineer',
  departmentCode: 'eng',
  department: 'Engineering',
  ...overrides,
});

const buildRequest = (overrides: Record<string, any> = {}) => ({
  _id: REQUEST_ID,
  id: REQUEST_ID,
  organizationId: ORG_ID,
  requestType: RequestType.EMPLOYEE_TERMINATION,
  employeeId: EMPLOYEE_ID,
  employee: buildEmployee(),
  status: EmployeeRequestStatus.PENDING,
  details: {
    terminationType: TerminationType.RESIGNATION,
    reasonForTermination: 'Better offer',
    terminationDate: '2026-11-30T09:00:00.000Z',
  },
  steps: [{ order: 1, stepId: 'step-1', status: EmployeeRequestStepStatus.PENDING, responsibleParty: 'hr' }],
  workflowId: 'wf1',
  workflowName: 'Exit workflow',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const buildTracking = (overrides: Record<string, any> = {}) => ({
  organizationId: ORG_ID,
  requestId: REQUEST_ID,
  employeeId: EMPLOYEE_ID,
  exitType: { id: 'resignation', label: 'Resignation' },
  exitReason: { id: 'better_offer', label: 'Better offer' },
  exitChecklist: [
    { id: 'exit_interview', label: 'Exit interview', description: null, completed: false, completedAt: null, completedByUserId: null, completedByName: null },
    { id: 'handover', label: 'Handover', description: null, completed: false, completedAt: null, completedByUserId: null, completedByName: null },
  ],
  complianceChecklist: [
    { id: 'it_clearance', label: 'IT clearance', description: null, completed: false, completedAt: null, completedByUserId: null, completedByName: null },
  ],
  employerDocuments: [
    { id: 'relieving_letter', name: 'Relieving letter', url: null, fileType: 'pdf', requiresSignature: true, completed: false, attachmentUrl: null, signed: false, completedAt: null },
  ],
  completedAt: null,
  completedByUserId: null,
  completedByName: null,
  ...overrides,
});

describe('OffboardingService', () => {
  let service: OffboardingService;
  let requestRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let requestService: Record<string, jest.Mock<AnyPromiseFn>>;
  let exitTrackingRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let employeeRepository: Record<string, jest.Mock<AnyPromiseFn>>;
  let settingsService: Record<string, jest.Mock<AnyPromiseFn>>;
  let notificationService: {
    dispatch: jest.Mock<AnyPromiseFn>;
    emailsEnabled: jest.Mock<AnyPromiseFn>;
    companyName: jest.Mock<AnyPromiseFn>;
    emailAllowed: jest.Mock<AnyPromiseFn>;
  };
  let emailService: { emailDispatcher: jest.Mock<AnyPromiseFn> };
  let activityLogService: Record<string, jest.Mock<any>>;
  let departmentRepository: { findByOrganization: jest.Mock<AnyPromiseFn> };

  const mockRepository = () => ({
    findById: jest.fn<AnyPromiseFn>(),
    create: jest.fn<AnyPromiseFn>(),
    findByRequestId: jest.fn<AnyPromiseFn>(),
    findByRequestIds: jest.fn<AnyPromiseFn>(),
    findCompletedRequestIds: jest.fn<AnyPromiseFn>(),
    findRequestIds: jest.fn<AnyPromiseFn>(),
    upsertByRequestId: jest.fn<AnyPromiseFn>(),
    paginatedQuery: jest.fn<AnyPromiseFn>(),
    findAll: jest.fn<AnyPromiseFn>(),
    findByOrganization: jest.fn<AnyPromiseFn>(),
    updateById: jest.fn<AnyPromiseFn>(),
    deleteByRequestId: jest.fn<AnyPromiseFn>(),
  });

  const mockService = () => ({
    getRequest: jest.fn<AnyPromiseFn>(),
    addRequest: jest.fn<AnyPromiseFn>(),
    updateRequest: jest.fn<AnyPromiseFn>(),
    updateRequestStep: jest.fn<AnyPromiseFn>(),
    cancelRequest: jest.fn<AnyPromiseFn>(),
    getRequestForm: jest.fn<AnyPromiseFn>(),
  });

  const mockSettingsService = () => ({
    getOffboardingSettings: jest.fn<AnyPromiseFn>(),
    getOffboardingDocumentsSettings: jest.fn<AnyPromiseFn>(),
    getRequestWorkflows: jest.fn<AnyPromiseFn>(),
    getEmployeeWorkflow: jest.fn<AnyPromiseFn>(),
  });

  beforeEach(() => {
    requestRepository = mockRepository();
    requestService = mockService();
    exitTrackingRepository = mockRepository();
    employeeRepository = mockRepository();
    settingsService = mockSettingsService();
    settingsService.getEmployeeWorkflow.mockResolvedValue(offboardingWorkflow);
    settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
    requestRepository.findAll.mockResolvedValue([]);
    notificationService = {
      dispatch: jest.fn(),
      emailsEnabled: jest.fn<AnyPromiseFn>().mockResolvedValue(true),
      companyName: jest.fn<AnyPromiseFn>().mockResolvedValue('Acme'),
      emailAllowed: jest.fn<AnyPromiseFn>().mockImplementation(
        async (_type: unknown, who: any) => ({
        adminUserIds: who.adminUserIds ?? [],
        employeeIds: who.employeeIds ?? [],
        employeeEmails: who.employeeEmails ?? [],
      }),
      ),
    };
    emailService = { emailDispatcher: jest.fn() };
    activityLogService = {
      record: jest.fn<AnyPromiseFn>().mockResolvedValue(undefined),
      actorOf: jest.fn<AnyPromiseFn>().mockResolvedValue({ userId: 'u1', name: 'Admin' }),
      nameOf: jest.fn<AnyPromiseFn>().mockResolvedValue('Admin Name'),
      employeeSnapshot: jest.fn((e: any) => ({ employeeId: String(e._id) })),
    };
    departmentRepository = { findByOrganization: jest.fn<AnyPromiseFn>() };
    departmentRepository.findByOrganization.mockResolvedValue([]);
    employeeRepository.findByOrganization.mockResolvedValue([]);

    const { OffboardingService: OS } = require('./offboarding.service');
    service = new OS(
      requestRepository as any,
      requestService as any,
      exitTrackingRepository as any,
      employeeRepository as any,
      settingsService as any,
      notificationService as any,
      emailService as any,
      departmentRepository as any,
      activityLogService as any,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getFormOptions', () => {
    it('returns offboarding types, reasons, checklist, documents, workflows and termination types', async () => {
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
      settingsService.getRequestWorkflows.mockResolvedValue(workflowResponse);
      requestService.getRequestForm.mockReturnValue({ fields: [] } as any);

      const result = await service.getFormOptions(ORG_ID);

      expect(result.offboardingTypes).toEqual(settings.offboardingTypes);
      expect(result.exitReasons).toEqual(settings.exitReasons);
      expect(result.exitChecklist).toEqual(settings.exitChecklist);
      expect(result.employerExitDocuments).toEqual(documents.employerExitDocuments);
      expect(result.complianceChecklist).toEqual(documents.complianceChecklist);
      expect(result.terminationTypes).toEqual(Object.values(TerminationType));
      expect(result.defaultWorkflowId).toBe('wf1');
      expect(settingsService.getRequestWorkflows).toHaveBeenCalledWith(ORG_ID, RequestType.EMPLOYEE_TERMINATION);
    });
  });

  describe('getMyOffboardingSettings', () => {
    it('returns only the five employee-facing settings', async () => {
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);

      const result = await service.getMyOffboardingSettings(ORG_ID);

      expect(result).toEqual({
        offboardingTypes: settings.offboardingTypes,
        exitReasons: settings.exitReasons,
        exitChecklist: settings.exitChecklist,
        employerExitDocuments: documents.employerExitDocuments,
        complianceChecklist: documents.complianceChecklist,
      });
    });
  });

  describe('listRequests', () => {
    it('returns paginated exit requests with tracking progress', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.PENDING });
      const tracking = buildTracking();
      requestRepository.paginatedQuery.mockResolvedValue({ items: [request], total: 1 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([tracking]);

      const result = await service.listRequests(ORG_ID, { batch: 1, limit: 10 });

      expect(result.count).toBe(1);
      expect(result.data[0].id).toBe(REQUEST_ID);
      expect(result.data[0].status).toBe(ExitRequestStatus.PENDING);
      expect(result.data[0].exitType).toEqual({ id: 'resignation', label: 'Resignation' });
      expect(exitTrackingRepository.findByRequestIds).toHaveBeenCalledWith(ORG_ID, [REQUEST_ID]);
    });

    it('adds checklist and document summaries with completed and total counts', async () => {
      const tracking = buildTracking({
        exitChecklist: [{ id: 'exit_interview', label: 'Exit interview', completed: true }],
        complianceChecklist: [{ id: 'it_clearance', label: 'IT clearance', completed: false }],
        internalVerifications: [{ id: 'payroll_cleared', label: 'Payroll cleared', completed: false }],
        employerDocuments: [
          { id: 'a', name: 'A', completed: true },
          { id: 'b', name: 'B', completed: true },
          { id: 'c', name: 'C', completed: false },
        ],
      });
      requestRepository.paginatedQuery.mockResolvedValue({ items: [buildRequest()], total: 1 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([tracking]);

      const result = await service.listRequests(ORG_ID, { batch: 1, limit: 10 });

      expect(result!.data[0].checklistSummary).toEqual({
        completed: 1,
        total: 3,
        exitChecklist: { completed: 1, total: 1 },
        complianceChecklist: { completed: 0, total: 1 },
        internalVerifications: { completed: 0, total: 1 },
      });
      expect(result!.data[0].documentsSummary).toEqual({ completed: 2, total: 3 });
      expect(result!.data[0].checklistProgress).toBe(100);
      expect(result!.data[0].documentsProgress).toBe(67);
    });

    it('returns zero counts, not null, for an exit with no tracking', async () => {
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue({ ...documents, internalVerifications: [] });
      requestRepository.paginatedQuery.mockResolvedValue({ items: [buildRequest()], total: 1 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([]);

      const result = await service.listRequests(ORG_ID, { batch: 1, limit: 10 });

      expect(result!.data[0].checklistSummary).toEqual({
        completed: 0,
        total: 0,
        exitChecklist: { completed: 0, total: 0 },
        complianceChecklist: { completed: 0, total: 0 },
        internalVerifications: { completed: 0, total: 0 },
      });
      expect(result!.data[0].documentsSummary).toEqual({ completed: 0, total: 0 });
    });

    it('counts internal verifications from settings for an open exit that predates them', async () => {
      requestRepository.paginatedQuery.mockResolvedValue({ items: [buildRequest()], total: 1 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([buildTracking()]);

      const result = await service.listRequests(ORG_ID, { batch: 1, limit: 10 });

      expect(result!.data[0].checklistSummary.internalVerifications).toEqual({ completed: 0, total: 1 });
    });

    it('filters completed exits by completed request ids', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const completedTracking = buildTracking({ completedAt: new Date() });
      requestRepository.paginatedQuery.mockResolvedValue({ items: [request], total: 1 });
      exitTrackingRepository.findCompletedRequestIds.mockResolvedValue([REQUEST_ID]);
      exitTrackingRepository.findByRequestIds.mockResolvedValue([completedTracking]);

      const result = await service.listRequests(ORG_ID, { batch: 1, limit: 10, status: ExitRequestStatus.COMPLETED });

      expect(result.count).toBe(1);
      expect(result.data[0].status).toBe(ExitRequestStatus.COMPLETED);
      expect(exitTrackingRepository.findCompletedRequestIds).toHaveBeenCalledWith(ORG_ID);
    });
  });

  describe('retrieveRequest', () => {
    it('returns detail view from existing completed tracking', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const completedTracking = buildTracking({ completedAt: new Date(), exitChecklist: [{ id: 'exit_interview', label: 'Exit interview', completed: true }] });
      requestService.getRequest.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(completedTracking);

      const result = await service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID });

      expect(result.status).toBe(ExitRequestStatus.COMPLETED);
      expect(result.canComplete).toBe(false);
      expect(result.exitChecklist[0].completed).toBe(true);
    });

    it('builds default tracking when none exists', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.PENDING, details: {} });
      requestService.getRequest.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(null);
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);

      const result = await service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID });

      expect(result.status).toBe(ExitRequestStatus.PENDING);
      expect(result.exitChecklist.length).toBe(2);
      expect(result.employerDocuments.length).toBe(1);
    });

    it('throws 404 when request not found', async () => {
      requestService.getRequest.mockRejectedValue(new AppException('Exit request not found', 404));

      await expect(service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID })).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('internal verifications and employer documents', () => {
    it('copies the selected internal verifications onto a new exit', async () => {
      employeeRepository.findById.mockResolvedValue(buildEmployee());
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      requestService.addRequest.mockResolvedValue(buildRequest({ createdBy: { name: 'Ada Admin' } }));
      exitTrackingRepository.create.mockImplementation(async (data: any) => data);

      const result = await service.initiateRequest(ORG_ID, user, {
        employeeId: EMPLOYEE_ID,
        offboardingTypeId: 'resignation',
        exitReasonId: 'better_offer',
        lastWorkingDay: '2026-11-30T09:00:00.000Z',
      });

      const created = exitTrackingRepository.create.mock.calls[0][0] as any;
      expect(created.internalVerifications.map((item: any) => item.id)).toEqual(['payroll_cleared']);
      expect(result!.internalVerifications).toEqual([
        expect.objectContaining({ id: 'payroll_cleared', label: 'Payroll cleared', completed: false }),
      ]);
      expect(result!.internalVerificationProgress).toBe(0);
    });

    it('shows internal verifications on an open exit that predates them', async () => {
      requestService.getRequest.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());

      const result = await service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID });

      expect(result!.internalVerifications).toEqual([
        expect.objectContaining({ id: 'payroll_cleared', completed: false }),
      ]);
    });

    it('does not add internal verifications to a completed exit', async () => {
      requestService.getRequest.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking({ completedAt: new Date() }));

      const result = await service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID });

      expect(result!.internalVerifications).toEqual([]);
    });

    it('fills an employer document URL from settings when the exit has none', async () => {
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue({
        ...documents,
        employerExitDocuments: [
          { id: 'relieving_letter', name: 'Relieving letter', url: 'https://files.example.com/relieving.pdf', fileType: 'pdf', requiresSignature: true },
        ],
      });
      requestService.getRequest.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());

      const result = await service.retrieveRequest(ORG_ID, { requestId: REQUEST_ID });

      expect(result!.employerDocuments[0].url).toBe('https://files.example.com/relieving.pdf');
    });

    it('lets an admin tick an internal verification', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());
      exitTrackingRepository.upsertByRequestId.mockImplementation(
        async (_org: string, _id: string, data: any) => buildTracking(data),
      );
      requestService.getRequest.mockResolvedValue(buildRequest());

      const result = await service.updateChecklist(ORG_ID, user as any, {
        requestId: REQUEST_ID,
        kind: ExitChecklistKind.INTERNAL_VERIFICATION,
        itemId: 'payroll_cleared',
        completed: true,
      });

      const saved = exitTrackingRepository.upsertByRequestId.mock.calls[0][2] as any;
      expect(saved.internalVerifications[0]).toMatchObject({ id: 'payroll_cleared', completed: true });
      expect(result!.internalVerificationProgress).toBe(100);
    });

    it('will not complete an exit with an open internal verification', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));
      exitTrackingRepository.findByRequestId.mockResolvedValue(
        buildTracking({
          exitChecklist: [],
          complianceChecklist: [],
          employerDocuments: [],
          internalVerifications: [{ id: 'payroll_cleared', label: 'Payroll cleared', completed: false }],
        }),
      );

      await expect(
        service.completeRequest(ORG_ID, user as any, { requestId: REQUEST_ID }),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('updateYourDocument', () => {
    const employeeUser = { userId: 'usr1', email: 'john.doe@example.com', employeeId: EMPLOYEE_ID, organizationId: ORG_ID } as any;

    it('lets the employee sign and upload a document on their own exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());
      exitTrackingRepository.upsertByRequestId.mockImplementation(
        async (_org: string, _id: string, data: any) => buildTracking(data),
      );
      requestService.getRequest.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));

      await service.updateYourDocument(ORG_ID, employeeUser, {
        requestId: REQUEST_ID,
        documentId: 'relieving_letter',
        attachmentUrl: 'https://files.example.com/signed.pdf',
        signed: true,
        completed: true,
      });

      const saved = exitTrackingRepository.upsertByRequestId.mock.calls[0][2] as any;
      expect(saved.employerDocuments[0]).toMatchObject({
        id: 'relieving_letter',
        attachmentUrl: 'https://files.example.com/signed.pdf',
        signed: true,
        completed: true,
      });
    });

    it('throws 404 for another employee\'s exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ employeeId: 'other-employee' }));

      await expect(
        service.updateYourDocument(ORG_ID, employeeUser, { requestId: REQUEST_ID, documentId: 'relieving_letter', signed: true }),
      ).rejects.toMatchObject({ status: 404 });
      expect(exitTrackingRepository.upsertByRequestId).not.toHaveBeenCalled();
    });

    it('throws 400 for a cancelled exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.CANCELLED }));

      await expect(
        service.updateYourDocument(ORG_ID, employeeUser, { requestId: REQUEST_ID, documentId: 'relieving_letter', signed: true }),
      ).rejects.toMatchObject({ status: 400 });
      expect(exitTrackingRepository.upsertByRequestId).not.toHaveBeenCalled();
    });

    it('throws 400 when the user has no employee record', async () => {
      await expect(
        service.updateYourDocument(ORG_ID, { userId: 'usr1', email: 'a@b.c' } as any, { requestId: REQUEST_ID, documentId: 'relieving_letter' }),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('listYourRequests', () => {
    const employeeUser = { userId: 'usr1', email: 'john.doe@example.com', employeeId: EMPLOYEE_ID, organizationId: ORG_ID } as any;

    it('lists only the signed-in employee\'s exits, ignoring any employeeId sent', async () => {
      requestRepository.paginatedQuery.mockResolvedValue({ items: [buildRequest()], total: 1 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([buildTracking()]);

      const result = await service.listYourRequests(ORG_ID, employeeUser, { batch: 2, limit: 5, employeeId: 'someone-else' } as any);

      expect(result!.count).toBe(1);
      const [where, , batch, limit] = requestRepository.paginatedQuery.mock.calls[0];
      expect((where as any).$and).toContainEqual({ employeeId: EMPLOYEE_ID });
      expect((where as any).$and).not.toContainEqual({ employeeId: 'someone-else' });
      expect(batch).toBe(2);
      expect(limit).toBe(5);
    });

    it('applies search, off-boarding type, status and requested-date filters', async () => {
      requestRepository.paginatedQuery.mockResolvedValue({ items: [], total: 0 });
      exitTrackingRepository.findByRequestIds.mockResolvedValue([]);
      exitTrackingRepository.findRequestIds
        .mockResolvedValueOnce(['type-match'])
        .mockResolvedValueOnce(['label-match']);

      await service.listYourRequests(ORG_ID, employeeUser, {
        search: 'offer',
        offboardingTypeId: 'resignation',
        status: ExitRequestStatus.PENDING,
        requestedFrom: '2026-12-01T00:00:00.000+01:00',
        requestedTo: '2026-12-31T23:59:59.999+01:00',
      });

      expect(exitTrackingRepository.findRequestIds).toHaveBeenNthCalledWith(1, ORG_ID, { 'exitType.id': 'resignation' });
      const conditions = (requestRepository.paginatedQuery.mock.calls[0][0] as any).$and;
      expect(conditions).toContainEqual({ employeeId: EMPLOYEE_ID });
      expect(conditions).toContainEqual({ _id: { $in: ['type-match'] } });
      expect(conditions).toContainEqual({ status: EmployeeRequestStatus.PENDING });
      expect(conditions).toContainEqual({
        createdAt: {
          $gte: new Date('2026-11-30T23:00:00.000Z'),
          $lte: new Date('2026-12-31T22:59:59.999Z'),
        },
      });
      const search = conditions.find((c: any) => c.$or);
      expect(search.$or).toContainEqual({ 'details.reasonForTermination': { $regex: 'offer', $options: 'i' } });
      expect(search.$or).toContainEqual({ _id: { $in: ['label-match'] } });
    });

    it('throws 400 when requestedFrom is after requestedTo', async () => {
      await expect(
        service.listYourRequests(ORG_ID, employeeUser, {
          requestedFrom: '2026-12-31T00:00:00.000Z',
          requestedTo: '2026-12-01T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(requestRepository.paginatedQuery).not.toHaveBeenCalled();
    });

    it('throws 400 when the user has no employee record', async () => {
      await expect(
        service.listYourRequests(ORG_ID, { userId: 'usr1', email: 'a@b.c' } as any, {}),
      ).rejects.toMatchObject({ status: 400 });
      expect(requestRepository.paginatedQuery).not.toHaveBeenCalled();
    });
  });

  describe('retrieveYourRequest', () => {
    const employeeUser = { userId: 'usr1', email: 'john.doe@example.com', employeeId: EMPLOYEE_ID, organizationId: ORG_ID } as any;

    it('returns the detail view of the employee\'s own exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      requestService.getRequest.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());

      const result = await service.retrieveYourRequest(ORG_ID, employeeUser, { requestId: REQUEST_ID });

      expect(result!.status).toBe(ExitRequestStatus.PENDING);
      expect(requestService.getRequest).toHaveBeenCalledWith(ORG_ID, REQUEST_ID);
    });

    it('throws 404 for another employee\'s exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ employeeId: 'other-employee' }));

      await expect(
        service.retrieveYourRequest(ORG_ID, employeeUser, { requestId: REQUEST_ID }),
      ).rejects.toMatchObject({ status: 404 });
      expect(requestService.getRequest).not.toHaveBeenCalled();
    });

    it('throws 400 when the user has no employee record', async () => {
      await expect(
        service.retrieveYourRequest(ORG_ID, { userId: 'usr1', email: 'a@b.c' } as any, { requestId: REQUEST_ID }),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('initiateRequest', () => {
    const dto = {
      employeeId: EMPLOYEE_ID,
      offboardingTypeId: 'resignation',
      exitReasonId: 'better_offer',
      lastWorkingDay: '2026-11-30T09:00:00.000Z',
    };

    it('initiates an exit request and creates tracking', async () => {
      employeeRepository.findById.mockResolvedValue(buildEmployee({ organizationId: ORG_ID }));
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
      const createdRequest = buildRequest({ status: EmployeeRequestStatus.PENDING });
      requestService.addRequest.mockResolvedValue(createdRequest);
      const createdTracking = buildTracking({ exitType: { id: 'resignation', label: 'Resignation' } });
      exitTrackingRepository.create.mockResolvedValue(createdTracking);

      const result = await service.initiateRequest(ORG_ID, user, dto);

      expect(requestService.addRequest).toHaveBeenCalledWith(
        ORG_ID,
        user,
        expect.objectContaining({
          requestType: RequestType.EMPLOYEE_TERMINATION,
          employeeId: EMPLOYEE_ID,
          terminationType: TerminationType.RESIGNATION,
          reasonForTermination: 'Better offer',
          terminationDate: '2026-11-30T09:00:00.000Z',
          endDate: '2026-11-30T09:00:00.000Z',
          effectiveDate: '2026-11-30T09:00:00.000Z',
        }),
        { approvalOptional: true },
      );
      expect(exitTrackingRepository.create).toHaveBeenCalledWith(expect.objectContaining({
        requestId: String(createdRequest._id),
        exitType: { id: 'resignation', label: 'Resignation' },
        exitReason: { id: 'better_offer', label: 'Better offer' },
      }));
      expect(result.exitType).toEqual({ id: 'resignation', label: 'Resignation' });
    });

    it('throws 404 for unknown offboarding type', async () => {
      employeeRepository.findById.mockResolvedValue(buildEmployee({ organizationId: ORG_ID }));
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);

      await expect(service.initiateRequest(ORG_ID, user, { ...dto, offboardingTypeId: 'unknown' })).rejects.toBeInstanceOf(AppException);
    });

    it('throws 404 for unknown exit reason', async () => {
      employeeRepository.findById.mockResolvedValue(buildEmployee({ organizationId: ORG_ID }));
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);

      await expect(service.initiateRequest(ORG_ID, user, { ...dto, exitReasonId: 'unknown' })).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('exit workflow', () => {
    const adminDto = {
      employeeId: EMPLOYEE_ID,
      offboardingTypeId: 'resignation',
      exitReasonId: 'better_offer',
      lastWorkingDay: '2026-11-30T09:00:00.000Z',
    };

    const arrangeStart = () => {
      employeeRepository.findById.mockResolvedValue(
        buildEmployee({ firstName: 'John', lastName: 'Doe' }),
      );
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
      requestService.addRequest.mockResolvedValue(
        buildRequest({ createdBy: { name: 'Ada Admin' } }),
      );
      exitTrackingRepository.create.mockImplementation(async (data: any) => data);
    };

    it('copies the off-boarding workflow onto the exit with Exit initiation complete', async () => {
      arrangeStart();

      const result = await service.initiateRequest(ORG_ID, user, adminDto);

      const created = exitTrackingRepository.create.mock.calls[0][0] as any;
      expect(created.initiatedBy).toBe('admin');
      expect(created.initiator).toEqual({ id: 'usr123', name: 'Ada Admin' });
      expect(created.initiatedAt).toBeInstanceOf(Date);

      const [exitInitiation, returnLaptop, exitInterview] = created.workflowSteps;
      expect(exitInitiation).toMatchObject({ stepId: 'sys-exit', isSystem: true, isCompleted: true });
      expect(exitInitiation.completionRequirements.every((r: any) => r.isCompleted)).toBe(true);
      expect(returnLaptop).toMatchObject({ stepId: 'return-laptop', isCompleted: false, taskType: 'Return equipment' });
      expect(returnLaptop.startedAt).toEqual(created.initiatedAt);
      expect(returnLaptop.completionRequirements.every((r: any) => !r.isCompleted)).toBe(true);
      expect(exitInterview.startedAt).toBeNull();

      expect(result.initiatedBy).toBe('admin');
      expect(result.workflow.progress).toBe(33);
      expect(result.workflow.currentStepId).toBe('return-laptop');
      expect(result.workflow.steps[1]).toMatchObject({
        id: 'return-laptop',
        dueDate: '3_days_before_last_day',
        resolvedDueDate: '2026-11-27T09:00:00.000Z',
        isLocked: false,
      });
      expect(result.workflow.steps[2].isLocked).toBe(true);
      expect(result.workflow.steps[2].dueDate).toBe('on_exit_initiation');
      expect(result.workflow.steps[2].resolvedDueDate).toBe(
        (created.initiatedAt as Date).toISOString(),
      );
    });

    it('lets an employee start their own exit by resigning', async () => {
      arrangeStart();
      const employeeUser = { userId: 'usr-emp', email: 'john.doe@example.com', employeeId: EMPLOYEE_ID };

      const result = await service.resign(ORG_ID, employeeUser, {
        offboardingTypeId: 'resignation',
        exitReasonId: 'better_offer',
        lastWorkingDay: '2026-11-30T09:00:00.000Z',
      });

      expect(requestService.addRequest).toHaveBeenCalledWith(
        ORG_ID,
        employeeUser,
        expect.objectContaining({ employeeId: EMPLOYEE_ID, terminationDate: '2026-11-30T09:00:00.000Z' }),
        { approvalOptional: true },
      );
      const created = exitTrackingRepository.create.mock.calls[0][0] as any;
      expect(created.initiatedBy).toBe('employee');
      expect(created.initiator).toEqual({ id: EMPLOYEE_ID, name: 'John Doe' });
      expect(created.workflowSteps[0].isCompleted).toBe(true);
      expect(result.initiator).toEqual({ id: EMPLOYEE_ID, name: 'John Doe' });
    });

    it('rejects a resignation from a user with no employee record', async () => {
      await expect(
        service.resign(ORG_ID, user, {
          offboardingTypeId: 'resignation',
          exitReasonId: 'better_offer',
          lastWorkingDay: '2026-11-30T09:00:00.000Z',
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(requestService.addRequest).not.toHaveBeenCalled();
    });

    it('rejects a second exit while one is in progress', async () => {
      arrangeStart();
      requestRepository.findAll.mockResolvedValue([buildRequest()]);
      exitTrackingRepository.findByRequestIds.mockResolvedValue([buildTracking()]);

      await expect(service.initiateRequest(ORG_ID, user, adminDto)).rejects.toMatchObject({ status: 409 });
      expect(requestService.addRequest).not.toHaveBeenCalled();
    });

    const trackingWithWorkflow = () =>
      buildTracking({
        initiatedBy: 'admin',
        initiator: { id: 'usr123', name: 'Ada Admin' },
        initiatedAt: new Date('2026-11-01T09:00:00Z'),
        workflowSteps: [
          {
            stepId: 'sys-exit', stepName: 'Exit initiation', isSystem: true, isCompleted: true,
            startedAt: new Date(), completedAt: new Date(),
            completionRequirements: [{ step: 'Admin or employee initiates the exit', isCompleted: true, completedAt: new Date() }],
          },
          {
            stepId: 'return-laptop', stepName: 'Return laptop', isSystem: false, isCompleted: false,
            dueDate: '3_days_before_last_day', startedAt: new Date(), completedAt: null,
            completionRequirements: [
              { step: 'Laptop returned', isCompleted: false, completedAt: null },
              { step: 'Access revoked', isCompleted: false, completedAt: null },
            ],
          },
          {
            stepId: 'exit-interview', stepName: 'Exit interview', isSystem: false, isCompleted: false,
            startedAt: null, completedAt: null, completionRequirements: [],
          },
        ],
      });

    it('completes a custom step once all of its tasks are done and starts the next', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(trackingWithWorkflow());
      requestService.getRequest.mockResolvedValue(buildRequest());

      await service.updateWorkflowStep(ORG_ID, user, {
        requestId: REQUEST_ID,
        workflowStepId: 'return-laptop',
        completionRequirements: [
          { step: 'Laptop returned', isCompleted: true },
          { step: 'Access revoked', isCompleted: true },
        ],
      });

      const saved = exitTrackingRepository.upsertByRequestId.mock.calls[0][2] as any;
      expect(saved.workflowSteps[1]).toMatchObject({ isCompleted: true, completedByUserId: 'usr123' });
      expect(saved.workflowSteps[1].completedAt).toBeInstanceOf(Date);
      expect(saved.workflowSteps[2].startedAt).toBeInstanceOf(Date);
    });

    it('keeps tasks that were not sent as they were', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(trackingWithWorkflow());
      requestService.getRequest.mockResolvedValue(buildRequest());

      await service.updateWorkflowStep(ORG_ID, user, {
        requestId: REQUEST_ID,
        workflowStepId: 'return-laptop',
        completionRequirements: [{ step: 'Access revoked', isCompleted: true }],
      });

      const saved = exitTrackingRepository.upsertByRequestId.mock.calls[0][2] as any;
      expect(saved.workflowSteps[1].isCompleted).toBe(false);
      expect(saved.workflowSteps[1].completionRequirements.map((r: any) => [r.step, r.isCompleted])).toEqual([
        ['Laptop returned', false],
        ['Access revoked', true],
      ]);
    });

    it('does not allow Exit initiation to be changed', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(trackingWithWorkflow());

      await expect(
        service.updateWorkflowStep(ORG_ID, user, { requestId: REQUEST_ID, workflowStepId: 'sys-exit', isCompleted: false }),
      ).rejects.toMatchObject({ status: 403 });
      expect(exitTrackingRepository.upsertByRequestId).not.toHaveBeenCalled();
    });

    it('does not start custom steps before Exit initiation is complete', async () => {
      const tracking = trackingWithWorkflow();
      tracking.workflowSteps[0].isCompleted = false;
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(tracking);

      await expect(
        service.updateWorkflowStep(ORG_ID, user, { requestId: REQUEST_ID, workflowStepId: 'return-laptop', isCompleted: true }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('returns 404 for an unknown workflow step or task', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest());
      exitTrackingRepository.findByRequestId.mockResolvedValue(trackingWithWorkflow());

      await expect(
        service.updateWorkflowStep(ORG_ID, user, { requestId: REQUEST_ID, workflowStepId: 'nope', isCompleted: true }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        service.updateWorkflowStep(ORG_ID, user, {
          requestId: REQUEST_ID,
          workflowStepId: 'return-laptop',
          completionRequirements: [{ step: 'Not a task', isCompleted: true }],
        }),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('rejects workflow updates on a completed exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));
      exitTrackingRepository.findByRequestId.mockResolvedValue({ ...trackingWithWorkflow(), completedAt: new Date() });

      await expect(
        service.updateWorkflowStep(ORG_ID, user, { requestId: REQUEST_ID, workflowStepId: 'return-laptop', isCompleted: true }),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('updateRequest', () => {
    it('updates last working day on a pending request', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.PENDING });
      requestRepository.findById.mockResolvedValue(request);
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
      requestService.updateRequest.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());
      requestService.getRequest.mockResolvedValue(request);

      const result = await service.updateRequest(ORG_ID, { requestId: REQUEST_ID, lastWorkingDay: '2026-12-15T10:30:00+01:00' });

      expect(requestService.updateRequest).toHaveBeenCalledWith(
        ORG_ID,
        REQUEST_ID,
        {
          details: { terminationDate: '2026-12-15T09:30:00.000Z' },
          effectiveDate: '2026-12-15T09:30:00.000Z',
          endDate: '2026-12-15T09:30:00.000Z',
        },
        { allowWithoutApproval: true },
      );
      expect(result.status).toBe(ExitRequestStatus.PENDING);
    });

    it('updates an exit that was approved on creation because it had no approval workflow', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED, steps: [] });
      requestRepository.findById.mockResolvedValue(request);
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);
      requestService.updateRequest.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking());
      requestService.getRequest.mockResolvedValue(request);

      await service.updateRequest(ORG_ID, { requestId: REQUEST_ID, lastWorkingDay: '2026-12-15T09:30:00.000Z' });

      expect(requestService.updateRequest).toHaveBeenCalled();
    });

    it('does not update a completed exit', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED, steps: [] }));
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking({ completedAt: new Date() }));

      await expect(
        service.updateRequest(ORG_ID, { requestId: REQUEST_ID, lastWorkingDay: '2026-12-15T09:30:00.000Z' }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('still blocks updates to an exit approved through an approval workflow', async () => {
      requestRepository.findById.mockResolvedValue(buildRequest({ status: EmployeeRequestStatus.APPROVED }));

      await expect(
        service.updateRequest(ORG_ID, { requestId: REQUEST_ID, lastWorkingDay: '2026-12-15T09:30:00.000Z' }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it('throws 404 for unknown offboarding type', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.PENDING });
      requestRepository.findById.mockResolvedValue(request);
      settingsService.getOffboardingSettings.mockResolvedValue(settings);
      settingsService.getOffboardingDocumentsSettings.mockResolvedValue(documents);

      await expect(service.updateRequest(ORG_ID, { requestId: REQUEST_ID, offboardingTypeId: 'unknown' })).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('cancelRequest', () => {
    const stages: [string, Record<string, any>, Record<string, any>][] = [
      ['awaiting approval', { status: EmployeeRequestStatus.PENDING }, {}],
      ['approved, mid-workflow and mid-checklist', { status: EmployeeRequestStatus.APPROVED, steps: [] }, {
        exitChecklist: [{ id: 'exit_interview', label: 'Exit interview', completed: true }, { id: 'handover', label: 'Handover', completed: false }],
        workflowSteps: [{ stepId: 'return-laptop', stepName: 'Return laptop', isCompleted: false, completionRequirements: [] }],
      }],
    ];

    it.each(stages)('cancels an exit that is %s', async (_label, requestOverrides, trackingOverrides) => {
      const request = buildRequest(requestOverrides);
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking(trackingOverrides));
      requestService.cancelRequest.mockResolvedValue({});
      requestService.getRequest.mockResolvedValue({ ...request, status: EmployeeRequestStatus.CANCELLED });

      const result = await service.cancelRequest(ORG_ID, { requestId: REQUEST_ID, reason: 'Changed mind' });

      expect(requestService.cancelRequest).toHaveBeenCalledWith(
        ORG_ID,
        REQUEST_ID,
        { reason: 'Changed mind' },
        { allowApproved: true },
      );
      expect(result!.status).toBe(ExitRequestStatus.CANCELLED);
      expect(result!.canCancel).toBe(false);
    });

    it.each([
      ['already cancelled', { status: EmployeeRequestStatus.CANCELLED }, {}],
      ['rejected', { status: EmployeeRequestStatus.REJECTED }, {}],
      ['completed', { status: EmployeeRequestStatus.APPROVED }, { completedAt: new Date() }],
    ])('throws 400 for an exit that is %s', async (_label, requestOverrides, trackingOverrides) => {
      requestRepository.findById.mockResolvedValue(buildRequest(requestOverrides));
      exitTrackingRepository.findByRequestId.mockResolvedValue(buildTracking(trackingOverrides));

      await expect(
        service.cancelRequest(ORG_ID, { requestId: REQUEST_ID }),
      ).rejects.toMatchObject({ status: 400 });
      expect(requestService.cancelRequest).not.toHaveBeenCalled();
    });
  });

  describe('updateChecklist', () => {
    it('marks an exit checklist item complete', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const tracking = buildTracking();
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(tracking);
      const updatedTracking = buildTracking({ exitChecklist: [{ id: 'exit_interview', label: 'Exit interview', completed: true }] });
      exitTrackingRepository.upsertByRequestId.mockResolvedValue(updatedTracking);
      requestService.getRequest.mockResolvedValue(request);

      const result = await service.updateChecklist(ORG_ID, user, { requestId: REQUEST_ID, kind: ExitChecklistKind.EXIT, itemId: 'exit_interview', completed: true });

      expect(exitTrackingRepository.upsertByRequestId).toHaveBeenCalledWith(ORG_ID, REQUEST_ID, {
        exitChecklist: expect.arrayContaining([expect.objectContaining({ id: 'exit_interview', completed: true })]),
      });
      expect(result.exitChecklist[0].completed).toBe(true);
    });

    it('throws 404 for unknown checklist item', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const tracking = buildTracking();
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(tracking);

      await expect(service.updateChecklist(ORG_ID, user, { requestId: REQUEST_ID, kind: ExitChecklistKind.EXIT, itemId: 'unknown', completed: true })).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('updateDocument', () => {
    it('marks an employer exit document complete and signed', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const tracking = buildTracking();
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(tracking);
      const updatedTracking = buildTracking({
        employerDocuments: [{ id: 'relieving_letter', name: 'Relieving letter', requiresSignature: true, completed: true, signed: true, completedAt: new Date() }],
      });
      exitTrackingRepository.upsertByRequestId.mockResolvedValue(updatedTracking);
      requestService.getRequest.mockResolvedValue(request);

      const result = await service.updateDocument(ORG_ID, { requestId: REQUEST_ID, documentId: 'relieving_letter', completed: true, signed: true });

      expect(result.employerDocuments[0].completed).toBe(true);
      expect(result.employerDocuments[0].signed).toBe(true);
    });
  });

  describe('completeRequest', () => {
    it('completes an approved exit request and terminates the employee', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const readyTracking = buildTracking({
        exitChecklist: [{ id: 'exit_interview', label: 'Exit interview', completed: true }],
        complianceChecklist: [{ id: 'it_clearance', label: 'IT clearance', completed: true }],
        internalVerifications: [{ id: 'payroll_cleared', label: 'Payroll cleared', completed: true }],
        employerDocuments: [{ id: 'relieving_letter', name: 'Relieving letter', requiresSignature: true, completed: true, signed: true }],
      });
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId
        .mockResolvedValueOnce(readyTracking)
        .mockResolvedValue({ ...readyTracking, completedAt: new Date() });
      exitTrackingRepository.upsertByRequestId.mockResolvedValue(buildTracking({ completedAt: new Date() }));
      employeeRepository.findById.mockResolvedValue(buildEmployee({ organizationId: ORG_ID }));
      employeeRepository.updateById.mockResolvedValue(buildEmployee({ organizationId: ORG_ID }));
      requestService.getRequest.mockResolvedValue(request);

      const result = await service.completeRequest(ORG_ID, user, { requestId: REQUEST_ID });

      expect(employeeRepository.updateById).toHaveBeenCalledWith(EMPLOYEE_ID, { status: 'terminated', refreshTokens: [] });
      expect(result.status).toBe(ExitRequestStatus.COMPLETED);
    });

    it('rejects completion when not approved', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.PENDING });
      requestRepository.findById.mockResolvedValue(request);

      await expect(service.completeRequest(ORG_ID, user, { requestId: REQUEST_ID })).rejects.toBeInstanceOf(AppException);
    });

    it('rejects completion when checklist is incomplete', async () => {
      const request = buildRequest({ status: EmployeeRequestStatus.APPROVED });
      const incompleteTracking = buildTracking();
      requestRepository.findById.mockResolvedValue(request);
      exitTrackingRepository.findByRequestId.mockResolvedValue(incompleteTracking);

      await expect(service.completeRequest(ORG_ID, user, { requestId: REQUEST_ID })).rejects.toBeInstanceOf(AppException);
    });
  });

  describe('getSummary', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86400000);
    const inDays = (days: number) =>
      new Date(Date.now() + days * 86400000).toISOString();

    beforeEach(() => {
      employeeRepository.findByOrganization.mockResolvedValue([
        { status: 'active', departmentCode: 'eng' },
        { status: 'active', departmentCode: 'eng' },
        { status: 'active', departmentCode: 'ops' },
        { status: 'terminated', departmentCode: 'eng' },
        { status: 'draft', departmentCode: 'eng' },
      ]);
      departmentRepository.findByOrganization.mockResolvedValue([
        { code: 'eng', name: 'Engineering' },
        { code: 'ops', name: 'Operations' },
      ]);
    });

    const seed = () => {
      requestRepository.findAll.mockResolvedValue([
        buildRequest({ status: EmployeeRequestStatus.PENDING, createdAt: daysAgo(2), details: { terminationDate: inDays(10) } }),
        buildRequest({ _id: 'req2', status: EmployeeRequestStatus.APPROVED, createdAt: daysAgo(3) }),
        buildRequest({ _id: 'req3', status: EmployeeRequestStatus.CANCELLED, createdAt: daysAgo(1) }),
        buildRequest({ _id: 'req4', status: EmployeeRequestStatus.PENDING, createdAt: daysAgo(20), employee: buildEmployee({ departmentCode: 'ops' }) }),
        buildRequest({ _id: 'req5', status: EmployeeRequestStatus.PENDING, createdAt: daysAgo(400) }),
      ]);
      exitTrackingRepository.findByRequestIds.mockResolvedValue([
        buildTracking({ requestId: REQUEST_ID }),
        buildTracking({ requestId: 'req2', completedAt: daysAgo(1) }),
        buildTracking({ requestId: 'req3' }),
        buildTracking({ requestId: 'req4', exitType: { id: 'dismissal', label: 'Dismissal' }, exitReason: { id: 'misconduct', label: 'Misconduct' } }),
        buildTracking({ requestId: 'req5' }),
      ]);
    };

    it('defaults to 12 months by month and adds attrition, chart and totals', async () => {
      seed();
      settingsService.getOffboardingSettings.mockResolvedValue({
        offboardingTypes: [
          { id: 'resignation', label: 'Resignation' },
          { id: 'dismissal', label: 'Dismissal' },
          { id: 'retirement', label: 'Retirement' },
        ],
        exitReasons: [],
        exitChecklist: [],
      });

      const result = await service.getSummary(ORG_ID, {});

      expect(result.duration).toBe('12_months');
      expect(result.period.groupBy).toBe('month');
      // The cancelled request is counted on its own, but not in total.
      expect(result.total).toBe(3);
      expect(result.pending).toBe(2);
      expect(result.completed).toBe(1);
      expect(result.cancelled).toBe(1);
      // 1 exit completed in the period / 4 non-draft employees.
      expect(result.attritionRate).toBe(25);

      expect(result.chart).toHaveLength(12);
      expect(result.chart[0]).toEqual({
        date: expect.any(String),
        total: 0,
        exitTypes: { resignation: 0, dismissal: 0, retirement: 0 },
      });
      expect(result.chart.reduce((sum: number, p: any) => sum + p.total, 0)).toBe(result.total);

      expect(result.exitTypeTotals).toEqual([
        { exitTypeId: 'resignation', label: 'Resignation', count: 2 },
        { exitTypeId: 'dismissal', label: 'Dismissal', count: 1 },
        { exitTypeId: 'retirement', label: 'Retirement', count: 0 },
      ]);
      expect(result.exitReasonTotals).toEqual([
        { exitReasonId: 'better_offer', label: 'Better offer', count: 2 },
        { exitReasonId: 'misconduct', label: 'Misconduct', count: 1 },
      ]);
      expect(result.departmentExits).toEqual([
        { departmentCode: 'eng', department: 'Engineering', count: 2 },
        { departmentCode: 'ops', department: 'Operations', count: 1 },
      ]);
      expect(result.upcomingExits).toHaveLength(1);
      expect(result).not.toHaveProperty('byPeriod');
      expect(result).not.toHaveProperty('byExitType');
      expect(result).not.toHaveProperty('byExitReason');
      expect(result).not.toHaveProperty('byDepartment');
    });

    it('uses the same rule for cancelled and rejected requests in every count', async () => {
      requestRepository.findAll.mockResolvedValue([
        buildRequest({ status: EmployeeRequestStatus.PENDING, createdAt: daysAgo(2) }),
        buildRequest({ _id: 'req2', status: EmployeeRequestStatus.CANCELLED, createdAt: daysAgo(2) }),
        buildRequest({ _id: 'req3', status: EmployeeRequestStatus.REJECTED, createdAt: daysAgo(2) }),
      ]);
      exitTrackingRepository.findByRequestIds.mockResolvedValue([]);

      const result = await service.getSummary(ORG_ID, {});
      const sum = (items: { count: number }[]) =>
        items.reduce((acc, item) => acc + item.count, 0);

      expect(result.total).toBe(1);
      expect(result.cancelled).toBe(1);
      expect(result.rejected).toBe(1);
      expect(result.chart.reduce((acc: number, p: any) => acc + p.total, 0)).toBe(1);
      expect(sum(result.exitTypeTotals)).toBe(1);
      expect(sum(result.exitReasonTotals)).toBe(1);
      expect(sum(result.departmentExits)).toBe(1);
    });

    it('groups 7 days by day and 30 days by week', async () => {
      seed();

      const week = await service.getSummary(ORG_ID, { duration: '7_days' as any });
      expect(week.period.groupBy).toBe('day');
      expect(week.chart).toHaveLength(7);
      expect(week.total).toBe(2);

      const month = await service.getSummary(ORG_ID, { duration: '30_days' as any });
      expect(month.period.groupBy).toBe('week');
      expect(month.chart).toHaveLength(5);
      expect(month.total).toBe(3);
    });

    it('filters by exit type, exit reason and department', async () => {
      seed();

      const byType = await service.getSummary(ORG_ID, { exitTypeId: 'dismissal' });
      expect(byType.total).toBe(1);
      expect(byType.exitTypeTotals).toEqual([
        { exitTypeId: 'dismissal', label: 'Dismissal', count: 1 },
      ]);

      const byReason = await service.getSummary(ORG_ID, { exitReasonId: 'better_offer' });
      expect(byReason.total).toBe(2);

      await service.getSummary(ORG_ID, { departmentCode: 'eng' });
      expect(requestRepository.findAll).toHaveBeenLastCalledWith(
        expect.objectContaining({ 'employee.departmentCode': 'eng' }),
        { createdAt: -1 },
      );
    });

    it('uses the department headcount for attrition when filtered by department', async () => {
      requestRepository.findAll.mockResolvedValue([
        buildRequest({ _id: 'req2', status: EmployeeRequestStatus.APPROVED, createdAt: daysAgo(3) }),
      ]);
      exitTrackingRepository.findByRequestIds.mockResolvedValue([
        buildTracking({ requestId: 'req2', completedAt: daysAgo(1) }),
      ]);

      const result = await service.getSummary(ORG_ID, { departmentCode: 'eng' });

      // 1 exit / 3 non-draft employees in eng.
      expect(result.attritionRate).toBe(33.3);
    });
  });

  describe('nudgeExitRequest', () => {
    const nudgableRequest = buildRequest({
      status: EmployeeRequestStatus.IN_PROGRESS,
      steps: [
        { order: 1, stepId: 'step-1', status: EmployeeRequestStepStatus.APPROVED },
        { order: 2, stepId: 'step-2', status: EmployeeRequestStepStatus.PENDING },
      ],
    });

    it('names the next open step of the exit, and the ones after it', async () => {
      requestRepository.findById.mockResolvedValue(nudgableRequest);
      exitTrackingRepository.findByRequestId.mockResolvedValue(
        buildTracking({
          workflowSteps: [
            { stepName: 'Exit initiation', isCompleted: true },
            { stepName: 'Hand over work', isCompleted: false },
            { stepName: 'Return laptop', isCompleted: false },
          ],
        }),
      );

      await service.nudgeExitRequest(ORG_ID, { requestId: REQUEST_ID }, user);

      const [sent] = emailService.emailDispatcher.mock.calls[0]!;
      expect(sent.subject).toBe('Before you leave: hand over work');
      expect(sent.text).toContain('Steps done: 1 of 3');
      expect(sent.text).toContain('1. Return laptop');
    });

    it('sends a nudge email and records nudgedAt for an incomplete exit request', async () => {
      requestRepository.findById.mockResolvedValue(nudgableRequest);
      emailService.emailDispatcher.mockResolvedValue(undefined);
      notificationService.dispatch.mockResolvedValue(undefined);
      exitTrackingRepository.upsertByRequestId.mockResolvedValue(
        buildTracking({ nudgedAt: new Date() }),
      );

      const result = await service.nudgeExitRequest(ORG_ID, {
        requestId: REQUEST_ID,
      }, user);

      expect(emailService.emailDispatcher).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'john.doe@example.com',
          subject: 'Before you leave: finish your exit',
        }),
      );
      expect(exitTrackingRepository.upsertByRequestId).toHaveBeenCalledWith(
        ORG_ID,
        REQUEST_ID,
        expect.objectContaining({ nudgedAt: expect.any(Date) }),
      );
      expect(result.requestId).toBe(REQUEST_ID);
      expect(result.email).toBe('john.doe@example.com');
      expect(result.nudgedAt).toBeInstanceOf(Date);
    });

    it('throws 400 when the exit request is already terminal', async () => {
      requestRepository.findById.mockResolvedValue(
        buildRequest({ status: EmployeeRequestStatus.APPROVED }),
      );

      await expect(
        service.nudgeExitRequest(ORG_ID, { requestId: REQUEST_ID }, user),
      ).rejects.toBeInstanceOf(AppException);

      expect(emailService.emailDispatcher).not.toHaveBeenCalled();
    });

    it('throws 400 when the employee has no email address', async () => {
      requestRepository.findById.mockResolvedValue(
        buildRequest({
          status: EmployeeRequestStatus.IN_PROGRESS,
          employee: { ...buildEmployee(), email: null },
        }),
      );

      await expect(
        service.nudgeExitRequest(ORG_ID, { requestId: REQUEST_ID }, user),
      ).rejects.toBeInstanceOf(AppException);

      expect(emailService.emailDispatcher).not.toHaveBeenCalled();
    });
  });
});
