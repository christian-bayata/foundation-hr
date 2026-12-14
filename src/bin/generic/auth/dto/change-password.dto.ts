import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Current password is required.' })
  currentPassword: string;

  @IsString()
  @IsNotEmpty({ message: 'New password is required.' })
  @MinLength(9, {
    message: 'Your new password must be more than 8 characters.',
  })
  @MaxLength(72, {
    message: 'Your new password must be 72 characters or fewer.',
  })
  newPassword: string;
}
