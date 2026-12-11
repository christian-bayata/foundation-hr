import { DateField, DropdownField, OptionalTextarea } from './field.decorators';
import { ExtensionLength } from './form-option.enums';

export class EmploymentAgreementExtensionDetailsDto {
  @DateField('Current agreement ends')
  currentAgreementEnds: string;

  @DropdownField('Extend by', ExtensionLength)
  extendByMonths: ExtensionLength;

  @DateField('New end date')
  newEndDate: string;

  @OptionalTextarea('Reason for extension')
  reasonForExtension?: string;
}
