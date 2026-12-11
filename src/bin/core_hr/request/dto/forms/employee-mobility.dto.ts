import {
  DateField,
  DropdownField,
  OptionalTextarea,
  TextField,
} from './field.decorators';
import {
  TypeOfMove,
} from './form-option.enums';

export class EmployeeMobilityDetailsDto {
  @DropdownField('Type of move', TypeOfMove)
  typeOfMove: TypeOfMove;

  @TextField('New job title')
  newJobTitle: string;

  @TextField('New department')
  newDepartment: string;

  @TextField('New line manager')
  newLineManager: string;

  @DateField('Effective from')
  effectiveFrom: string;

  @OptionalTextarea('Justification')
  justification?: string;
}
