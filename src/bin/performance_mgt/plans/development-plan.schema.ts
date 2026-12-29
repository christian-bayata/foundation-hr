import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { PersonRef } from '../shared/people/people.service';

const nullable = (type: any) => ({ type, default: null });
const required = (type: any) => ({ type, required: true });
export const GOAL_CATEGORIES = ['learning', 'delivery', 'behaviour'] as const;

export interface DevelopmentGoal {
  id: string;
  title: string;
  skill: string | null;
  category: (typeof GOAL_CATEGORIES)[number];
  actions: string | null;
  dueDate: Date | null;
  status: 'not_started' | 'in_progress' | 'done';
}
export type GoalDraft = Omit<DevelopmentGoal, 'id' | 'status'>;

/** A goal someone proposed. It joins the plan only if the employee takes it. */
export interface Suggestion extends GoalDraft {
  id: string;
  byId: string;
  byName: string;
  at: Date;
  status: 'open' | 'accepted' | 'declined';
}

export interface SupportOffer {
  id: string;
  text: string;
  byId: string;
  byName: string;
  at: Date;
  status: 'open' | 'accepted' | 'declined';
}

@Schema({ timestamps: true, collection: 'performance_development_plans' })
export class DevelopmentPlan {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(Object))
  person: PersonRef;

  @Prop(nullable(String))
  managerId: string | null;

  @Prop(nullable(String))
  managerName: string | null;

  @Prop({ type: String, enum: ['active', 'finished'], default: 'active' })
  status: 'active' | 'finished';

  /** Hidden from HR: they see that a plan exists and nothing else. */
  @Prop({ type: Boolean, default: false })
  private: boolean;

  @Prop({ type: [Object], default: [] })
  goals: DevelopmentGoal[];

  @Prop({ type: [Object], default: [] })
  suggestions: Suggestion[];

  @Prop({ type: [Object], default: [] })
  offers: SupportOffer[];

  @Prop({ type: [Object], default: [] })
  updates: {
    id: string;
    text: string;
    goalId: string | null;
    byId: string;
    byName: string;
    at: Date;
  }[];

  @Prop({ type: [Object], default: [] })
  conversations: {
    id: string;
    heldAt: Date;
    notes: string | null;
    byId: string;
    byName: string;
  }[];

  @Prop(nullable(Date))
  agreedByEmployeeAt: Date | null;

  @Prop(nullable(Date))
  agreedByManagerAt: Date | null;

  @Prop(required(Date))
  lastTouchedAt: Date;
}
export const DevelopmentPlanSchema =
  SchemaFactory.createForClass(DevelopmentPlan);
DevelopmentPlanSchema.index(
  { organizationId: 1, 'person.id': 1 },
  {
    name: 'performance_development_active_idx',
    unique: true,
    partialFilterExpression: { status: 'active' },
  },
);
DevelopmentPlanSchema.index(
  { organizationId: 1, managerId: 1 },
  { name: 'performance_development_manager_idx' },
);

@Schema({ timestamps: true, collection: 'performance_development_templates' })
export class DevelopmentTemplate {
  @Prop(required(String))
  organizationId: string;

  @Prop(required(String))
  name: string;

  @Prop(nullable(String))
  description: string | null;

  @Prop({
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
  })
  status: 'draft' | 'published' | 'archived';

  /** `pick`: the person chooses one or two. `all`: they do every goal. */
  @Prop({ type: String, enum: ['pick', 'all'], default: 'pick' })
  mode: 'pick' | 'all';

  @Prop({ type: [Object], default: [] })
  goals: GoalDraft[];
}
export const DevelopmentTemplateSchema =
  SchemaFactory.createForClass(DevelopmentTemplate);
DevelopmentTemplateSchema.index(
  { organizationId: 1, status: 1 },
  { name: 'performance_development_template_idx' },
);
