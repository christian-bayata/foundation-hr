import { DateField, OptionalTextarea, TextField } from './field.decorators';

export class ChangeOfAddressDetailsDto {
  @TextField('New address')
  newAddress: string;

  @TextField('City')
  city: string;

  @TextField('State')
  state: string;

  @DateField('Effective from')
  effectiveFrom: string;

  @OptionalTextarea('Note from employee')
  noteFromEmployee?: string;
}
