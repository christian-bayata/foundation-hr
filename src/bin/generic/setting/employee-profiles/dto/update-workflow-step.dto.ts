import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DueDate } from '../enum/employee-profile.enum';

export class CompletionRequirementTaskDto {
  @IsString({ message: 'Task step must be a string.' })
  step: string;

  @IsBoolean({ message: 'isCompleted must be a boolean.' })
  @IsOptional()
  isCompleted: boolean;
}

export class UpdateWorkflowStepDto {
  @IsString({ message: 'Step name must be a string.' })
  @MaxLength(120, { message: 'Step name must be at most 120 characters.' })
  @IsOptional()
  stepName?: string;

  @IsString({ message: 'Responsible party must be a string.' })
  @MaxLength(120, {
    message: 'Responsible party must be at most 120 characters.',
  })
  @IsOptional()
  responsibleParty?: string;

  @IsString({ message: 'Task type must be a string.' })
  @MaxLength(120, { message: 'Task type must be at most 120 characters.' })
  @IsOptional()
  taskType?: string;

  @IsEnum(DueDate, { message: 'Due date is not valid.' })
  @IsOptional()
  dueDate?: DueDate;

  @IsString({ message: 'Instructions must be a string.' })
  @MaxLength(2000, { message: 'Instructions must be at most 2000 characters.' })
  @IsOptional()
  instructions?: string;

  @IsArray({ message: 'Attachment URLs must be an array.' })
  @ArrayUnique({ message: 'Attachment URLs must not contain duplicates.' })
  @IsUrl({}, { each: true, message: 'One or more attachment URLs are invalid.' })
  @IsOptional()
  attachmentUrls?: string[];

  @IsArray({ message: 'Completion requirements must be an array.' })
  @ValidateNested({ each: true })
  @Type(() => CompletionRequirementTaskDto)
  @IsOptional()
  completionRequirements?: CompletionRequirementTaskDto[];
}
