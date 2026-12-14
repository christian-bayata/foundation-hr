import { Inject, Injectable } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { AccountType } from '../account/enum/account.enum';
import { UserRepository } from '../auth/repository/user.repository';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import {
  NotificationPreferences,
  resolveNotificationPreferences,
} from './notification-preference.constants';
import {
  NotificationPreferenceCategory,
  NotificationPreferenceChannel,
} from './enum/notification-preference.enum';

/**
 * Notification preferences live on the account they belong to: the admin
 * (User) record or the employee record. The two are independent, so a manager
 * can mute leave on their employee account and still get it on their admin
 * account.
 */
@Injectable()
export class NotificationPreferenceService {
  constructor(
    @Inject(UserRepository) private readonly userRepository: UserRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
  ) {}

  /** The account's preferences, with defaults for anything not stored. */
  async get(
    accountType: AccountType,
    accountId: string,
  ): Promise<NotificationPreferences> {
    const stored =
      accountType === AccountType.ADMIN
        ? await this.userRepository.findUser(
            { _id: accountId },
            'notificationPreferences',
          )
        : await this.employeeRepository.findById(accountId);

    return resolveNotificationPreferences(
      (stored as any)?.notificationPreferences,
    );
  }

  /**
   * Apply a partial change, one toggle or several, and return the full set.
   * Only the keys sent are written.
   */
  async update(
    accountType: AccountType,
    accountId: string,
    patch: {
      channels?: Partial<Record<NotificationPreferenceChannel, boolean>>;
      categories?: Partial<Record<NotificationPreferenceCategory, boolean>>;
    },
  ): Promise<NotificationPreferences> {
    const current = await this.get(accountType, accountId);
    const next: NotificationPreferences = {
      channels: { ...current.channels, ...patch.channels },
      categories: { ...current.categories, ...patch.categories },
    };

    if (accountType === AccountType.ADMIN) {
      await this.userRepository.updateUser(
        { _id: accountId },
        { notificationPreferences: next },
      );
    } else {
      await this.employeeRepository.updateById(accountId, {
        notificationPreferences: next,
      });
    }

    return next;
  }

  /**
   * Of these recipient ids, the ones that still want this channel and
   * category. A recipient id is an admin user id or an employee id; the two
   * never collide. Ids that match no account stay in, so nothing is dropped
   * for a record this service cannot see.
   *
   * @param category - null for a notification that has no category toggle;
   * only the channel toggle applies then
   */
  async filterIds(
    ids: string[],
    channel: NotificationPreferenceChannel,
    category: NotificationPreferenceCategory | null,
  ): Promise<string[]> {
    const valid = [...new Set(ids.filter((id) => isValidObjectId(id)))];
    if (valid.length === 0) return ids;

    const [employees, admins] = await Promise.all([
      this.employeeRepository.findMany(
        { _id: { $in: valid } },
        'notificationPreferences',
      ),
      this.userRepository.findMany(
        { _id: { $in: valid } },
        'notificationPreferences',
      ),
    ]);

    const muted = new Set<string>();
    for (const account of [...employees, ...admins]) {
      if (!this.wants(account.notificationPreferences, channel, category)) {
        muted.add(String(account._id));
      }
    }

    return ids.filter((id) => !muted.has(id));
  }

  /**
   * Of these addresses, the ones whose account of the given type still wants
   * this channel and category. Addresses with no such account stay in.
   */
  async filterEmails(
    accountType: AccountType,
    emails: string[],
    channel: NotificationPreferenceChannel,
    category: NotificationPreferenceCategory | null,
  ): Promise<string[]> {
    const lowered = [
      ...new Set(emails.filter(Boolean).map((email) => email.toLowerCase())),
    ];
    if (lowered.length === 0) return emails;

    const accounts =
      accountType === AccountType.ADMIN
        ? await this.userRepository.findMany(
            { email: { $in: lowered } },
            'email notificationPreferences',
          )
        : await this.employeeRepository.findMany(
            { email: { $in: lowered } },
            'email notificationPreferences',
          );

    const muted = new Set<string>();
    for (const account of accounts) {
      if (!this.wants(account.notificationPreferences, channel, category)) {
        muted.add(String(account.email).toLowerCase());
      }
    }

    return emails.filter((email) => !muted.has(email?.toLowerCase()));
  }

  private wants(
    stored: unknown,
    channel: NotificationPreferenceChannel,
    category: NotificationPreferenceCategory | null,
  ): boolean {
    const preferences = resolveNotificationPreferences(stored as any);
    return (
      preferences.channels[channel] &&
      (category === null || preferences.categories[category])
    );
  }
}
