import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Question } from '../settings/settings.schema';
import type { PersonRef } from '../shared/people/people.service';

export const FEEDBACK_STATUSES = [
  'draft',
  'collecting',
  'in_review',
  'completed',
] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const RELATIONSHIPS = [
  'self',
  'line_manager',
  'peer',
  'direct_report',
  'cross_functional',
] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const RATER_STATUSES = [
  'awaiting_approval',
  'waiting',
  'started',
  'submitted',
  'declined',
] as const;
export type RaterStatus = (typeof RATER_STATUSES)[number];

const nullable = (type: any) => ({ type, default: null });
const required = (type: any) => ({ type, required: true });

@Schema({ timestamps: true, collection: 'performance_feedback_cycles' })
export class FeedbackCycle {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(String))
  name: string;

  @Prop(nullable(String))
  description: string | null;

  /** The appraisal cycle it runs beside. 360 results never change its scores. */
  @Prop(nullable(String))
  appraisalCycleId: string | null;

  @Prop({ type: String, enum: FEEDBACK_STATUSES, default: 'draft' })
  status: FeedbackStatus;

  @Prop(required(Object))
  questionSet: { id: string; name: string; questions: Question[] };

  @Prop(required(Number))
  minReportResponses: number;

  @Prop(required(Number))
  minGroupResponses: number;

  @Prop({ type: [String], default: [] })
  relationships: Relationship[];

  @Prop(required(String))
  nominations: 'employee_nominates' | 'manager_nominates' | 'hr_nominates';

  @Prop(required(String))
  anonymity: 'except_line_manager' | 'all_hidden';

  @Prop(required(String))
  release: 'after_manager_review' | 'with_final_results';

  @Prop(required(Date))
  nominationsDue: Date;

  @Prop(required(Date))
  closesOn: Date;

  @Prop(required(Date))
  managersAt: Date;

  @Prop(required(Date))
  subjectsAt: Date;

  /** Questions lock here. */
  @Prop(nullable(Date))
  firstResponseAt: Date | null;

  @Prop(nullable(Date))
  publishedAt: Date | null;

  @Prop(nullable(Date))
  closedAt: Date | null;

  @Prop(required(String))
  createdById: string;
}
export const FeedbackCycleSchema = SchemaFactory.createForClass(FeedbackCycle);
FeedbackCycleSchema.index(
  { organizationId: 1, status: 1 },
  { name: 'performance_feedback_cycle_idx' },
);

@Schema({ timestamps: true, collection: 'performance_feedback_subjects' })
export class FeedbackSubject {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(String))
  cycleId: string;

  @Prop(required(Object))
  person: PersonRef;

  @Prop(nullable(String))
  managerId: string | null;

  @Prop(nullable(String))
  managerName: string | null;

  @Prop({ type: Boolean, default: false })
  excluded: boolean;

  @Prop(nullable(String))
  excludeReason: string | null;

  /** A later closing date for this person only. */
  @Prop(nullable(Date))
  dueDate: Date | null;

  @Prop({
    type: String,
    enum: ['to_review', 'approved', 'held'],
    default: 'to_review',
  })
  report: 'to_review' | 'approved' | 'held';

  @Prop(nullable(String))
  reportNote: string | null;

  @Prop(nullable(Object))
  conversation: {
    heldAt: Date;
    notes: string | null;
    goals: string[];
    followUp: boolean;
    loggedById: string;
  } | null;
}
export const FeedbackSubjectSchema =
  SchemaFactory.createForClass(FeedbackSubject);
FeedbackSubjectSchema.index(
  { organizationId: 1, cycleId: 1, 'person.id': 1 },
  { name: 'performance_feedback_subject_idx', unique: true },
);
FeedbackSubjectSchema.index(
  { organizationId: 1, 'person.id': 1 },
  { name: 'performance_feedback_person_idx' },
);

@Schema({ timestamps: true, collection: 'performance_feedback_raters' })
export class FeedbackRater {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(String))
  cycleId: string;

  @Prop(required(String))
  subjectId: string;

  @Prop(required(Object))
  subject: PersonRef;

  @Prop(required(Object))
  rater: PersonRef;

  @Prop({ type: String, enum: RELATIONSHIPS, required: true })
  relationship: Relationship;

  @Prop({ type: String, enum: RATER_STATUSES, default: 'awaiting_approval' })
  status: RaterStatus;

  @Prop(nullable(String))
  declineReason: string | null;

  @Prop(required(String))
  addedById: string;
}
export const FeedbackRaterSchema = SchemaFactory.createForClass(FeedbackRater);
FeedbackRaterSchema.index(
  { organizationId: 1, subjectId: 1, 'rater.id': 1 },
  { name: 'performance_feedback_rater_idx', unique: true },
);
FeedbackRaterSchema.index(
  { organizationId: 1, 'rater.id': 1, status: 1 },
  { name: 'performance_feedback_requests_idx' },
);
FeedbackRaterSchema.index(
  { organizationId: 1, cycleId: 1, status: 1 },
  { name: 'performance_feedback_chase_idx' },
);

export interface Answer {
  questionId: string;
  rating: number | null;
  text: string | null;
}

/**
 * What a rater wrote. No route returns one to anybody but its author: others
 * only ever see the report, which is put together once the cycle has closed.
 */
@Schema({ timestamps: true, collection: 'performance_feedback_responses' })
export class FeedbackResponse {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(String))
  cycleId: string;

  @Prop(required(String))
  subjectId: string;

  @Prop(required(String))
  raterId: string;

  @Prop(required(String))
  relationship: Relationship;

  @Prop({ type: [Object], default: [] })
  answers: Answer[];

  @Prop(nullable(Date))
  submittedAt: Date | null;
}
export const FeedbackResponseSchema =
  SchemaFactory.createForClass(FeedbackResponse);
FeedbackResponseSchema.index(
  { organizationId: 1, raterId: 1 },
  { name: 'performance_feedback_response_idx', unique: true },
);
FeedbackResponseSchema.index(
  { organizationId: 1, subjectId: 1 },
  { name: 'performance_feedback_report_idx' },
);
