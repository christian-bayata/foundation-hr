import { DateField, DropdownField, OptionalTextarea } from './field.decorators';
import { PerformanceRating } from './form-option.enums';

export class ProbationConfirmationLetterDetailsDto {
  @DateField('Probation ended')
  probationEnded: string;

  @DateField('Confirmed from')
  confirmedFrom: string;

  @DropdownField('Performance rating', PerformanceRating)
  performanceRating: PerformanceRating;

  @OptionalTextarea("Line manager's summary")
  lineManagerSummary?: string;
}
