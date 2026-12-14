import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, ValidateNested } from 'class-validator';

export class NotificationChannelsDto {
  @IsOptional() @IsBoolean() inApp?: boolean;
  @IsOptional() @IsBoolean() email?: boolean;
  @IsOptional() @IsBoolean() push?: boolean;
}

export class NotificationCategoriesDto {
  @IsOptional() @IsBoolean() leaveManagement?: boolean;
  @IsOptional() @IsBoolean() attendance?: boolean;
  @IsOptional() @IsBoolean() performance?: boolean;
  @IsOptional() @IsBoolean() tasksAndRequests?: boolean;
  @IsOptional() @IsBoolean() payrollAndPayslips?: boolean;
  @IsOptional() @IsBoolean() companyAnnouncements?: boolean;
  @IsOptional() @IsBoolean() trainingAndDevelopment?: boolean;
  @IsOptional() @IsBoolean() systemUpdates?: boolean;
  @IsOptional() @IsBoolean() productTips?: boolean;
}

/** A partial body: send only the toggles being changed. */
export class UpdateNotificationPreferencesDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationChannelsDto)
  channels?: NotificationChannelsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationCategoriesDto)
  categories?: NotificationCategoriesDto;
}
