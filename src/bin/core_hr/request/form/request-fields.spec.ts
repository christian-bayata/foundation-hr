import { describe, it, expect } from '@jest/globals';
import { AppException } from '../../../../common/response/app-exception';
import { REQUEST_TYPES } from '../../../generic/setting/request-management/enum/request-management.enum';
import {
  defaultFieldsFor,
  normaliseFields,
  validateDetails,
} from './request-fields';

describe('normaliseFields', () => {
  it('keeps sent keys and makes new ones from the label', () => {
    const fields = normaliseFields([
      { key: 'reason', label: ' Why ', type: 'text', required: true },
      { label: 'Exit interview date', type: 'date', required: false },
      { label: 'Exit interview date', type: 'date', required: false },
    ]);

    expect(fields.map((field) => field.key)).toEqual([
      'reason',
      'exitInterviewDate',
      'exitInterviewDate2',
    ]);
    expect(fields[0].label).toBe('Why');
  });

  it('does not give a new field the key of one that exists', () => {
    const fields = normaliseFields([
      { label: 'Reason', type: 'text', required: true },
      { key: 'reason', label: 'Why', type: 'text', required: true },
    ]);

    expect(fields.map((field) => field.key)).toEqual(['reason2', 'reason']);
  });

  it.each([
    [
      'a repeated key',
      [
        { key: 'a', label: 'A', type: 'text', required: true },
        { key: 'a', label: 'B', type: 'text', required: true },
      ],
    ],
    [
      'a dropdown without options',
      [{ label: 'A', type: 'dropdown', required: true }],
    ],
    [
      'repeated options',
      [{ label: 'A', type: 'dropdown', options: ['x', 'x'], required: true }],
    ],
    [
      'options on a text field',
      [{ label: 'A', type: 'text', options: ['x'], required: true }],
    ],
    ['a blank label', [{ label: '  ', type: 'text', required: true }]],
    ['a bad key', [{ key: '1 a', label: 'A', type: 'text', required: true }]],
  ])('rejects %s', (_name, input) => {
    expect(() => normaliseFields(input as any)).toThrow(AppException);
  });

  it('stores options only for a dropdown', () => {
    const [text, dropdown] = normaliseFields([
      { label: 'A', type: 'text', required: true },
      { label: 'B', type: 'dropdown', options: ['x'], required: false },
    ]);

    expect(text).not.toHaveProperty('options');
    expect(dropdown.options).toEqual(['x']);
  });
});

describe('validateDetails', () => {
  const fields = normaliseFields([
    {
      key: 'reason',
      label: 'Reason',
      type: 'dropdown',
      options: ['A', 'B'],
      required: true,
    },
    { key: 'when', label: 'When', type: 'date', required: false },
    { key: 'amount', label: 'Amount', type: 'number', required: false },
    { key: 'note', label: 'Note', type: 'textarea', required: false },
    { key: 'receipt', label: 'Receipt', type: 'file', required: false },
  ]);

  it('accepts valid details, trims text and drops empty values', () => {
    expect(
      validateDetails(fields, {
        reason: 'A',
        when: '2026-02-01',
        amount: 10,
        note: '  hi ',
        receipt: 'https://x/y.pdf',
      }),
    ).toEqual({
      reason: 'A',
      when: '2026-02-01',
      amount: 10,
      note: 'hi',
      receipt: 'https://x/y.pdf',
    });
    expect(validateDetails(fields, { reason: 'B', when: '' })).toEqual({
      reason: 'B',
    });
  });

  it.each([
    ['a missing required field', {}],
    ['an option that is not listed', { reason: 'C' }],
    ['a bad date', { reason: 'A', when: '02/01/2026' }],
    ['text for a number', { reason: 'A', amount: '10' }],
    ['an unknown field', { reason: 'A', other: 'x' }],
  ])('rejects %s', (_name, details) => {
    expect(() => validateDetails(fields, details)).toThrow(
      'Request details are invalid',
    );
  });

  it('accepts anything for a form with no fields, but no values', () => {
    expect(validateDetails([], {})).toEqual({});
    expect(() => validateDetails([], { a: 'b' })).toThrow(AppException);
  });
});

describe('defaultFieldsFor', () => {
  it('gives every built-in type its form, with keys and required', () => {
    for (const type of REQUEST_TYPES) {
      const fields = defaultFieldsFor(type);
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        expect(field).toEqual(
          expect.objectContaining({
            key: expect.any(String),
            label: expect.any(String),
            required: expect.any(Boolean),
          }),
        );
        expect(field).not.toHaveProperty('placeholder');
      }
    }
  });

  it('starts another type with no fields', () => {
    expect(defaultFieldsFor('laptop_request')).toEqual([]);
  });
});
