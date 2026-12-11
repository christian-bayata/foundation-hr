import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppException } from '../../../../common/response/app-exception';
import { RequestType } from '../../../generic/setting/request-management/enum/request-management.enum';
import {
  getRequestFormDefinition,
  getRequestFormDtoClass,
  hasRequestDetails,
} from './request-form.registry';
import { validateDetails } from './request-fields';
import type { StoredFormField } from './request-fields';
import { formatValidationErrors } from './request-validation.util';

@Injectable()
export class RequestFormValidatorService {
  /** Details checked against the fields of the organization's type. */
  validateFields(
    fields: StoredFormField[],
    details?: Record<string, unknown>,
  ): Record<string, unknown> {
    return validateDetails(fields, details);
  }

  /** The built-in shapes, for requests raised through /requests/add. */
  validate(
    requestType: RequestType,
    details?: Record<string, unknown>,
  ): Record<string, unknown> {
    const definition = getRequestFormDefinition(requestType);
    const dtoClass = getRequestFormDtoClass(requestType);

    if (!definition || !dtoClass) {
      throw new AppException('Request form is not available.', 400);
    }

    const cleaned = Object.fromEntries(
      Object.entries(details ?? {}).filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      ),
    );
    if (!hasRequestDetails(requestType, cleaned)) {
      throw new AppException('Request details are invalid: fields are missing.', 400);
    }

    const instance = plainToInstance(dtoClass, cleaned);
    const errors = validateSync(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      throw new AppException(formatValidationErrors(errors), 400);
    }

    const normalized: Record<string, unknown> = {};
    const fields = [
      ...definition.fields,
      ...(definition.extendedFields ?? []),
    ];
    for (const field of fields) {
      const value = cleaned[field.key];
      if (value === undefined) {
        continue;
      }

      normalized[field.key] = typeof value === 'string' ? value.trim() : value;
    }

    return normalized;
  }
}
