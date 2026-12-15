import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ActivityLogDocument = ActivityLog & Document;

export interface ActivityLogEmployee {
  employeeId: string;
  employeeName: string;
  employeeUniqueId: string | null;
  avatarUrl: string | null;
  departmentCode: string | null;
  jobTitleCode: string | null;
}

/**
 * A record of something that happened to an employee and is not stored anywhere
 * else: exit progress, nudges and a cancelled onboarding. The employee is kept as
 * a snapshot because a cancelled onboarding deletes the employee.
 */
@Schema({ timestamps: true, collection: 'activity_logs' })
export class ActivityLog {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: String, required: true })
  employeeId: string;

  @Prop({ type: Object, default: null })
  employee: ActivityLogEmployee | null;

  @Prop({ type: Object, default: null })
  actor: { userId: string; name: string | null } | null;

  createdAt?: Date;
}

export const ActivityLogSchema = SchemaFactory.createForClass(ActivityLog);
ActivityLogSchema.index({ organizationId: 1, createdAt: -1 });
ActivityLogSchema.index({ employeeId: 1, createdAt: -1 });
