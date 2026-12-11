import {
  DateField,
  DropdownField,
  OptionalTextarea,
  TextField,
} from './field.decorators';
import { AmendmentChangeType } from './form-option.enums';

export class EmploymentAgreementAmendmentDetailsDto {
  @DropdownField("What's changing", AmendmentChangeType)
  whatsChanging: AmendmentChangeType;

  @TextField('Current value')
  currentValue: string;

  @TextField('New value')
  newValue: string;

  @DateField('Effective from')
  effectiveFrom: string;

  @OptionalTextarea('Reason for this change')
  reasonForChange?: string;
}
