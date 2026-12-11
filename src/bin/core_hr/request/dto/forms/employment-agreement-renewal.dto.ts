import { DateField, DropdownField, OptionalTextarea } from './field.decorators';
import { RenewalTerms } from './form-option.enums';

export class EmploymentAgreementRenewalDetailsDto {
  @DateField('Current agreement ends')
  currentAgreementEnds: string;

  @DateField('New start date')
  newStartDate: string;

  @DateField('New end date')
  newEndDate: string;

  @DropdownField('Terms changing', RenewalTerms)
  termsChanging: RenewalTerms;

  @OptionalTextarea('Reason for renewal')
  reasonForRenewal?: string;
}
