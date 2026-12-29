import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Settings } from '../settings/settings.defaults';
import type { Band, ScoreWeights } from '../shared/util/scoring';

export const CYCLE_TYPES = [
  'annual',
  'half_year',
  'quarterly',
  'probation',
] as const;
export const FRAMEWORKS = ['bsc', 'okr'] as const;
export const CYCLE_STATUSES = [
  'draft',
  'active',
  'paused',
  'completed',
  'archived',
  'cancelled',
] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];
export type Framework = (typeof FRAMEWORKS)[number];

/** The built-in stages. A cycle can add its own between them. */
export const STAGE = {
  GOALS: 'goal_setting',
  SELF: 'self_assessment',
  MANAGER: 'manager_review',
  CALIBRATION: 'calibration',
  SIGN_OFF: 'final_sign_off',
  RESULTS: 'results_published',
} as const;

export interface CycleStage {
  key: string;
  name: string;
  owner: string;
  startDate: Date;
  endDate: Date;
}

export interface Participation {
  scope: 'all' | 'departments' | 'employment_type';
  departmentIds: string[];
  jobTypes: string[];
  addedIds: string[];
  removedIds: string[];
}

export interface Release {
  managersAt: Date;
  employeesAt: Date;
  /** Last day to acknowledge or appeal. */
  respondBy: Date;
  scheduledById: string;
  managersToldAt: Date | null;
  employeesToldAt: Date | null;
}

@Schema({ timestamps: true, collection: 'performance_cycles' })
export class Cycle {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: String, enum: CYCLE_TYPES, required: true })
  type: (typeof CYCLE_TYPES)[number];

  @Prop({ type: String, enum: FRAMEWORKS, required: true })
  framework: Framework;

  @Prop({ type: String, enum: CYCLE_STATUSES, default: 'draft' })
  status: CycleStatus;

  /** What to go back to when restored from the archive. */
  @Prop({ type: String, default: null })
  statusBeforeArchive: CycleStatus | null;

  @Prop({ type: Date, required: true })
  periodStart: Date;

  @Prop({ type: Date, required: true })
  periodEnd: Date;

  @Prop({ type: [Object], default: [] })
  stages: CycleStage[];

  @Prop({ type: Object, required: true })
  participation: Participation;

  @Prop({ type: [Object], default: [] })
  bands: Band[];

  @Prop({ type: Object, required: true })
  weights: ScoreWeights;

  /** The settings as they were on publish. Later changes do not reach it. */
  @Prop({ type: Object, default: null })
  settings: Settings | null;

  @Prop({ type: Object, default: null })
  release: Release | null;

  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  @Prop({ type: String, default: null })
  pauseReason: string | null;

  @Prop({ type: String, default: null })
  cancelReason: string | null;

  @Prop({ type: String, required: true })
  createdById: string;

  @Prop({ type: String, required: true })
  createdByName: string;
}

export const CycleSchema = SchemaFactory.createForClass(Cycle);
CycleSchema.index(
  { organizationId: 1, status: 1, periodStart: -1 },
  { name: 'performance_cycle_org_idx' },
);
