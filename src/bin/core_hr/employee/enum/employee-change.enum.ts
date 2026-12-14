/** The kinds of change logged against an employee. Values match the dashboard activity types. */
export enum EmployeeChangeType {
  ROLE_CHANGE = 'role_change',
  PROMOTION = 'promotion',
  SALARY_CHANGE = 'salary_change',
}

export enum EmployeeChangeAction {
  PROMOTED = 'promoted',
  CHANGED = 'changed',
  INCREASED = 'increased',
  DECREASED = 'decreased',
}
