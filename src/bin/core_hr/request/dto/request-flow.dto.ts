import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import {
  DocumentSignatureRequirement,
  RequestCustomFieldType,
  RequestType,
  RequestTypeDirection,
} from '../../../generic/setting/request-management/enum/request-management.enum';
import { RequestDirection, RequestStepActionKind } from '../enum/request-flow.enum';
import { EmployeeRequestStatus } from '../enum/request.enum';
import {
  ESCALATION_OPTIONS,
  NOTIFY_REQUESTER_OPTIONS,
  REMINDER_AFTER_DAYS,
  SLA_WORKING_DAYS,
  WEEKLY_DIGEST_OPTIONS,
} from '../util/reminder-policy';
import type { ReminderPolicy } from '../util/reminder-policy';
import {
  ALLOW_EXPORT_OPTIONS,
  KEEP_COMPLETED_YEARS_OPTIONS,
  KEEP_WITHDRAWN_MONTHS_OPTIONS,
  RESTRICTED_VISIBLE_TO_OPTIONS,
} from '../util/visibility-policy';
import type { VisibilityPolicy } from '../util/visibility-policy';

export class RequestQueueQueryDto {
  @IsOptional()
  @IsString()
  scope?: 'your' | 'employee' | 'approvals';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  batch?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsEnum(RequestType)
  requestType?: RequestType;

  @IsOptional()
  @IsEnum(EmployeeRequestStatus)
  status?: EmployeeRequestStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  waitingOn?: string;

  @IsOptional()
  @IsEnum(RequestDirection)
  direction?: RequestDirection;

  @IsOptional()
  @IsString()
  sentFrom?: string;

  @IsOptional()
  @IsString()
  sentTo?: string;

  @IsOptional()
  @IsBoolean()
  includeDrafts?: boolean;

  @IsOptional()
  @IsString()
  sort?: string;
}

export class RequestAttachmentDto {
  @IsString()
  @IsNotEmpty()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  size?: number;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class SaveRequestDraftDto {
  @IsOptional()
  @IsString()
  draftId?: string;

  @IsEnum(RequestType)
  requestType: RequestType;

  @IsEnum(RequestDirection)
  direction: RequestDirection;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsObject()
  details: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  attachments?: RequestAttachmentDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class SubmitRequestDto {
  @IsOptional()
  @IsString()
  draftId?: string;

  @IsEnum(RequestType)
  requestType: RequestType;

  @IsEnum(RequestDirection)
  direction: RequestDirection;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsString()
  workflowId?: string;

  @IsObject()
  details: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  attachments?: RequestAttachmentDto[];

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class ApprovalChainPreviewDto {
  @IsEnum(RequestType)
  requestType: RequestType;

  // to_employee and from_employee are the same as outgoing and incoming.
  @Transform(({ value }) =>
    value === 'to_employee'
      ? RequestDirection.OUTGOING
      : value === 'from_employee'
        ? RequestDirection.INCOMING
        : value,
  )
  @IsIn([...Object.values(RequestDirection)], {
    message:
      'direction must be one of: to_employee, from_employee, outgoing, incoming, self_service',
  })
  direction: RequestDirection;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsString()
  workflowId?: string;
}

export class RetrieveRequestFlowDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  requestNumber?: string;
}

export class RequestActionDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  @IsOptional()
  @IsString()
  stepId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsOptional()
  @IsString()
  reasonCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;

  @IsOptional()
  @IsBoolean()
  notifyRequester?: boolean;

  @IsOptional()
  @IsBoolean()
  accepted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  response?: string;

  @IsOptional()
  @IsString()
  question?: string;

  @IsOptional()
  @IsString()
  queryTarget?: 'requester' | 'employee';

  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  attachments?: RequestAttachmentDto[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  restartFromStep?: number;

  @IsOptional()
  @IsString()
  outcome?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceDocumentIds?: string[];

  @IsOptional()
  @IsString()
  delegateUserId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class RegisterRequestAttachmentDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  draftId?: string;

  @IsUrl()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  size?: number;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class AddRequestDocumentDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUrl()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;
}

export class IssueRequestDocumentDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  @IsString()
  @IsNotEmpty()
  documentId: string;

  @IsObject()
  signature: Record<string, unknown>;
}

export class RetrieveRequestDocumentDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsString()
  @IsNotEmpty()
  documentId: string;
}

export class RequestFormFieldDto {
  // Sent back for a field that exists, so its answers on past requests match.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  key?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  label: string;

  @IsEnum(RequestCustomFieldType, { message: 'Field type is not valid.' })
  type: RequestCustomFieldType;

  @IsBoolean({ message: 'required must be true or false.' })
  required: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];
}

export class RequestTypeConfigDto {
  // `type` and `requestType` mean the same; one of them is required.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  type?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  requestType?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  label?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  category?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  restricted?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one raiser role is required.' })
  @ArrayUnique({ message: 'Raiser roles must not contain duplicates.' })
  @IsString({ each: true })
  raiserRoleIds?: string[];

  // The whole ordered form; it replaces what is stored.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RequestFormFieldDto)
  fields?: RequestFormFieldDto[];

  @IsOptional()
  @IsEnum(RequestTypeDirection)
  direction?: RequestTypeDirection;

  @IsOptional()
  @IsString()
  routeId?: string | null;

  @IsOptional()
  @IsString()
  formKey?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  attachmentsRequired?: boolean;

  @IsOptional()
  @IsString()
  defaultWorkflowId?: string;

  // null removes the letter template.
  @IsOptional()
  @IsString()
  documentTemplateId?: string | null;
}

export class UpdateRequestTypeDto {
  @IsString()
  @IsNotEmpty()
  requestType: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  label?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  category?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  restricted?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one raiser role is required.' })
  @ArrayUnique({ message: 'Raiser roles must not contain duplicates.' })
  @IsString({ each: true })
  raiserRoleIds?: string[];

  // The whole ordered form; it replaces what is stored.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RequestFormFieldDto)
  fields?: RequestFormFieldDto[];

  @IsOptional()
  @IsEnum(RequestTypeDirection)
  direction?: RequestTypeDirection;

  @IsOptional()
  @IsString()
  routeId?: string | null;

  @IsOptional()
  @IsString()
  formKey?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  attachmentsRequired?: boolean;

  @IsOptional()
  @IsString()
  defaultWorkflowId?: string;

  // null removes the letter template.
  @IsOptional()
  @IsString()
  documentTemplateId?: string | null;
}

export class RequestTypeKeyQueryDto {
  // The type's key, or its id.
  @IsString()
  @IsNotEmpty()
  requestType: string;
}

export class ToggleRequestTypeDto {
  @IsString()
  @IsNotEmpty()
  requestType: string;

  @IsBoolean()
  enabled: boolean;
}

// Fields are optional, but only the reminder fields may be set to null.
export class UpdateReminderPolicyDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(SLA_WORKING_DAYS)
  slaWorkingDays?: number;

  @IsOptional()
  @IsIn(REMINDER_AFTER_DAYS)
  firstReminderAfterDays?: number | null;

  @IsOptional()
  @IsIn(REMINDER_AFTER_DAYS)
  secondReminderAfterDays?: number | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(ESCALATION_OPTIONS)
  escalation?: ReminderPolicy['escalation'];

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(NOTIFY_REQUESTER_OPTIONS)
  notifyRequester?: ReminderPolicy['notifyRequester'];

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(WEEKLY_DIGEST_OPTIONS)
  weeklyHrDigest?: ReminderPolicy['weeklyHrDigest'];
}

export class RunReminderDto {
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @IsOptional()
  @IsString()
  requestId?: string;
}

export class RequestTemplateDto {
  // Sent to edit an existing template; left out to create one.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  id?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  signatoryRoleIds?: string[];
}

export class UpdateTemplatesConfigDto {
  @IsOptional()
  @IsString()
  letterhead?: string | null;

  @IsOptional()
  @IsBoolean()
  storeIssuedDocs?: boolean;
}

export class UpdateVisibilityPolicyDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(RESTRICTED_VISIBLE_TO_OPTIONS, { each: true })
  restrictedVisibleTo?: VisibilityPolicy['restrictedVisibleTo'];

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  logViews?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(KEEP_COMPLETED_YEARS_OPTIONS)
  keepCompletedYears?: VisibilityPolicy['keepCompletedYears'];

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(KEEP_WITHDRAWN_MONTHS_OPTIONS)
  keepWithdrawnMonths?: VisibilityPolicy['keepWithdrawnMonths'];

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(ALLOW_EXPORT_OPTIONS)
  allowExport?: VisibilityPolicy['allowExport'];
}

export class RequestLogQueryDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  batch?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class RequestExportQueryDto {
  @IsOptional()
  @IsEnum(RequestType)
  requestType?: RequestType;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsString()
  format?: 'csv' | 'json' | 'xlsx';
}

export class RequestStepActionPreviewDto {
  @IsEnum(RequestStepActionKind)
  action: RequestStepActionKind;
}

export class RequestAutofillQueryDto {
  @IsEnum(RequestType)
  requestType: RequestType;

  @IsOptional()
  @IsString()
  employeeId?: string;
}

export class RetrieveDraftDto {
  @IsString()
  @IsNotEmpty()
  draftId: string;
}

export class RequestIdQueryDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;
}

export class TemplateIdQueryDto {
  @IsString()
  @IsNotEmpty()
  templateId: string;
}
