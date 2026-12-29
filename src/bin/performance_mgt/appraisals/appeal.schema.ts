import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';

export type AppealStatus = 'open' | 'assigned' | 'decided';
const nullable = (type: any) => ({ type, default: null });

/** An employee's challenge to a published result. One per appraisal. */
@Schema({ timestamps: true, collection: 'performance_appeals' })
export class Appeal {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  cycleId: string;

  @Prop({ type: String, required: true })
  appraisalId: string;

  @Prop({ type: Object, required: true })
  person: PersonRef;

  @Prop({ type: String, required: true })
  reason: string;

  @Prop({ type: [Object], default: [] })
  evidence: { name: string; url: string; size?: number | null }[];

  @Prop({
    type: String,
    enum: ['open', 'assigned', 'decided'],
    default: 'open',
  })
  status: AppealStatus;

  @Prop({ type: Date, required: true })
  dueBy: Date;

  @Prop(nullable(String))
  reviewerId: string | null;

  @Prop(nullable(String))
  reviewerName: string | null;

  /** The line manager's account. The employee does not see it. */
  @Prop(nullable(Object))
  statement: { text: string; byId: string; byName: string; at: Date } | null;

  @Prop({ type: String, enum: ['upheld', 'changed', null], default: null })
  outcome: 'upheld' | 'changed' | null;

  @Prop(nullable(String))
  fromBand: string | null;

  @Prop(nullable(String))
  toBand: string | null;

  /** Written for the employee. */
  @Prop(nullable(String))
  explanation: string | null;

  @Prop(nullable(Date))
  decidedAt: Date | null;
}

export const AppealSchema = SchemaFactory.createForClass(Appeal);
AppealSchema.index(
  { organizationId: 1, appraisalId: 1 },
  { name: 'performance_appeal_appraisal_idx', unique: true },
);
AppealSchema.index(
  { organizationId: 1, cycleId: 1, status: 1 },
  { name: 'performance_appeal_cycle_idx' },
);
