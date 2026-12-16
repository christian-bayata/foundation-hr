import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type LeaveCarryoverRecordDocument = LeaveCarryoverRecord & Document;

/**
 * What an employee had left when the year before `year` closed. Kept so that a
 * later change to the organization's leave balance doesn't rewrite it. The cap
 * and the expiry are applied when it is read.
 */
@Schema({ timestamps: true, collection: 'leavecarryovers' })
export class LeaveCarryoverRecord {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  employeeId: string;

  @Prop({ type: Number, required: true })
  year: number;

  @Prop({ type: Number, required: true, min: 0 })
  unusedDays: number;
}

export const LeaveCarryoverRecordSchema =
  SchemaFactory.createForClass(LeaveCarryoverRecord);

LeaveCarryoverRecordSchema.index(
  { organizationId: 1, employeeId: 1, year: 1 },
  { name: 'leave_carryover_org_employee_year_idx', unique: true },
);
