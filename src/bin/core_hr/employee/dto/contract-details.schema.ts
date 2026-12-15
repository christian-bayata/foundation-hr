import * as Joi from 'joi';
import {
  ContractInvoicing,
  ContractOption,
  ContractType,
} from '../enum/employee.enum';

/** The file object our upload returns, plus fileName. */
export const contractFileSchema = Joi.object({
  url: Joi.string().trim().required().messages({
    'any.required': 'Contract file url is required.',
  }),
  publicId: Joi.string().trim().required().messages({
    'any.required': 'Contract file publicId is required.',
  }),
  fileName: Joi.string().trim().required().messages({
    'any.required': 'Contract file name is required.',
  }),
  format: Joi.string().trim().optional().allow('', null),
  size: Joi.number().optional().allow(null),
}).messages({ 'object.base': 'Contract file must be an object.' });

/**
 * The full contractDetails rules, applied in the service once the stored
 * value is known (so PATCH can merge before checking).
 */
export const contractDetailsSchema = Joi.object({
  contractType: Joi.string()
    .valid(...Object.values(ContractType))
    .required()
    .messages({
      'any.only': 'Invalid contract type.',
      'any.required': 'Contract type is required.',
    }),
  contractId: Joi.string().trim().required().messages({
    'string.empty': 'Contract ID is required.',
    'any.required': 'Contract ID is required.',
  }),
  contractDate: Joi.date().iso().required().messages({
    'date.base': 'Contract date must be a valid date.',
    'date.format': 'Contract date must be a valid date.',
    'any.required': 'Contract date is required.',
  }),
  invoicing: Joi.string()
    .valid(...Object.values(ContractInvoicing))
    .required()
    .messages({
      'any.only': 'Invalid invoicing option.',
      'any.required': 'Invoicing is required.',
    }),
  contractOption: Joi.string()
    .valid(...Object.values(ContractOption))
    .required()
    .messages({
      'any.only': 'Invalid contract option.',
      'any.required': 'Contract option is required.',
    }),
  contractBody: Joi.when('contractOption', {
    is: ContractOption.FOUNDATION_HR,
    then: Joi.string().required().messages({
      'string.empty': 'Contract body is required.',
      'any.required': 'Contract body is required.',
    }),
    otherwise: Joi.valid(null).messages({
      'any.only': 'Contract body is only allowed for a Foundation HR contract.',
    }),
  }),
  finalContract: Joi.when('contractOption', {
    switch: [
      {
        is: ContractOption.OWN,
        then: contractFileSchema.required().messages({
          'any.required': 'Upload the contract file.',
          'object.base': 'Upload the contract file.',
        }),
      },
      {
        // Set when the contractor signs; the service keeps it null on create.
        is: ContractOption.FOUNDATION_HR,
        then: contractFileSchema.allow(null),
      },
    ],
    otherwise: Joi.valid(null).messages({
      'any.only': 'A contract file is not allowed for this contract option.',
    }),
  }),
  scopeOfWork: Joi.string().trim().required().messages({
    'string.empty': 'Scope of work is required.',
    'any.required': 'Scope of work is required.',
  }),
  contractFee: Joi.number().min(0).required().messages({
    'number.base': 'Contract fee must be a number.',
    'any.required': 'Contract fee is required.',
  }),
  contractFeeCurrency: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z]{3}$/)
    .required()
    .messages({
      'string.pattern.base': 'Contract fee currency must be a 3-letter code.',
      'string.empty': 'Contract fee currency is required.',
      'any.required': 'Contract fee currency is required.',
    }),
});
