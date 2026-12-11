import {
  DateField,
  DropdownField,
  OptionalTextarea,
  TextField,
} from './field.decorators';
import { EmploymentLetterType } from './form-option.enums';

export class EmploymentLetterRequestDetailsDto {
  @DropdownField('Letter type', EmploymentLetterType)
  letterType: EmploymentLetterType;

  @TextField('Addressed to')
  addressedTo: string;

  @TextField('Purpose')
  purpose: string;

  @DateField('Needed by')
  neededBy: string;

  @OptionalTextarea('Note from employee')
  noteFromEmployee?: string;
}
