import { DateField, OptionalTextarea, TextField } from './field.decorators';

export class PerformanceImprovementPlanDetailsDto {
  @TextField('Area of concern')
  areaOfConcern: string;

  @TextField('Objectives')
  objectives: string;

  @TextField('Support provided')
  supportProvided: string;

  @DateField('Review date')
  reviewDate: string;

  @OptionalTextarea('Background')
  background?: string;
}
