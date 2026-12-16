import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateLeaveCategoryDto {
  @IsString({ message: 'Leave category id must be a string.' })
  @IsNotEmpty({ message: 'Leave category id is required.' })
  id: string;

  @IsString({ message: 'Leave category must be a string.' })
  @MaxLength(120, {
    message: 'Leave category must be at most 120 characters.',
  })
  @IsOptional()
  label?: string;
}
