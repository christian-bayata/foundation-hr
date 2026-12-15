import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import {
  EmployeeChangeAction,
  EmployeeChangeType,
} from '../enum/employee-change.enum';

export type EmployeeChangeDocument = EmployeeChange & Document;

/** What an employee's job title, department or salary was before or after a change. */
export interface EmployeeChangeValues {
  jobTitle?: string | null;
  department?: string | null;
  salary?: number | null;
  /** Only set when the currency itself changed. */
  salaryCurrency?: string | null;
}

@Schema({ timestamps: true, collection: 'employee_changes' })
export class EmployeeChange {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  employeeId: string;

  @Prop({
    type: String,
    enum: Object.values(EmployeeChangeType),
    required: true,
  })
  type: EmployeeChangeType;

  @Prop({
    type: String,
    enum: Object.values(EmployeeChangeAction),
    required: true,
  })
  action: EmployeeChangeAction;

  /** Names as they were at that moment, so a later rename does not rewrite history. */
  @Prop({ type: Object, default: {} })
  from: EmployeeChangeValues;

  @Prop({ type: Object, default: {} })
  to: EmployeeChangeValues;

  @Prop({ type: String, default: null })
  salaryCurrency: string | null;

  /** YYYY-MM-DD */
  @Prop({ type: String, required: true })
  effectiveDate: string;

  @Prop({ type: String, default: null })
  reason: string | null;

  @Prop({ type: Object, default: null })
  actor: { userId: string; name: string | null } | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const EmployeeChangeSchema =
  SchemaFactory.createForClass(EmployeeChange);
EmployeeChangeSchema.index({ organizationId: 1, createdAt: -1 });
EmployeeChangeSchema.index({ employeeId: 1, type: 1, effectiveDate: -1 });
