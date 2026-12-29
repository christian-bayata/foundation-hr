import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailService } from '../../../../email/email.service';
import { performanceMessageTemplate } from '../../../../email/template/performance-message.template';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationType,
} from '../../../generic/notification/enum/notification.enum';
import { NotificationService } from '../../../generic/notification/notification.service';
import { NotificationPreferenceService } from '../../../generic/notification/notification-preference.service';
import {
  NotificationPreferenceCategory,
  NotificationPreferenceChannel,
} from '../../../generic/notification/enum/notification-preference.enum';
import type { Actor } from '../access/actor';
import { OnceRepository } from '../jobs/jobs.service';
import type { Person } from '../people/people.service';
import { DAY_MS } from '../util/format';

export interface Message {
  title: string;
  message: string;
  entityId?: unknown;
  /** In-app is always sent; email is added unless set to false. */
  email?: boolean;
}

@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);

  constructor(
    private readonly notifications: NotificationService,
    private readonly preferences: NotificationPreferenceService,
    private readonly emails: EmailService,
    private readonly config: ConfigService,
    private readonly once: OnceRepository,
  ) {}

  /** Tells people something. Never throws, so it cannot undo the action. */
  async send(
    from: Actor | string,
    to: (Person | undefined | null)[],
    message: Message,
  ): Promise<void> {
    const organizationId =
      typeof from === 'string' ? from : from.organizationId;
    const people = [
      ...new Map(
        to.filter((p): p is Person => Boolean(p)).map((p) => [p.id, p]),
      ).values(),
    ];
    if (!people.length) return;

    try {
      await this.notifications.dispatch({
        organizationId,
        type: NotificationType.PERFORMANCE_UPDATE,
        category: NotificationCategory.PERFORMANCE,
        title: message.title,
        message: message.message,
        createdByUserId: typeof from === 'string' ? 'system' : from.id,
        createdByEmail: typeof from === 'string' ? 'system' : from.email,
        entity: {
          type: NotificationEntityType.PERFORMANCE,
          id: message.entityId ? String(message.entityId) : null,
        },
        action: { type: NotificationActionType.VIEW },
        recipientUserIds: people.map((person) => person.id),
        includeAdmins: false,
      });
      if (
        message.email === false ||
        !(await this.notifications.emailsEnabled(organizationId))
      )
        return;
      const wanted = new Set(
        await this.preferences.filterIds(
          people.map((person) => person.id),
          NotificationPreferenceChannel.EMAIL,
          NotificationPreferenceCategory.PERFORMANCE,
        ),
      );
      for (const person of people.filter((item) => wanted.has(item.id))) {
        await this.emails.emailDispatcher({
          to: person.email,
          from: this.config.get<string>('EMAIL_FROM') ?? '',
          subject: message.title,
          html: performanceMessageTemplate(
            person.name,
            message.title,
            message.message,
          ),
        });
      }
    } catch (error) {
      this.logger.error(`Could not send "${message.title}"`, error as Error);
    }
  }

  /**
   * Sends a reminder, skipping anyone already reminded about the same thing in
   * the window (24 hours unless given).
   *
   * @returns the people it went to
   */
  async remind(
    from: Actor | string,
    about: string,
    to: Person[],
    message: Message,
    withinMs = DAY_MS,
    now = new Date(),
  ): Promise<Person[]> {
    const organizationId =
      typeof from === 'string' ? from : from.organizationId;
    const due: Person[] = [];
    for (const person of new Map(to.map((p) => [p.id, p])).values()) {
      if (
        await this.once.claim(
          organizationId,
          `remind:${about}:${person.id}`,
          withinMs,
          now,
        )
      )
        due.push(person);
    }
    await this.send(from, due, message);
    return due;
  }
}
