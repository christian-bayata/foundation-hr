import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { PermissionModule } from '../auth/enum/module.enum';

export enum AuditLogStatus {
  SUCCESSFUL = 'successful',
  FAILED = 'failed',
}

export type AuditLogDocument = AuditLog & Document;

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  userId: string;

  @Prop({ type: String, default: '' })
  name: string;

  @Prop({ type: String, default: '' })
  email: string;

  /** Stable enum value, used for filtering. */
  @Prop({ type: String, required: true })
  actionKey: string;

  /** Display text for the Action column. */
  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: String, default: null })
  keyword: string | null;

  @Prop({ type: String, enum: [...Object.values(PermissionModule), null], default: null })
  module: PermissionModule | null;

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  @Prop({ type: String, enum: Object.values(AuditLogStatus), required: true })
  status: AuditLogStatus;

  createdAt?: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index(
  { organizationId: 1, createdAt: -1 },
  { name: 'audit_log_org_created_idx' },
);
