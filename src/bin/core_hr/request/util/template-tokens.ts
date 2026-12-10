export const TEMPLATE_TOKEN_NAMES = [
  'employee_name',
  'first_name',
  'last_name',
  'employee_id',
  'email',
  'job_title',
  'department',
  'employment_type',
  'request_id',
  'today',
] as const;

export type TemplateTokens = Record<
  (typeof TEMPLATE_TOKEN_NAMES)[number],
  string | null
>;

export function emptyTemplateTokens(): TemplateTokens {
  return Object.fromEntries(
    TEMPLATE_TOKEN_NAMES.map((name) => [name, null]),
  ) as TemplateTokens;
}
