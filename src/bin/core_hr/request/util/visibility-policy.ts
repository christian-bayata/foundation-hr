export const RESTRICTED_VISIBLE_TO_OPTIONS = [
  'raiser_approvers_hr',
  'approvers_hr',
  'hr',
] as const;
export const KEEP_COMPLETED_YEARS_OPTIONS = [
  '1',
  '3',
  '5',
  '7',
  'forever',
] as const;
export const KEEP_WITHDRAWN_MONTHS_OPTIONS = [
  '3',
  '6',
  '12',
  'forever',
] as const;
export const ALLOW_EXPORT_OPTIONS = ['hr', 'hr_managers', 'none'] as const;

export interface VisibilityPolicy {
  restrictedVisibleTo: (typeof RESTRICTED_VISIBLE_TO_OPTIONS)[number];
  hideRestrictedFromLists: boolean;
  logViews: boolean;
  keepCompletedYears: (typeof KEEP_COMPLETED_YEARS_OPTIONS)[number];
  keepWithdrawnMonths: (typeof KEEP_WITHDRAWN_MONTHS_OPTIONS)[number];
  allowExport: (typeof ALLOW_EXPORT_OPTIONS)[number];
}

export const DEFAULT_VISIBILITY_POLICY: VisibilityPolicy = {
  restrictedVisibleTo: 'raiser_approvers_hr',
  hideRestrictedFromLists: true,
  logViews: true,
  keepCompletedYears: '7',
  keepWithdrawnMonths: '12',
  allowExport: 'hr',
};
