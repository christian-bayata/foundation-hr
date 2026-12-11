import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const required = (label: string) =>
  IsNotEmpty({ message: `${label} is required.` });

export const TextField = (label: string) =>
  applyDecorators(
    IsString({ message: `${label} must be a string.` }),
    Matches(/\S/, { message: `${label} is required.` }),
    MaxLength(2000, {
      message: `${label} must be at most 2000 characters.`,
    }),
    required(label),
  );

// Long text is the only optional kind of field.
export const OptionalTextarea = (label: string) =>
  applyDecorators(
    IsString({ message: `${label} must be a string.` }),
    MaxLength(2000, {
      message: `${label} must be at most 2000 characters.`,
    }),
    IsOptional(),
  );

export const DateField = (label: string) =>
  applyDecorators(
    IsDateString({}, { message: `${label} must be a valid date.` }),
    Matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: `${label} must be in YYYY-MM-DD format.`,
    }),
    required(label),
  );

export const DropdownField = (label: string, options: Record<string, string>) =>
  applyDecorators(
    IsEnum(options, { message: `${label} is not valid.` }),
    required(label),
  );

export const NumberField = (label: string) =>
  applyDecorators(
    Type(() => Number),
    IsNumber({}, { message: `${label} must be a number.` }),
    required(label),
  );
