import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Injectable } from '@nestjs/common';
import type { PersonRef } from '../shared/people/people.service';
import { OrgRepository } from '../shared/repository/org.repository';

export const REQUEST_STATUSES = [
  'pending',
  'approved',
  'declined',
  'withdrawn',
] as const;
const nullable = (type: any) => ({ type, default: null });

/** A manager's request for an improvement plan. Only admins open plans. */
@Schema({ timestamps: true, collection: 'performance_plan_requests' })
export class PlanRequest {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: Object, required: true })
  person: PersonRef;

  @Prop({ type: String, required: true })
  reason: string;

  /** Set when the request came from an appraisal recommendation. */
  @Prop(nullable(String))
  appraisalId: string | null;

  @Prop({ type: String, enum: REQUEST_STATUSES, default: 'pending' })
  status: (typeof REQUEST_STATUSES)[number];

  @Prop({ type: String, required: true })
  requestedById: string;

  @Prop({ type: String, required: true })
  requestedByName: string;

  @Prop(nullable(String))
  decidedById: string | null;

  @Prop(nullable(String))
  decidedByName: string | null;

  @Prop(nullable(Date))
  decidedAt: Date | null;

  @Prop(nullable(String))
  declineReason: string | null;

  @Prop(nullable(String))
  planId: string | null;
}

export const PlanRequestSchema = SchemaFactory.createForClass(PlanRequest);
PlanRequestSchema.index(
  { organizationId: 1, status: 1 },
  { name: 'performance_plan_request_org_idx' },
);
PlanRequestSchema.index(
  { organizationId: 1, 'person.id': 1 },
  {
    name: 'performance_plan_request_open_idx',
    unique: true,
    partialFilterExpression: { status: 'pending' },
  },
);

@Injectable()
export class PlanRequestRepository extends OrgRepository<PlanRequest> {
  constructor(@InjectModel(PlanRequest.name) model: any) {
    super(model);
  }
}
