import { NotificationType } from './enum/notification.enum';
import {
  NotificationPreferenceCategory,
  NotificationPreferenceChannel,
} from './enum/notification-preference.enum';

export interface NotificationPreferences {
  channels: Record<NotificationPreferenceChannel, boolean>;
  categories: Record<NotificationPreferenceCategory, boolean>;
}

export const CHANNEL_KEYS = Object.values(NotificationPreferenceChannel);
export const CATEGORY_KEYS = Object.values(NotificationPreferenceCategory);

/** Everything is on for a new account. */
export function defaultNotificationPreferences(): NotificationPreferences {
  return {
    channels: Object.fromEntries(
      CHANNEL_KEYS.map((key) => [key, true]),
    ) as NotificationPreferences['channels'],
    categories: Object.fromEntries(
      CATEGORY_KEYS.map((key) => [key, true]),
    ) as NotificationPreferences['categories'],
  };
}

/**
 * Stored preferences laid over the defaults, so accounts created before this
 * existed, and keys added later, read as on.
 */
export function resolveNotificationPreferences(
  stored?: Partial<{
    channels: Partial<Record<string, unknown>>;
    categories: Partial<Record<string, unknown>>;
  }> | null,
): NotificationPreferences {
  const preferences = defaultNotificationPreferences();
  for (const key of CHANNEL_KEYS) {
    if (typeof stored?.channels?.[key] === 'boolean') {
      preferences.channels[key] = stored.channels[key] as boolean;
    }
  }
  for (const key of CATEGORY_KEYS) {
    if (typeof stored?.categories?.[key] === 'boolean') {
      preferences.categories[key] = stored.categories[key] as boolean;
    }
  }
  return preferences;
}

/**
 * Which toggle controls each notification type. A type mapped to null has no
 * category toggle; only the channel toggles apply to it. Every type must be
 * listed, so a new one cannot be added without choosing its toggle.
 *
 * attendance, payrollAndPayslips, trainingAndDevelopment, performance and
 * productTips have no sender yet; their keys are stored and will be mapped
 * here when those modules send notifications.
 */
export const NOTIFICATION_TYPE_PREFERENCE: Record<
  NotificationType,
  NotificationPreferenceCategory | null
> = {
  [NotificationType.LEAVE_REQUEST_APPROVED]:
    NotificationPreferenceCategory.LEAVE_MANAGEMENT,
  [NotificationType.LEAVE_REQUEST_REJECTED]:
    NotificationPreferenceCategory.LEAVE_MANAGEMENT,
  [NotificationType.REQUEST_SUBMITTED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.REQUEST_STEP_UPDATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.REQUEST_APPROVED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.REQUEST_REJECTED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.REQUEST_CANCELLED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.REQUEST_NUDGED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.OFFBOARDING_INITIATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.OFFBOARDING_CHECKLIST_UPDATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.OFFBOARDING_DOCUMENT_UPDATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.OFFBOARDING_COMPLETED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.EXIT_REQUEST_NUDGED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.ONBOARDING_CREATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.ONBOARDING_STEP_UPDATED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.ONBOARDING_CANCELLED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.ONBOARDING_NUDGED]:
    NotificationPreferenceCategory.TASKS_AND_REQUESTS,
  [NotificationType.ONBOARDING_PROFILE_UPDATED]:
    NotificationPreferenceCategory.SYSTEM_UPDATES,
  [NotificationType.EMPLOYEE_INVITED]: null,
  [NotificationType.MEETING_REMINDER]: null,
  [NotificationType.BROADCAST]:
    NotificationPreferenceCategory.COMPANY_ANNOUNCEMENTS,
  [NotificationType.ACCOUNT_PASSWORD_CHANGED]:
    NotificationPreferenceCategory.SYSTEM_UPDATES,
  [NotificationType.ACCOUNT_DEVICE_REMOVED]:
    NotificationPreferenceCategory.SYSTEM_UPDATES,
  [NotificationType.ACCOUNT_TWO_FACTOR_ENABLED]:
    NotificationPreferenceCategory.SYSTEM_UPDATES,
  [NotificationType.ACCOUNT_TWO_FACTOR_DISABLED]:
    NotificationPreferenceCategory.SYSTEM_UPDATES,
};
