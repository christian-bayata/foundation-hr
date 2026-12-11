import {
  DateField,
  DropdownField,
  OptionalTextarea,
  TextField,
} from './field.decorators';
import { RightToWorkDocumentType } from './form-option.enums';

export class RightToWorkDetailsDto {
  @DropdownField('Document type', RightToWorkDocumentType)
  documentType: RightToWorkDocumentType;

  @TextField('Document number')
  documentNumber: string;

  @DateField('Issued on')
  issuedOn: string;

  @DateField('Expires')
  expiresOn: string;

  @OptionalTextarea('Note from employee')
  noteFromEmployee?: string;
}
