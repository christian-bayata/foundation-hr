import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';

export const APPRAISAL_STATUSES = [
  'self_assessment',
  'manager_review',
  'second_review',
  'calibration',
  'final_sign_off',
  'signed_off',
  'on_hold',
  'exempt',
] as const;
export type AppraisalStatus = (typeof APPRAISAL_STATUSES)[number];
export const RECOMMENDATIONS = [
  'promotion',
  'salary_review',
  'training',
  'improvement_plan',
  'refer_to_hr',
] as const;

export interface GoalScore {
  goalId: string;
  title: string;
  perspective: string | null;
  weight: number;
  actual: number | null;
  score: number | null;
  comment: string | null;
}

export interface BehaviourScore {
  key: string;
  rating: number | null;
  comment: string | null;
}

export interface Review {
  goals: GoalScore[];
  behaviours: BehaviourScore[];
  /** Scored by the manager only. */
  leadership: BehaviourScore[];
  summary: string | null;
  recommendations: string[];
  recommendationNote: string | null;
  savedAt: Date;
  submittedAt: Date | null;
}

export interface Scores {
  goals: number | null;
  competencies: number | null;
  leadership: number | null;
  overall: number | null;
}

export interface Evidence {
  id: string;
  name: string;
  url: string;
  size: number | null;
  goalId: string | null;
  addedById: string;
  addedByName: string;
  addedAt: Date;
}

export interface Comment {
  id: string;
  text: string;
  /** `shared` comments reach the employee, and only once results are out. */
  visibility: 'internal' | 'shared';
  byId: string;
  byName: string;
  at: Date;
}

export interface SecondReview {
  agreedAt: Date | null;
  comment: string | null;
  recommendations: string[];
  sentBackAt: Date | null;
  sentBackReason: string | null;
}

const nullable = (type: any) => ({ type, default: null });

/** One person's place in one cycle, created for each participant on publish. */
@Schema({ timestamps: true, collection: 'performance_appraisals' })
export class Appraisal {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  cycleId: string;

  @Prop({ type: Object, required: true })
  person: PersonRef;

  @Prop(nullable(String))
  managerId: string | null;

  @Prop(nullable(String))
  managerName: string | null;

  @Prop(nullable(String))
  secondReviewerId: string | null;

  @Prop(nullable(String))
  secondReviewerName: string | null;

  @Prop({ type: String, enum: APPRAISAL_STATUSES, required: true })
  status: AppraisalStatus;

  /** Where to return to when a hold or an exemption is undone. */
  @Prop(nullable(String))
  statusBefore: AppraisalStatus | null;

  @Prop(nullable(String))
  exemptReason: string | null;

  @Prop(nullable(Object))
  self: Review | null;

  @Prop(nullable(Object))
  manager: Review | null;

  @Prop(nullable(Object))
  selfScores: Scores | null;

  @Prop(nullable(Object))
  scores: Scores | null;

  /** The band the score gives, before calibration. */
  @Prop(nullable(String))
  band: string | null;

  /** The band after calibration or an appeal. */
  @Prop(nullable(String))
  finalBand: string | null;

  /** Why the band moved, in words written for the employee. */
  @Prop(nullable(String))
  finalReason: string | null;

  @Prop(nullable(String))
  previousBand: string | null;

  @Prop(nullable(Object))
  secondReview: SecondReview | null;

  @Prop(nullable(String))
  sessionId: string | null;

  /** Personal deadlines by stage, when extended. */
  @Prop({ type: Object, default: {} })
  dueDates: Record<string, Date>;

  @Prop(nullable(Object))
  unlockRequest: {
    byId: string;
    byName: string;
    reason: string;
    at: Date;
  } | null;

  @Prop({ type: [Object], default: [] })
  evidence: Evidence[];

  @Prop({ type: [Object], default: [] })
  comments: Comment[];

  @Prop(nullable(Object))
  acknowledgement: { at: Date; comment: string | null } | null;

  @Prop(nullable(Object))
  conversation: {
    plannedFor: Date | null;
    heldAt: Date | null;
    notes: string | null;
    loggedById: string | null;
  } | null;
}

export const AppraisalSchema = SchemaFactory.createForClass(Appraisal);
AppraisalSchema.index(
  { organizationId: 1, cycleId: 1, 'person.id': 1 },
  { name: 'performance_appraisal_person_idx', unique: true },
);
AppraisalSchema.index(
  { organizationId: 1, 'person.id': 1 },
  { name: 'performance_appraisal_history_idx' },
);
AppraisalSchema.index(
  { organizationId: 1, managerId: 1 },
  { name: 'performance_appraisal_manager_idx' },
);
AppraisalSchema.index(
  { organizationId: 1, sessionId: 1 },
  { name: 'performance_appraisal_session_idx' },
);
