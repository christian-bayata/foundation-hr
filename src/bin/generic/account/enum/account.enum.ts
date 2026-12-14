/**
 * The two kinds of account a person can hold under one login. A user with
 * both signs in once and gets adminAuth and employeeAuth together.
 */
export enum AccountType {
  ADMIN = 'admin',
  EMPLOYEE = 'employee',
}
