import {
  DateField,
  DropdownField,
  TextField,
} from './field.decorators';
import {
  QueryNature,
} from './form-option.enums';

export class QueryRequestDetailsDto {
  @DropdownField('Nature of query', QueryNature)
  natureOfQuery: QueryNature;

  @DateField('Incident date')
  incidentDate: string;

  @DateField('Response due')
  responseDue: string;

  @TextField('Details of the query')
  queryDetails: string;
}
