/** Where a notification can be delivered. The values are the API keys. */
export enum NotificationPreferenceChannel {
  IN_APP = 'inApp',
  EMAIL = 'email',
  PUSH = 'push',
}

/** The nine toggles on the notification settings screen. */
export enum NotificationPreferenceCategory {
  LEAVE_MANAGEMENT = 'leaveManagement',
  ATTENDANCE = 'attendance',
  PERFORMANCE = 'performance',
  TASKS_AND_REQUESTS = 'tasksAndRequests',
  PAYROLL_AND_PAYSLIPS = 'payrollAndPayslips',
  COMPANY_ANNOUNCEMENTS = 'companyAnnouncements',
  TRAINING_AND_DEVELOPMENT = 'trainingAndDevelopment',
  SYSTEM_UPDATES = 'systemUpdates',
  PRODUCT_TIPS = 'productTips',
}
