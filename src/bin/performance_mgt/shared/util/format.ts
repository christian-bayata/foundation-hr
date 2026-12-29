export const DAY_MS = 86_400_000;

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const matches = (search: string | undefined, ...fields: unknown[]) =>
  !search ||
  fields.some((field) =>
    String(field ?? '')
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

export const addDays = (value: Date, days: number): Date =>
  new Date(value.getTime() + days * DAY_MS);

/** Whole days from one date to another; negative when `to` is earlier. */
export const daysBetween = (from: Date, to: Date): number =>
  Math.floor((to.getTime() - from.getTime()) / DAY_MS);

/** A date-only deadline lasts until the end of that day. */
export const endOfDay = (value: Date): Date => {
  const end = new Date(value);
  end.setUTCHours(23, 59, 59, 999);
  return end;
};

export const round = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

export const share = (part: number, whole: number): number =>
  whole > 0 ? round((part / whole) * 100) : 0;

export const average = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export function paginate<T>(items: T[], page: number, limit: number) {
  return {
    items: items.slice((page - 1) * limit, page * limit),
    meta: meta(items.length, page, limit),
  };
}

export const meta = (total: number, page: number, limit: number) => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
});

export interface CsvFile {
  fileName: string;
  contentType: 'text/csv';
  content: string;
}

/**
 * Builds a CSV. Text starting with a formula character is prefixed, so a
 * spreadsheet never runs something an employee typed.
 */
export function toCsv(
  fileName: string,
  rows: Record<string, unknown>[],
  columns?: string[],
): CsvFile {
  const keys = columns ?? Object.keys(rows[0] ?? {});
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    let out = value instanceof Date ? value.toISOString() : String(value);
    if (/^[=+\-@\t\r]/.test(out)) out = `'${out}`;
    return /[",\n\r]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
  };
  return {
    fileName: `${fileName.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`,
    contentType: 'text/csv',
    content: [
      keys.join(','),
      ...rows.map((row) => keys.map((k) => cell(row[k])).join(',')),
    ].join('\n'),
  };
}
