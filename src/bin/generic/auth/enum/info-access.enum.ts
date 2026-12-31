export enum InfoAccess {
  DIRECT_REPORTS_ONLY = 'direct_reports_only',
  /** Everyone in the admin's own department, whoever they report to. */
  DEPARTMENT = 'department',
  EVERYONE = 'everyone',
}
