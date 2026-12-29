import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';

export const SESSION_STATUSES = [
  'not_started',
  'in_progress',
  'finalised',
  'with_committee',
  'returned',
  'signed_off',
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
/** Statuses in which a panel can still work. */
export const OPEN_SESSION: SessionStatus[] = [
  'not_started',
  'in_progress',
  'returned',
];

export const DISCUSS_REASONS = [
  'lowest_band',
  'near_band_line',
  'self_rating_gap',
  'moved_two_bands',
  'raised',
] as const;
export type DiscussReason = (typeof DISCUSS_REASONS)[number];

const nullable = (type: any) => ({ type, default: null });

export interface PanelMember extends PersonRef {
  chair: boolean;
}

@Schema({ timestamps: true, collection: 'performance_calibration_sessions' })
export class CalibrationSession {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  cycleId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: [String], default: [] })
  departmentIds: string[];

  @Prop({ type: [Object], default: [] })
  panel: PanelMember[];

  @Prop({ type: Date, required: true })
  scheduledFor: Date;

  @Prop({ type: Date, required: true })
  dueBy: Date;

  @Prop({ type: String, enum: SESSION_STATUSES, default: 'not_started' })
  status: SessionStatus;

  @Prop(nullable(Date))
  startedAt: Date | null;

  @Prop(nullable(Date))
  finalisedAt: Date | null;

  /** Why the bands sit outside the guide, when they do. */
  @Prop(nullable(String))
  guideNote: string | null;

  /** What the department head is told about the session. */
  @Prop(nullable(String))
  departmentNote: string | null;

  @Prop({ type: [Object], default: [] })
  signatures: { memberId: string; name: string; at: Date }[];

  @Prop(nullable(String))
  returnReason: string | null;

  @Prop({ type: String, required: true })
  createdById: string;
}
export const CalibrationSessionSchema =
  SchemaFactory.createForClass(CalibrationSession);
CalibrationSessionSchema.index(
  { organizationId: 1, cycleId: 1, status: 1 },
  { name: 'performance_session_cycle_idx' },
);
CalibrationSessionSchema.index(
  { organizationId: 1, 'panel.id': 1 },
  { name: 'performance_session_panel_idx' },
);

/** Someone the panel has to talk about before the session can be finalised. */
@Schema({ timestamps: true, collection: 'performance_calibration_discussions' })
export class Discussion {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  sessionId: string;

  @Prop({ type: String, required: true })
  appraisalId: string;

  @Prop({ type: Object, required: true })
  person: PersonRef;

  @Prop({ type: [String], default: [] })
  reasons: DiscussReason[];

  @Prop(nullable(Object))
  raised: {
    byId: string;
    byName: string;
    reason: string;
    note: string | null;
    at: Date;
  } | null;

  @Prop({
    type: String,
    enum: ['to_discuss', 'waiting', 'discussed'],
    default: 'to_discuss',
  })
  status: 'to_discuss' | 'waiting' | 'discussed';

  @Prop({ type: String, enum: ['kept', 'moved', null], default: null })
  outcome: 'kept' | 'moved' | null;

  @Prop({ type: [Object], default: [] })
  notes: { id: string; text: string; byId: string; byName: string; at: Date }[];
}
export const DiscussionSchema = SchemaFactory.createForClass(Discussion);
DiscussionSchema.index(
  { organizationId: 1, sessionId: 1, appraisalId: 1 },
  { name: 'performance_discussion_idx', unique: true },
);

export type MoveStatus = 'proposed' | 'confirmed' | 'declined' | 'withdrawn';

/** A proposed change of band. It counts only once a second person confirms. */
@Schema({ timestamps: true, collection: 'performance_calibration_moves' })
export class BandMove {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  sessionId: string;

  @Prop({ type: String, required: true })
  appraisalId: string;

  @Prop({ type: Object, required: true })
  person: PersonRef;

  @Prop({ type: String, required: true })
  from: string;

  @Prop({ type: String, required: true })
  to: string;

  @Prop({ type: String, required: true })
  reason: string;

  /** For the panel and admins only. */
  @Prop({ type: String, required: true })
  justification: string;

  /** Sent to the employee with their result. */
  @Prop({ type: String, required: true })
  employeeReason: string;

  @Prop({
    type: String,
    enum: ['proposed', 'confirmed', 'declined', 'withdrawn'],
    default: 'proposed',
  })
  status: MoveStatus;

  @Prop({ type: String, required: true })
  proposedById: string;

  @Prop({ type: String, required: true })
  proposedByName: string;

  @Prop(nullable(String))
  decidedById: string | null;

  @Prop(nullable(String))
  decidedByName: string | null;

  @Prop(nullable(Date))
  decidedAt: Date | null;

  @Prop(nullable(String))
  declineReason: string | null;
}
export const BandMoveSchema = SchemaFactory.createForClass(BandMove);
BandMoveSchema.index(
  { organizationId: 1, sessionId: 1, status: 1 },
  { name: 'performance_move_session_idx' },
);
// Two open proposals for the same person would race each other.
BandMoveSchema.index(
  { organizationId: 1, appraisalId: 1 },
  {
    name: 'performance_move_open_idx',
    unique: true,
    partialFilterExpression: { status: 'proposed' },
  },
);
