import {
  DateField,
  DropdownField,
  NumberField,
  OptionalTextarea,
} from './field.decorators';
import {
  PayrollPaymentMethod,
  ReimbursementCategory,
} from './form-option.enums';

export class ReimbursementDetailsDto {
  @DropdownField('Category', ReimbursementCategory)
  category: ReimbursementCategory;

  @NumberField('Amount')
  amount: number;

  @DateField('Date incurred')
  dateIncurred: string;

  @DropdownField('Pay with', PayrollPaymentMethod)
  payWith: PayrollPaymentMethod;

  @OptionalTextarea('What this was for')
  purpose?: string;
}
