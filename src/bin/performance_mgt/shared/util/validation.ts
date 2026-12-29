import * as Joi from 'joi';
import { JoiValidationPipe } from '../../../../common/pipes/joi-validation.pipe';

export const valid = (schema: Joi.AnySchema) => new JoiValidationPipe(schema);

export const objectId = () =>
  Joi.string().hex().length(24).messages({
    'string.hex': '{{#label}} must be a valid id',
    'string.length': '{{#label}} must be a valid id',
  });
export const text = (max = 2000) => Joi.string().trim().min(1).max(max);
/** Optional free text; an empty string is stored as null. */
export const note = (max = 2000) =>
  Joi.string().trim().max(max).empty('').allow(null).default(null);
/** A note on an update: left out it stays as it is, empty or null it is cleared. */
export const changedNote = (max = 2000) =>
  Joi.any().custom((value, helpers) => {
    const result = note(max).validate(value);
    return result.error
      ? helpers.message({
          custom: `{{#label}} must be text of at most ${max} characters`,
        })
      : result.value;
  });
export const oneOf = (values: readonly string[] | Record<string, string>) =>
  Joi.string().valid(
    ...(Array.isArray(values) ? values : Object.values(values)),
  );
export const date = () => Joi.date().iso();
export const percent = () => Joi.number().min(0).max(100);
export const file = () =>
  Joi.object({
    name: text(200).required(),
    url: Joi.string()
      .uri({ scheme: ['https'] })
      .max(2000)
      .required(),
    size: Joi.number().min(0).allow(null),
  });

export const paging = {
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
  search: Joi.string().trim().max(120).empty(''),
};
/** Extra query keys are refused, as extra body keys are. */
export const query = (keys: Joi.SchemaMap = {}) => Joi.object(keys);
export const idQuery = (key: string, extra: Joi.SchemaMap = {}) =>
  Joi.object({ [key]: objectId().required(), ...extra });
export const reasonBody = (extra: Joi.SchemaMap = {}) =>
  Joi.object({ reason: text(1000).required(), ...extra });

export interface Paging {
  page: number;
  limit: number;
  search?: string;
}

/** Fields a list or export can leave out of its default set need a reason. */
export const exportKeys: Joi.SchemaMap = {
  includeRestricted: Joi.boolean().default(false),
  reason: Joi.string()
    .trim()
    .max(500)
    .when('includeRestricted', { is: true, then: Joi.required() }),
};
