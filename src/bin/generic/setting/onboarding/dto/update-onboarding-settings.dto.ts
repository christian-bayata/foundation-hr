import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ONBOARDING_DUE_DATES } from '../../employee-profiles/enum/employee-profile.enum';

export class UpdateOnboardingSettingsDto {
  @IsBoolean({ message: 'Welcome message enabled must be a boolean.' })
  @IsOptional()
  welcomeMessageEnabled?: boolean;

  @IsString({ message: 'Welcome message must be a string.' })
  @MaxLength(2000, {
    message: 'Welcome message must be at most 2000 characters.',
  })
  @IsOptional()
  welcomeMessage?: string;

  @IsBoolean({ message: 'Default duration enabled must be a boolean.' })
  @IsOptional()
  defaultDurationEnabled?: boolean;

  @IsIn(ONBOARDING_DUE_DATES, {
    message: `Default duration must be one of ${ONBOARDING_DUE_DATES.join(', ')}.`,
  })
  @IsOptional()
  defaultDuration?: string;
}
