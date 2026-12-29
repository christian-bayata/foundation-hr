import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export enum ActivityEntity {
  SETTINGS = 'settings',
  CYCLE = 'cycle',
  GOAL = 'goal',
  APPRAISAL = 'appraisal',
  CALIBRATION = 'calibration',
  FEEDBACK = 'feedback',
  IMPROVEMENT_PLAN = 'improvement_plan',
  DEVELOPMENT_PLAN = 'development_plan',
  REPORT = 'report',
}

@Schema({ timestamps: true, collection: 'performance_activities' })
export class PerformanceActivity {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, enum: Object.values(ActivityEntity), required: true })
  entity: ActivityEntity;

  @Prop({ type: String, required: true })
  entityId: string;

  @Prop({ type: String, default: null })
  cycleId: string | null;

  /** Machine name used by the event type filter, e.g. `reminder_sent`. */
  @Prop({ type: String, required: true })
  event: string;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, default: null })
  detail: string | null;

  /** Null when the system did it. */
  @Prop({ type: String, default: null })
  actorId: string | null;

  @Prop({ type: String, default: 'System' })
  actorName: string;

  @Prop({ type: String, default: null })
  actorRole: string | null;

  @Prop({ type: String, default: null })
  affectedId: string | null;

  @Prop({ type: String, default: null })
  affectedName: string | null;

  /** Only performance admins read it: justifications, internal reasons. */
  @Prop({ type: Boolean, default: false })
  restricted: boolean;
}

export const PerformanceActivitySchema =
  SchemaFactory.createForClass(PerformanceActivity);
PerformanceActivitySchema.index(
  { organizationId: 1, entity: 1, entityId: 1, createdAt: -1 },
  { name: 'performance_activity_entity_idx' },
);
PerformanceActivitySchema.index(
  { organizationId: 1, cycleId: 1, createdAt: -1 },
  { name: 'performance_activity_cycle_idx' },
);
