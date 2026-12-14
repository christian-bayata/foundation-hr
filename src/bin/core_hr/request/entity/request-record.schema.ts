import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  ApproverStatus,
  EmployeeStepStatus,
  RequestActivityKind,
  RequestStatus,
  SignatureStatus,
} from '../enum/request-record.enum';

export type RequestRecordDocument = RequestRecord & Document;

export type RequestAutoReason =
  'restricted' | 'approved_by_raiser' | 'no_eligible_approver';

@Schema({ _id: false })
export class RecordPerson {
  @Prop({ type: String, required: true })
  userId: string;

  @Prop({ type: String, default: null })
  name: string | null;

  // Set when the person acted on a step: the role that let them act, and
  // whether they acted only as Owner or HR Admin without holding the step's role.
  @Prop({ type: String, default: null })
  roleName?: string | null;

  @Prop({ type: Boolean, default: false })
  onBehalf?: boolean;
}

@Schema({ _id: false })
export class RecordEmployee {
  @Prop({ type: String, required: true })
  employeeId: string;

  @Prop({ type: String, default: null })
  employeeName: string | null;

  @Prop({ type: String, default: null })
  email: string | null;

  @Prop({ type: String, default: null })
  employeeUniqueId: string | null;

  @Prop({ type: String, default: null })
  department: string | null;

  @Prop({ type: String, default: null })
  jobTitle: string | null;

  @Prop({ type: String, default: null })
  employmentType: string | null;
}

@Schema({ _id: false })
export class RecordValue {
  @Prop({ type: String, required: true })
  key: string;

  // The field as it was when the request was sent.
  @Prop({ type: String, default: null })
  label: string | null;

  @Prop({ type: String, default: null })
  type: string | null;

  @Prop({ type: Object, default: null })
  value: unknown;
}

@Schema({ _id: false })
export class RecordAttachment {
  @Prop({ type: String, required: true })
  fileName: string;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, default: null })
  publicId: string | null;

  @Prop({ type: String, default: null })
  format: string | null;

  @Prop({ type: Number, default: null })
  size: number | null;
}

@Schema({ _id: false })
export class RecordApprover {
  @Prop({ type: String, required: true })
  roleId: string;

  @Prop({ type: String, required: true })
  roleName: string;

  @Prop({
    type: String,
    enum: Object.values(ApproverStatus),
    default: ApproverStatus.PENDING,
  })
  status: ApproverStatus;

  @Prop({ type: String, default: null })
  autoReason: RequestAutoReason | null;

  @Prop({ type: RecordPerson, default: null })
  actedBy: RecordPerson | null;

  @Prop({ type: Date, default: null })
  actedAt: Date | null;

  @Prop({ type: String, default: null })
  note: string | null;
}

@Schema({ _id: false })
export class RecordRoute {
  @Prop({ type: String, default: null })
  id: string | null;

  @Prop({ type: String, default: null })
  name: string | null;

  @Prop({ type: [RecordApprover], default: [] })
  approvers: RecordApprover[];
}

@Schema({ _id: false })
export class RecordEmployeeStep {
  @Prop({
    type: String,
    enum: Object.values(EmployeeStepStatus),
    default: EmployeeStepStatus.PENDING,
  })
  status: EmployeeStepStatus;

  @Prop({ type: Date, default: null })
  actedAt: Date | null;

  @Prop({ type: String, default: null })
  message: string | null;
}

@Schema({ _id: false })
export class RecordDocumentSnapshot {
  @Prop({ type: String, required: true })
  templateId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: '' })
  body: string;

  @Prop({ type: [String], default: [] })
  signatoryRoleIds: string[];

  @Prop({ type: String, default: null })
  letterhead: string | null;
}

@Schema({ _id: false })
export class RecordIssuedFile {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, default: null })
  publicId: string | null;

  // Whether the letter went into the employee's documents when it was issued.
  @Prop({ type: Boolean, default: false })
  savedToEmployeeFile: boolean;
}

@Schema({ _id: false })
export class RecordSignature {
  @Prop({ type: String, required: true })
  roleId: string;

  @Prop({ type: String, required: true })
  roleName: string;

  @Prop({ type: Boolean, default: false })
  isEmployee: boolean;

  @Prop({
    type: String,
    enum: Object.values(SignatureStatus),
    default: SignatureStatus.PENDING,
  })
  status: SignatureStatus;

  @Prop({ type: RecordPerson, default: null })
  signedBy: RecordPerson | null;

  @Prop({ type: Date, default: null })
  signedAt: Date | null;

  @Prop({ type: Object, default: null })
  image: { url: string; publicId: string | null } | null;
}

@Schema({ _id: false })
export class RecordActivity {
  @Prop({
    type: String,
    enum: Object.values(RequestActivityKind),
    required: true,
  })
  type: RequestActivityKind;

  @Prop({ type: RecordPerson, default: null })
  actor: RecordPerson | null;

  @Prop({ type: String, default: null })
  target: string | null;

  @Prop({ type: String, default: null })
  reason: string | null;

  @Prop({ type: String, default: null })
  message: string | null;

  @Prop({ type: Date, required: true })
  at: Date;
}

/** A request an admin sent about an employee, or an employee raised. */
@Schema({ timestamps: true })
export class RequestRecord {
  @Prop({ type: String, required: true, index: true })
  organizationId: string;

  // Drafts have none.
  @Prop({ type: String, default: null })
  requestNumber: string | null;

  @Prop({ type: String, required: true })
  requestType: string;

  @Prop({ type: String, default: null })
  requestTypeLabel: string | null;

  @Prop({ type: Boolean, default: false })
  restricted: boolean;

  @Prop({ type: String, default: 'to_employee' })
  direction: string;

  @Prop({
    type: String,
    enum: Object.values(RequestStatus),
    default: RequestStatus.DRAFT,
    index: true,
  })
  status: RequestStatus;

  @Prop({ type: String, default: null, index: true })
  employeeId: string | null;

  @Prop({ type: RecordEmployee, default: null })
  employee: RecordEmployee | null;

  // Who raised it: an admin user, or an employee (their employee id).
  @Prop({ type: RecordPerson, required: true })
  raisedBy: RecordPerson;

  @Prop({ type: Boolean, default: false })
  raisedByEmployee: boolean;

  @Prop({ type: [RecordValue], default: [] })
  values: RecordValue[];

  @Prop({ type: [RecordAttachment], default: [] })
  attachments: RecordAttachment[];

  @Prop({ type: RecordRoute, default: null })
  route: RecordRoute | null;

  @Prop({ type: RecordEmployeeStep, default: null })
  employeeStep: RecordEmployeeStep | null;

  @Prop({ type: RecordDocumentSnapshot, default: null })
  document: RecordDocumentSnapshot | null;

  @Prop({ type: [RecordSignature], default: [] })
  signatures: RecordSignature[];

  @Prop({ type: RecordIssuedFile, default: null })
  issuedFile: RecordIssuedFile | null;

  @Prop({ type: Date, default: null })
  issuedAt: Date | null;

  @Prop({ type: String, default: null })
  declineReason: string | null;

  @Prop({ type: Date, default: null })
  dueAt: Date | null;

  @Prop({ type: Date, default: null })
  sentAt: Date | null;

  @Prop({ type: Date, default: null })
  raisedAt: Date | null;

  @Prop({ type: Date, default: null })
  lastNudgedAt: Date | null;

  @Prop({ type: Date, default: null })
  lastReminderAt: Date | null;

  @Prop({ type: Number, default: 0 })
  reminderCount: number;

  @Prop({ type: [RecordActivity], default: [] })
  activity: RecordActivity[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const RequestRecordSchema = SchemaFactory.createForClass(RequestRecord);
RequestRecordSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
RequestRecordSchema.index({ organizationId: 1, requestNumber: 1 });
