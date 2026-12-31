import * as Joi from 'joi';
import {
  ContractDuration,
  EmployeeType,
  JobType,
  ProbationPeriod,
  WorkMode,
} from '../enum/employee.enum';

const mongoId = (label: string) =>
  Joi.string()
    .trim()
    .pattern(/^[a-f\d]{24}$/i)
    .messages({
      'string.pattern.base': `${label} must be a valid MongoDB ID.`,
    });

export const createEmployeeSchema = Joi.object({
  employeeType: Joi.string()
    .valid(...Object.values(EmployeeType))
    .optional()
    .allow('', null)
    .messages({
      'any.only': 'Invalid employee type.',
    }),
  firstName: Joi.string().trim().optional().allow('', null),
  lastName: Joi.string().trim().optional().allow('', null),
  middleName: Joi.string().trim().optional().allow('', null),
  employeeId: Joi.string().trim().optional().allow('', null),
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address.',
    'any.required': 'Email is required.',
  }),
  employmentDate: Joi.date().iso().optional().allow('', null).messages({
    'date.base': 'Employment date must be a valid date.',
  }),
  inviteId: Joi.string()
    .trim()
    .pattern(/^[a-f\d]{24}$/i)
    .optional()
    .allow('', null)
    .messages({
      'string.pattern.base': 'Invalid employee invite ID.',
    }),
  contractDuration: Joi.string()
    .valid(...Object.values(ContractDuration))
    .optional()
    .allow('', null)
    .messages({
      'any.only': 'Invalid contract duration.',
    }),
  jobType: Joi.string()
    .valid(...Object.values(JobType))
    .optional()
    .allow('', null)
    .messages({
      'any.only': 'Invalid employment type.',
    }),
  workMode: Joi.string()
    .valid(...Object.values(WorkMode))
    .optional()
    .allow('', null)
    .messages({
      'any.only': 'Invalid work mode.',
    }),
  probationPeriod: Joi.string()
    .valid(...Object.values(ProbationPeriod))
    .optional()
    .allow('', null)
    .messages({
      'any.only': 'Invalid probation period.',
    }),
  departmentCode: Joi.string().trim().optional().allow('', null),
  jobTitleCode: Joi.string().trim().optional().allow('', null),
  supervisor: Joi.alternatives()
    .try(
      Joi.string().trim().allow('', null),
      Joi.object({
        id: Joi.string().trim().required(),
        name: Joi.string().trim().optional().allow('', null),
        avatar: Joi.string().trim().optional().allow('', null),
      }).allow(null),
    )
    .optional(),
  supervisorId: Joi.string()
    .trim()
    .pattern(/^[a-f\d]{24}$/i)
    .optional()
    .allow('', null)
    .messages({
      'string.pattern.base': 'Line manager id must be a valid MongoDB ID.',
    }),
  lineManagerId: Joi.string()
    .trim()
    .pattern(/^[a-f\d]{24}$/i)
    .optional()
    .allow('', null)
    .messages({
      'string.pattern.base': 'Line manager id must be a valid MongoDB ID.',
    }),
  salary: Joi.number().optional().allow('', null),
  salaryCurrency: Joi.string().trim().optional().allow('', null),
  // For records only: never used to sign in or to send anything.
  personalEmail: Joi.string()
    .trim()
    .email({ tlds: { allow: false } })
    .optional()
    .allow('', null)
    .messages({
      'string.email': 'Personal email must be a valid email address.',
    }),
  // Checked in the service, where the stored value is known.
  contractDetails: Joi.object().unknown(true).optional(),
  req: Joi.any(),
});

export const createEmployeesSchema = Joi.object({
  employees: Joi.array()
    .items(Joi.object().unknown(true))
    .min(1)
    .max(200)
    .required()
    .messages({
      'array.base': 'Employees must be an array.',
      'array.min': 'At least one employee is required.',
      'array.max': 'You can add at most 200 employees at once.',
      'any.required': 'Employees are required.',
    }),
  req: Joi.any(),
});

export const updateEmployeeSchema = createEmployeeSchema
  .fork(['email'], (field) => field.optional().allow('', null))
  .keys({
    // Used when the employee is an HOD and their department changes.
    newRoleId: mongoId('New role id'),
    replacedHeads: Joi.array()
      .items(
        Joi.object({
          userId: mongoId('Replaced head user id').required(),
          newRoleId: mongoId('New role id').required(),
        }),
      )
      .optional(),
  });
