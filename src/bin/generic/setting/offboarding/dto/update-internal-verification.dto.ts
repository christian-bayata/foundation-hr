import { IsBoolean, IsNotEmpty } from 'class-validator';

export class UpdateInternalVerificationDto {
  @IsBoolean({
    message: 'Internal verification selected flag must be a boolean.',
  })
  @IsNotEmpty({ message: 'Internal verification selected flag is required.' })
  selected: boolean;
}
