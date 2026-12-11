import {
  DateField,
  DropdownField,
  OptionalTextarea,
  TextField,
} from './field.decorators';
import {
  StaffDataField,
} from './form-option.enums';

export class StaffDataUpdateDetailsDto {
  @DropdownField('Field to update', StaffDataField)
  fieldToUpdate: StaffDataField;

  @TextField('Current value')
  currentValue: string;

  @TextField('New value')
  newValue: string;

  @DateField('Effective from')
  effectiveFrom: string;

  @OptionalTextarea('Note from employee')
  noteFromEmployee?: string;
}
