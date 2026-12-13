import { AppException } from '../../../../common/response/app-exception';
import { RequestType } from '../../../generic/setting/request-management/enum/request-management.enum';
import { getRequestFormDefinition } from './request-form.registry';
import { RequestFormFieldType } from './request-form.types';

/** One field of a request type's form, as stored. */
export interface StoredFormField {
  key: string;
  label: string;
  type: RequestFormFieldType;
  required: boolean;
  options?: string[];
}

export interface FormFieldInput {
  key?: string;
  label: string;
  type: RequestFormFieldType;
  required: boolean;
  options?: string[];
}

export const FORM_FIELD_TYPES: RequestFormFieldType[] = [
  'text',
  'textarea',
  'dropdown',
  'date',
  'number',
  'file',
];

const MAX_TEXT_LENGTH = 2000;
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

const fail = (message: string): never => {
  throw new AppException(message, 400);
};

/** What a built-in type starts with. Other types start with no fields. */
export const defaultFieldsFor = (type: string): StoredFormField[] => {
  const definition = getRequestFormDefinition(type as RequestType);
  const fields = definition?.extendedFields ?? definition?.fields ?? [];
  return fields.map((field) => toStoredField(field));
};

/** The same field with only what is stored: options for dropdowns only. */
export const toStoredField = (field: StoredFormField): StoredFormField => ({
  key: field.key,
  label: field.label,
  type: field.type,
  required: field.required,
  ...(field.type === 'dropdown' ? { options: [...(field.options ?? [])] } : {}),
});

const keyFromLabel = (label: string): string => {
  const words = label.match(/[A-Za-z0-9]+/g) ?? [];
  const key = words
    .map((word, index) =>
      index === 0
        ? word.charAt(0).toLowerCase() + word.slice(1)
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join('');
  return /^[A-Za-z]/.test(key) ? key : `field${key}`;
};

/**
 * A type's built-in form followed by the custom fields it had before fields
 * were editable. Lenient: a stored field is converted, never refused.
 */
export const convertLegacyFields = (
  builtIn: StoredFormField[],
  custom: { label?: string; type?: string; options?: string[] }[],
): StoredFormField[] => {
  const used = new Set(builtIn.map((field) => field.key));
  const added = custom.map((field) => {
    const label = (field.label ?? '').trim() || 'Field';
    const base = keyFromLabel(label);
    let key = base;
    for (let count = 2; used.has(key); count++) key = `${base}${count}`;
    used.add(key);
    const type = (field.type === 'select' ? 'dropdown' : field.type) as
      RequestFormFieldType | undefined;
    return toStoredField({
      key,
      label,
      type: type && FORM_FIELD_TYPES.includes(type) ? type : 'text',
      required: false,
      options: field.options ?? [],
    });
  });
  return [...builtIn, ...added];
};

/**
 * The ordered list an admin sends, checked and with a key for every field.
 * Existing fields keep the key they were sent with; new ones get one made
 * from the label.
 */
export const normaliseFields = (input: FormFieldInput[]): StoredFormField[] => {
  const used = new Set<string>();
  for (const field of input) {
    if (!field.key) continue;
    if (!KEY_PATTERN.test(field.key)) {
      fail(`Field key "${field.key}" is not valid.`);
    }
    if (used.has(field.key)) {
      fail(`Field key "${field.key}" is used more than once.`);
    }
    used.add(field.key);
  }

  return input.map((field) => {
    const label = field.label.trim();
    if (!label) fail('Every field needs a label.');
    if (!FORM_FIELD_TYPES.includes(field.type)) {
      fail(`Field type "${field.type}" is not valid.`);
    }

    const options = (field.options ?? []).map((option) => option.trim());
    if (field.type === 'dropdown') {
      if (options.length === 0 || options.some((option) => !option)) {
        fail(`"${label}" needs at least one option.`);
      }
      if (new Set(options).size !== options.length) {
        fail(`"${label}" has the same option more than once.`);
      }
    } else if (options.length > 0) {
      fail(`Only a dropdown field has options ("${label}").`);
    }

    let key = field.key;
    if (!key) {
      const base = keyFromLabel(label);
      key = base;
      for (let count = 2; used.has(key); count++) key = `${base}${count}`;
      used.add(key);
    }

    return toStoredField({
      key,
      label,
      type: field.type,
      required: field.required,
      options,
    });
  });
};

const isDate = (value: unknown): boolean =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}/.test(value) &&
  !Number.isNaN(Date.parse(value));

const valueProblem = (
  field: StoredFormField,
  value: unknown,
): string | null => {
  switch (field.type) {
    case 'text':
    case 'textarea':
      if (typeof value !== 'string') return 'must be text';
      return value.length > MAX_TEXT_LENGTH
        ? `must be at most ${MAX_TEXT_LENGTH} characters`
        : null;
    case 'dropdown':
      return typeof value === 'string' && (field.options ?? []).includes(value)
        ? null
        : 'must be one of the listed options';
    case 'date':
      return isDate(value) ? null : 'must be a date (YYYY-MM-DD)';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? null
        : 'must be a number';
    case 'file':
      return typeof value === 'string' ||
        (typeof value === 'object' &&
          typeof (value as { url?: unknown }).url === 'string')
        ? null
        : 'must be an uploaded file';
    default:
      return 'has an unsupported type';
  }
};

/** Details checked against the fields; empty values are dropped. */
export const validateDetails = (
  fields: StoredFormField[],
  details?: Record<string, unknown>,
): Record<string, unknown> => {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    fail('Request details must be an object.');
  }

  const cleaned = Object.fromEntries(
    Object.entries(details ?? {})
      .map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() : value,
      ])
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      ),
  );

  const problems: string[] = [];
  const known = new Set(fields.map((field) => field.key));
  for (const key of Object.keys(cleaned)) {
    if (!known.has(key))
      problems.push(`"${key}" is not a field of this request.`);
  }
  for (const field of fields) {
    const value = cleaned[field.key];
    if (value === undefined) {
      if (field.required) problems.push(`${field.label} is required.`);
      continue;
    }
    const problem = valueProblem(field, value);
    if (problem) problems.push(`${field.label} ${problem}.`);
  }

  if (problems.length > 0) {
    fail(`Request details are invalid: ${problems.join(' ')}`);
  }
  return cleaned;
};
