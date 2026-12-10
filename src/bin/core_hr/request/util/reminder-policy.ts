export const SLA_WORKING_DAYS = [1, 2, 3, 5, 10];
export const REMINDER_AFTER_DAYS = [1, 2, 4, 7];
export const ESCALATION_OPTIONS = ['next', 'hr', 'wait'] as const;
export const NOTIFY_REQUESTER_OPTIONS = [
  'every',
  'completed',
  'never',
] as const;
export const WEEKLY_DIGEST_OPTIONS = ['monday', 'friday', 'off'] as const;

export interface ReminderPolicy {
  slaWorkingDays: number;
  firstReminderAfterDays: number | null;
  secondReminderAfterDays: number | null;
  escalation: (typeof ESCALATION_OPTIONS)[number];
  notifyRequester: (typeof NOTIFY_REQUESTER_OPTIONS)[number];
  weeklyHrDigest: (typeof WEEKLY_DIGEST_OPTIONS)[number];
}

export const DEFAULT_REMINDER_POLICY: ReminderPolicy = {
  slaWorkingDays: 3,
  firstReminderAfterDays: 1,
  secondReminderAfterDays: 2,
  escalation: 'next',
  notifyRequester: 'every',
  weeklyHrDigest: 'monday',
};
