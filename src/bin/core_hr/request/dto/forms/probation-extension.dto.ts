import { DateField, DropdownField, OptionalTextarea } from './field.decorators';
import { ProbationExtensionLength } from './form-option.enums';

export class ProbationExtensionDetailsDto {
  @DateField('Current probation ends')
  currentProbationEnds: string;

  @DropdownField('Extend by', ProbationExtensionLength)
  extendByMonths: ProbationExtensionLength;

  @DateField('New end date')
  newEndDate: string;

  @OptionalTextarea('Reason for extension')
  reasonForExtension?: string;
}
