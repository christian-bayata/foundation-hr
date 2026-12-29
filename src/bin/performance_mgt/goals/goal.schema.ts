import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';
import { KpiType } from '../shared/util/scoring';

export const GOAL_LEVELS = ['company', 'department', 'employee'] as const;
export type GoalLevel = (typeof GOAL_LEVELS)[number];
export const GOAL_STATUSES = [
  'draft',
  'pending_approval',
  'sent_back',
  'active',
  'inactive',
] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export const CONFIDENCE = [
  'on_track',
  'at_risk',
  'off_track',
  'not_set',
] as const;
export type Confidence = (typeof CONFIDENCE)[number];

export interface KeyResult {
  id: string;
  title: string;
  start: number;
  target: number;
  current: number;
  unit: string | null;
  confidence: Confidence;
}

const nullable = (type: any) => ({ type, default: null });

@Schema({ timestamps: true, collection: 'performance_goals' })
export class Goal {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  cycleId: string;

  @Prop({ type: String, enum: ['bsc', 'okr'], required: true })
  framework: 'bsc' | 'okr';

  @Prop({ type: String, enum: GOAL_LEVELS, required: true })
  level: GoalLevel;

  @Prop(nullable(String))
  departmentId: string | null;

  @Prop(nullable(Object))
  owner: PersonRef | null;

  /** The goal one level up that this one supports. */
  @Prop(nullable(String))
  parentId: string | null;

  @Prop({ type: String, required: true })
  title: string;

  @Prop(nullable(String))
  description: string | null;

  @Prop({ type: String, enum: GOAL_STATUSES, default: 'draft' })
  status: GoalStatus;

  @Prop(nullable(String))
  sentBackReason: string | null;

  @Prop({ type: Number, default: 0 })
  weight: number;

  // Balanced scorecard
  @Prop(nullable(String))
  perspective: string | null;

  @Prop(nullable(String))
  measure: string | null;

  @Prop(nullable(String))
  kpiMetric: string | null;

  @Prop({
    type: String,
    enum: [...Object.values(KpiType), null],
    default: null,
  })
  kpiType: KpiType | null;

  @Prop(nullable(Number))
  target: number | null;

  @Prop(nullable(Number))
  threshold: number | null;

  @Prop(nullable(Number))
  actual: number | null;

  @Prop(nullable(String))
  unit: string | null;

  @Prop(nullable(String))
  frequency: string | null;

  @Prop(nullable(String))
  source: string | null;

  @Prop(nullable(String))
  desiredResults: string | null;

  // Objectives and key results
  @Prop(nullable(String))
  why: string | null;

  @Prop(nullable(Date))
  startDate: Date | null;

  @Prop(nullable(Date))
  endDate: Date | null;

  @Prop(nullable(String))
  checkIn: string | null;

  @Prop({ type: [Object], default: [] })
  keyResults: KeyResult[];

  @Prop(nullable(Date))
  lastCheckInAt: Date | null;

  @Prop({ type: String, required: true })
  createdById: string;

  @Prop({ type: String, required: true })
  createdByName: string;
}

export const GoalSchema = SchemaFactory.createForClass(Goal);
GoalSchema.index(
  { organizationId: 1, cycleId: 1, level: 1, status: 1 },
  { name: 'performance_goal_cycle_idx' },
);
GoalSchema.index(
  { organizationId: 1, 'owner.id': 1 },
  { name: 'performance_goal_owner_idx' },
);
GoalSchema.index(
  { organizationId: 1, parentId: 1 },
  { name: 'performance_goal_parent_idx' },
);

/** A progress update on a goal. */
@Schema({ timestamps: true, collection: 'performance_goal_check_ins' })
export class GoalCheckIn {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  goalId: string;

  @Prop(nullable(Number))
  actual: number | null;

  @Prop({ type: [Object], default: [] })
  keyResults: {
    id: string;
    title: string;
    from: number;
    to: number;
    confidence: Confidence;
  }[];

  /** Percent of the target, after this check-in. */
  @Prop(nullable(Number))
  progress: number | null;

  @Prop(nullable(String))
  note: string | null;

  @Prop({ type: String, required: true })
  byId: string;

  @Prop({ type: String, required: true })
  byName: string;
}

export const GoalCheckInSchema = SchemaFactory.createForClass(GoalCheckIn);
GoalCheckInSchema.index(
  { organizationId: 1, goalId: 1, createdAt: -1 },
  { name: 'performance_goal_check_in_idx' },
);
