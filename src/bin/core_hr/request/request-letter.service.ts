import { Inject, Injectable, Logger } from '@nestjs/common';
import { JobType } from '../employee/enum/employee.enum';
import { EmployeeRepository } from '../employee/repository/employee.repository';
import { JobTitleRepository } from '../organization/repository/job-title.repository';
import { OrganizationDepartmentRepository } from '../organization/repository/organization-department.repository';
import { OrganizationRepository } from '../organization/repository/organization.repository';
import { EmployeeRequestDocument } from './entity/request.schema';
import { EmployeeRequestStatus } from './enum/request.enum';
import {
  RequestSettingsRepository,
  RequestTypeConfigRepository,
} from './repository/request-flow.repository';
import { RequestRepository } from './repository/request.repository';
import { RequestApprovalService } from './request-approval.service';
import { emptyTemplateTokens, TemplateTokens } from './util/template-tokens';

const EMPLOYMENT_TYPE_LABELS: Record<JobType, string> = {
  [JobType.FULL_TIME]: 'Full-time',
  [JobType.PART_TIME]: 'Part-time',
  [JobType.INTERN]: 'Intern',
};

/**
 * The data behind issued letters. Token values are captured when a request is
 * created, and the template is copied onto the request when it completes, so a
 * later change to the employee or the template never alters an issued letter.
 * A failure here is logged and never blocks the request itself.
 */
@Injectable()
export class RequestLetterService {
  private readonly logger = new Logger(RequestLetterService.name);

  constructor(
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
    @Inject(RequestTypeConfigRepository)
    private readonly typeConfigRepository: RequestTypeConfigRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(JobTitleRepository)
    private readonly jobTitleRepository: JobTitleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly departmentRepository: OrganizationDepartmentRepository,
    @Inject(OrganizationRepository)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(RequestApprovalService)
    private readonly approval: RequestApprovalService,
  ) {}

  /** Call once a request has been submitted. */
  async onCreated(
    request: EmployeeRequestDocument,
  ): Promise<EmployeeRequestDocument> {
    try {
      const config = await this.typeConfigRepository.findByType(
        request.organizationId,
        request.requestType,
      );
      if (!config?.documentTemplateId) {
        return request;
      }

      const updated = await this.requestRepository.updateById(
        String(request._id),
        {
          documentTemplateId: config.documentTemplateId,
          tokens: await this.buildTokens(request),
        },
      );
      // Requests that need no approval are complete from the start.
      return this.onCompleted(updated ?? request);
    } catch (error: unknown) {
      this.logger.error(
        `Failed to capture letter tokens for request ${String(request._id)}`,
        error as Error,
      );
      return request;
    }
  }

  /** Safe to call after any change: it only acts once, on completion. */
  async onCompleted(
    request: EmployeeRequestDocument,
  ): Promise<EmployeeRequestDocument> {
    try {
      if (
        !request.completedAt ||
        !request.documentTemplateId ||
        request.issuedLetter ||
        request.status === EmployeeRequestStatus.REJECTED ||
        request.status === EmployeeRequestStatus.CANCELLED
      ) {
        return request;
      }

      const settings = await this.settingsRepository.ensure(
        request.organizationId,
      );
      const template = settings.templates.find(
        (item) => item.id === request.documentTemplateId,
      );
      if (!template) {
        return request;
      }

      const organization = settings.templatesConfig?.letterhead
        ? null
        : await this.organizationRepository.findOrg(
            { _id: request.organizationId },
            'name',
          );
      const issuedAt = new Date(request.completedAt);

      // A hidden employee cannot sign; say so on the request and the letter.
      const automatic = [...(request.automaticSteps ?? [])];
      const signature = await this.approval.restrictedSignature(
        request,
        template.signatoryRoleIds ?? [],
        issuedAt,
      );
      if (signature) automatic.push(signature);

      const updated = await this.requestRepository.updateById(
        String(request._id),
        {
          automaticSteps: automatic,
          tokens: {
            ...(request.tokens ?? emptyTemplateTokens()),
            today: issuedAt.toISOString().slice(0, 10),
          },
          issuedLetter: {
            templateId: template.id,
            body: template.body ?? '',
            letterhead:
              settings.templatesConfig?.letterhead ??
              organization?.name ??
              null,
            signatoryRoleIds: [...(template.signatoryRoleIds ?? [])],
            issuedAt,
            automaticMarks: automatic,
          },
        },
      );
      return updated ?? request;
    } catch (error: unknown) {
      this.logger.error(
        `Failed to snapshot the letter for request ${String(request._id)}`,
        error as Error,
      );
      return request;
    }
  }

  private async buildTokens(
    request: EmployeeRequestDocument,
  ): Promise<TemplateTokens> {
    const employee = await this.employeeRepository.findById(request.employeeId);
    if (!employee) {
      return emptyTemplateTokens();
    }

    const [jobTitles, departments] = await Promise.all([
      this.jobTitleRepository.findByOrganization(
        request.organizationId,
        'code name',
      ),
      this.departmentRepository.findByOrganization(request.organizationId),
    ]);
    const fullName = [employee.firstName, employee.lastName]
      .filter(Boolean)
      .join(' ');

    return {
      employee_name: fullName || null,
      first_name: employee.firstName ?? null,
      last_name: employee.lastName ?? null,
      employee_id: employee.employeeId ?? null,
      email: employee.email ?? null,
      job_title:
        jobTitles.find((title) => title.code === employee.jobTitleCode)?.name ??
        null,
      department:
        departments.find((item) => item.code === employee.departmentCode)
          ?.name ?? null,
      employment_type: employee.jobType
        ? EMPLOYMENT_TYPE_LABELS[employee.jobType]
        : null,
      request_id: request.requestNumber ?? String(request._id),
      today: null,
    };
  }
}
