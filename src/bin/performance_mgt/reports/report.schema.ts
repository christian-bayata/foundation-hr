import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export const REPORTS = [
  'overview',
  'calibration',
  'participation',
  'distribution',
  'perspectives',
  'objectives',
] as const;
export type ReportName = (typeof REPORTS)[number];
export const FREQUENCIES = ['weekly', 'every_two_weeks', 'monthly'] as const;
const required = (type: any) => ({ type, required: true });

/** A report emailed as a CSV on a rhythm. Always for one cycle. */
@Schema({ timestamps: true, collection: 'performance_report_schedules' })
export class ReportSchedule {
  @Prop(required(String))
  organizationId: string;

  @Prop({ type: String, enum: REPORTS, required: true })
  report: ReportName;

  @Prop(required(String))
  cycleId: string;

  @Prop({ type: String, enum: FREQUENCIES, required: true })
  frequency: (typeof FREQUENCIES)[number];

  /** Hour of the day in West Africa Time, which is UTC+1 all year. */
  @Prop(required(Number))
  hour: number;

  /** Admin account ids. Each one's access is checked again on every send. */
  @Prop({ type: [String], default: [] })
  recipientIds: string[];

  @Prop({ type: Date, default: null })
  stopOn: Date | null;

  @Prop({ type: Boolean, default: true })
  stopWhenCycleCloses: boolean;

  @Prop(required(Date))
  nextRunAt: Date;

  @Prop({ type: Date, default: null })
  lastRunAt: Date | null;

  @Prop(required(String))
  createdById: string;

  @Prop(required(String))
  createdByName: string;
}
export const ReportScheduleSchema =
  SchemaFactory.createForClass(ReportSchedule);
ReportScheduleSchema.index(
  { nextRunAt: 1 },
  { name: 'performance_report_due_idx' },
);
ReportScheduleSchema.index(
  { organizationId: 1 },
  { name: 'performance_report_org_idx' },
);
