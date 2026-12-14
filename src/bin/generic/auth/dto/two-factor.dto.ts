import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { PHONE_MESSAGE, PHONE_PATTERN } from '../../account/account.constants';

export class TwoFactorDto {
  @IsString()
  @IsNotEmpty({ message: 'Phone is required.' })
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone: string;
}
