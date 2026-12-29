import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Settings } from './settings.defaults';

@Schema({
  timestamps: true,
  collection: 'performance_settings',
  minimize: false,
})
export class PerformanceSettings {
  @Prop({ type: String, required: true })
  organizationId: string;

  /** Only the sections someone changed. The rest follow the product defaults. */
  @Prop({ type: Object, default: {} })
  sections: Partial<Settings>;
}
export const PerformanceSettingsSchema =
  SchemaFactory.createForClass(PerformanceSettings);
PerformanceSettingsSchema.index(
  { organizationId: 1 },
  { name: 'performance_settings_org_idx', unique: true },
);

export type QuestionSetStatus = 'draft' | 'published' | 'archived';

export interface Question {
  id: string;
  text: string;
  type: 'rating' | 'written';
  competencyId: string | null;
  required: boolean;
}

@Schema({ timestamps: true, collection: 'performance_question_sets' })
export class QuestionSet {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
  })
  status: QuestionSetStatus;

  @Prop({ type: [Object], default: [] })
  questions: Question[];

  @Prop({ type: String, default: null })
  createdById: string | null;
}
export const QuestionSetSchema = SchemaFactory.createForClass(QuestionSet);
QuestionSetSchema.index(
  { organizationId: 1, status: 1 },
  { name: 'performance_question_set_org_idx' },
);

@Schema({ timestamps: true, collection: 'performance_competencies' })
export class Competency {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: null })
  description: string | null;
}
export const CompetencySchema = SchemaFactory.createForClass(Competency);
CompetencySchema.index(
  { organizationId: 1, name: 1 },
  { name: 'performance_competency_name_idx', unique: true },
);
