import type { ReminderPolicy } from '../util/reminder-policy';
import type { VisibilityPolicy } from '../util/visibility-policy';
import type { RequestFormFieldType } from '../form/request-form.types';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  RequestCustomFieldType,
  RequestType,
  RequestTypeDirection,
} from '../../../generic/setting/request-management/enum/request-management.enum';
import {
  RequestActivityType,
  RequestDocumentStatus,
} from '../enum/request-flow.enum';

export type RequestActivityDocument = RequestActivity & Document;
export type RequestDocumentDocument = RequestDocument & Document;
export type RequestViewLogDocument = RequestViewLog & Document;
export type RequestTypeConfigDocument = RequestTypeConfig & Document;
export type RequestSettingsDocument = RequestSettings & Document;
export type RequestCounterDocument = RequestCounter & Document;
export type ApprovalRouteDocument = ApprovalRoute & Document;

@Schema({ timestamps: true })
export class RequestActivity {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true, index: true })
  requestId: string;

  @Prop({
    type: String,
    enum: Object.values(RequestActivityType),
    required: true,
  })
  type: RequestActivityType;

  @Prop({ type: String, default: null })
  actorUserId: string | null;

  @Prop({ type: String, default: null })
  actorName: string | null;

  @Prop({ type: String, required: true })
  message: string;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ timestamps: true })
export class RequestDocument {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true, index: true })
  requestId: string;

  @Prop({ type: String, default: null })
  templateId: string | null;

  @Prop({ type: String, default: 'document' })
  type: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, default: null })
  publicId: string | null;

  @Prop({
    type: String,
    enum: Object.values(RequestDocumentStatus),
    default: RequestDocumentStatus.DRAFT,
  })
  status: RequestDocumentStatus;

  @Prop({ type: Boolean, default: false })
  isSigned: boolean;

  @Prop({ type: Boolean, default: false })
  isIssued: boolean;

  @Prop({ type: Date, default: null })
  signedAt: Date | null;

  @Prop({ type: Date, default: null })
  issuedAt: Date | null;

  @Prop({ type: Number, default: 1 })
  version: number;

  @Prop({ type: Object, default: null })
  signature: Record<string, unknown> | null;

  @Prop({ type: String, default: null })
  createdByUserId: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ timestamps: true })
export class RequestViewLog {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true, index: true })
  requestId: string;

  @Prop({ type: String, required: true })
  viewerUserId: string;

  @Prop({ type: String, default: null })
  viewerEmail: string | null;

  @Prop({ type: String, default: null })
  reason: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ _id: false })
export class RequestFormField {
  // Stays the same when the field is renamed, so older answers still match.
  @Prop({ type: String, required: true })
  key: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({
    type: String,
    enum: Object.values(RequestCustomFieldType),
    required: true,
  })
  type: RequestFormFieldType;

  @Prop({ type: Boolean, default: false })
  required: boolean;

  @Prop({ type: [String], default: undefined })
  options?: string[];
}

@Schema({ timestamps: true })
export class RequestTypeConfig {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: String, default: 'general' })
  category: string;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: Boolean, default: false })
  restricted: boolean;

  // Organization role ids.
  @Prop({ type: [String], default: [] })
  raiserRoleIds: string[];

  @Prop({ type: String, default: null })
  formKey: string | null;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: Boolean, default: false })
  attachmentsRequired: boolean;

  @Prop({ type: String, default: null })
  defaultWorkflowId: string | null;

  @Prop({ type: String, default: null })
  documentTemplateId: string | null;

  @Prop({ type: String, default: null })
  routeId: string | null;

  @Prop({
    type: String,
    enum: Object.values(RequestTypeDirection),
    default: RequestTypeDirection.TO_EMPLOYEE,
  })
  direction: RequestTypeDirection;

  // The form, in order. Missing on types saved before fields were editable.
  @Prop({ type: [RequestFormField], default: undefined })
  fields?: RequestFormField[];

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ _id: false })
export class RequestReminderSettings {
  @Prop({ type: Number, default: 3 })
  slaWorkingDays: number;

  // null means that reminder is off.
  @Prop({ type: Number, default: 1 })
  firstReminderAfterDays: number | null;

  @Prop({ type: Number, default: 2 })
  secondReminderAfterDays: number | null;

  @Prop({ type: String, default: 'next' })
  escalation: ReminderPolicy['escalation'];

  @Prop({ type: String, default: 'every' })
  notifyRequester: ReminderPolicy['notifyRequester'];

  @Prop({ type: String, default: 'monday' })
  weeklyHrDigest: ReminderPolicy['weeklyHrDigest'];
}

@Schema({ _id: false })
export class RequestVisibilitySettings {
  @Prop({ type: [String], default: ['approvers'] })
  restrictedVisibleTo: VisibilityPolicy['restrictedVisibleTo'];

  @Prop({ type: Boolean, default: true })
  logViews: boolean;

  @Prop({ type: String, default: '7' })
  keepCompletedYears: VisibilityPolicy['keepCompletedYears'];

  @Prop({ type: String, default: '12' })
  keepWithdrawnMonths: VisibilityPolicy['keepWithdrawnMonths'];

  @Prop({ type: String, default: 'hr' })
  allowExport: VisibilityPolicy['allowExport'];
}

@Schema({ _id: false })
export class RequestTemplateSettings {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true })
  name: string;

  // Plain text with {{tokens}}; stored exactly as sent.
  @Prop({ type: String, default: '' })
  body: string;

  @Prop({ type: [String], default: [] })
  signatoryRoleIds: string[];
}

@Schema({ _id: false })
export class RequestTemplatesConfig {
  // null means the organisation name.
  @Prop({ type: String, default: null })
  letterhead: string | null;

  @Prop({ type: Boolean, default: true })
  storeIssuedDocs: boolean;
}

@Schema({ timestamps: true })
export class RequestSettings {
  @Prop({ type: String, required: true, unique: true })
  organizationId: string;

  // Replaces the old `reminder` field, so every organisation starts from the
  // defaults without a migration.
  @Prop({ type: RequestReminderSettings, default: {} })
  reminderPolicy: RequestReminderSettings;

  // Replaces the old `visibility` field, like `reminderPolicy` above.
  @Prop({ type: RequestVisibilitySettings, default: {} })
  visibilityPolicy: RequestVisibilitySettings;

  @Prop({ type: [RequestTemplateSettings], default: [] })
  templates: RequestTemplateSettings[];

  @Prop({ type: RequestTemplatesConfig, default: {} })
  templatesConfig: RequestTemplatesConfig;

  // Set once the default routes, templates and types have been added.
  @Prop({ type: Number, default: 0 })
  defaultsVersion: number;

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ timestamps: true })
export class RequestCounter {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, default: 'RQ' })
  prefix: string;

  @Prop({ type: Number, default: 0 })
  sequence: number;

  createdAt?: Date;
  updatedAt?: Date;
}

@Schema({ timestamps: true })
export class ApprovalRoute {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  // Organization role ids, in approval order.
  @Prop({ type: [String], required: true, default: [] })
  approverRoleIds: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ApprovalRouteSchema = SchemaFactory.createForClass(ApprovalRoute);
ApprovalRouteSchema.index(
  { organizationId: 1, name: 1 },
  { name: 'approval_route_org_name_idx', unique: true },
);

export const RequestActivitySchema =
  SchemaFactory.createForClass(RequestActivity);
RequestActivitySchema.index(
  { requestId: 1, createdAt: -1 },
  { name: 'request_activity_request_created_idx' },
);
RequestActivitySchema.index(
  { organizationId: 1, type: 1 },
  { name: 'request_activity_org_type_idx' },
);

export const RequestDocumentSchema =
  SchemaFactory.createForClass(RequestDocument);
RequestDocumentSchema.index(
  { requestId: 1, type: 1 },
  { name: 'request_document_request_type_idx' },
);

export const RequestViewLogSchema = SchemaFactory.createForClass(RequestViewLog);
RequestViewLogSchema.index(
  { organizationId: 1, requestId: 1, createdAt: -1 },
  { name: 'request_view_log_lookup_idx' },
);

export const RequestTypeConfigSchema =
  SchemaFactory.createForClass(RequestTypeConfig);
RequestTypeConfigSchema.index(
  { organizationId: 1, type: 1 },
  { name: 'request_type_config_org_type_idx', unique: true },
);

export const RequestSettingsSchema =
  SchemaFactory.createForClass(RequestSettings);

export const RequestCounterSchema = SchemaFactory.createForClass(RequestCounter);
RequestCounterSchema.index(
  { organizationId: 1, prefix: 1 },
  { name: 'request_counter_org_prefix_idx', unique: true },
);
