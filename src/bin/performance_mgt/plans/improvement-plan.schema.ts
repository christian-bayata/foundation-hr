import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';

export const PLAN_STATUSES = [
  'draft',
  'awaiting_acknowledgement',
  'active',
  'paused',
  'closed',
  'cancelled',
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
const nullable = (type: any) => ({ type, default: null });
const required = (type: any) => ({ type, required: true });

export interface PlanArea {
  id: string;
  title: string;
  /** `figure` areas are measured in numbers, `words` areas are described. */
  kind: 'figure' | 'words';
  baseline: string | number;
  target: string | number;
  current: string | number | null;
  unit: string | null;
  reached: boolean | null;
}

export interface PlanSupport {
  id: string;
  title: string;
  owner: string | null;
  confirmedAt: Date | null;
  confirmedByName: string | null;
}

export interface PlanCheckIn {
  id: string;
  heldAt: Date;
  notes: string;
  areas: {
    areaId: string;
    current: string | number | null;
    onTrack: boolean;
  }[];
  byId: string;
  byName: string;
  at: Date;
}

export interface Acknowledgement {
  answer: 'agree' | 'disagree_in_part' | 'refused';
  comment: string | null;
  at: Date;
  byId: string;
  byName: string;
}

@Schema({ timestamps: true, collection: 'performance_improvement_plans' })
export class ImprovementPlan {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(Object))
  person: PersonRef;

  @Prop(nullable(String))
  managerId: string | null;

  @Prop(nullable(String))
  managerName: string | null;

  @Prop(required(String))
  reason: string;

  @Prop(nullable(String))
  requestId: string | null;

  @Prop({ type: String, enum: PLAN_STATUSES, default: 'draft' })
  status: PlanStatus;

  /** True from opening to closing; at most one live plan per person. */
  @Prop({ type: Boolean, default: false })
  live: boolean;

  @Prop({ type: [Object], default: [] })
  areas: PlanArea[];

  @Prop({ type: [Object], default: [] })
  support: PlanSupport[];

  @Prop(required(Number))
  lengthDays: number;

  @Prop(required(Number))
  checkInEveryDays: number;

  @Prop(nullable(Date))
  startDate: Date | null;

  @Prop(nullable(Date))
  endDate: Date | null;

  @Prop(nullable(Date))
  acknowledgeBy: Date | null;

  @Prop(nullable(Object))
  acknowledgement: Acknowledgement | null;

  @Prop(nullable(Date))
  nextCheckInBy: Date | null;

  @Prop({ type: [Object], default: [] })
  checkIns: PlanCheckIn[];

  /** Written by the employee; the manager and admins can read them. */
  @Prop({ type: [Object], default: [] })
  employeeNotes: { id: string; text: string; at: Date }[];

  @Prop(nullable(Date))
  pausedAt: Date | null;

  @Prop(nullable(String))
  statusBeforePause: PlanStatus | null;

  @Prop(nullable(Object))
  extension: { days: number; reason: string; at: Date } | null;

  @Prop({ type: String, enum: ['met', 'not_met', null], default: null })
  outcome: 'met' | 'not_met' | null;

  /** HR decides what happens next when a plan ends without being met. */
  @Prop({ type: Boolean, default: false })
  hrTakesOver: boolean;

  @Prop(nullable(String))
  closingNote: string | null;

  @Prop(nullable(Date))
  closedAt: Date | null;

  @Prop(nullable(String))
  cancelReason: string | null;

  @Prop(required(String))
  createdById: string;
}
export const ImprovementPlanSchema =
  SchemaFactory.createForClass(ImprovementPlan);
ImprovementPlanSchema.index(
  { organizationId: 1, status: 1 },
  { name: 'performance_plan_org_idx' },
);
ImprovementPlanSchema.index(
  { organizationId: 1, 'person.id': 1 },
  {
    name: 'performance_plan_live_idx',
    unique: true,
    partialFilterExpression: { live: true },
  },
);
