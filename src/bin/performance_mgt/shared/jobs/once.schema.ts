import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** The last time something was done for a key, so it is not done again too soon. */
@Schema({ collection: 'performance_once' })
export class PerformanceOnce {
  @Prop({ type: String, required: true })
  organizationId: string;

  @Prop({ type: String, required: true })
  key: string;

  @Prop({ type: Date, required: true })
  at: Date;
}

export const PerformanceOnceSchema =
  SchemaFactory.createForClass(PerformanceOnce);
PerformanceOnceSchema.index(
  { organizationId: 1, key: 1 },
  { name: 'performance_once_key_idx', unique: true },
);
