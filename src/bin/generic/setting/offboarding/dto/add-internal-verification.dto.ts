import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AddInternalVerificationDto {
  @IsString({ message: 'Internal verification label must be a string.' })
  @IsNotEmpty({ message: 'Internal verification label is required.' })
  @MaxLength(120, {
    message: 'Internal verification label must be at most 120 characters.',
  })
  label: string;

  @IsString({ message: 'Internal verification description must be a string.' })
  @IsOptional()
  @MaxLength(240, {
    message: 'Internal verification description must be at most 240 characters.',
  })
  description?: string;
}
