import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { EmailService } from '../../../email/email.service';
import { buildMessage, longDate } from '../../../email/email';
import { UserRepository } from '../auth/repository/user.repository';
import {
  NotificationActionType,
  NotificationCategory,
  NotificationEntityType,
  NotificationType,
} from '../notification/enum/notification.enum';
import { NotificationService } from '../notification/notification.service';
import { CalendarDirectoryService } from './calendar-directory.service';
import {
  dateKeyAt,
  eventOffset,
  nextOccurrenceStart,
  timeAt,
} from './calendar.utility';
import { CalendarEventDocument } from './entity/calendar-event.schema';
import {
  CalendarRsvp,
  REMINDER_LEAD_MINUTES,
  REPEATING_RECURRENCES,
} from './enum/calendar.enum';
import { CalendarPerson } from './interface/calendar.interface';
import { CalendarEventRepository } from './repository/calendar-event.repository';

const CHECK_INTERVAL_MS = 60 * 1000;

/**
 * Checks every minute for meetings about to start. Nothing is queued ahead of
 * time, so a moved or removed meeting needs no rescheduling or cancelling.
 */
@Injectable()
export class CalendarReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CalendarReminderService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(CalendarEventRepository)
    private readonly calendarEventRepository: CalendarEventRepository,
    @Inject(CalendarDirectoryService)
    private readonly directory: CalendarDirectoryService,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(NotificationService)
    private readonly notificationService: NotificationService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => void this.sendDueReminders(),
      CHECK_INTERVAL_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  async sendDueReminders(now: Date = new Date()): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;

    try {
      const horizon = new Date(now.getTime() + REMINDER_LEAD_MINUTES * 60_000);
      const events = await this.calendarEventRepository.findAll(
        {
          startDateTime: { $lte: horizon },
          $or: [
            { recurrence: { $in: REPEATING_RECURRENCES } },
            { startDateTime: { $gt: now } },
          ],
        },
        { startDateTime: 1 },
      );

      for (const event of events) {
        const start = nextOccurrenceStart(event, now);

        if (
          !start ||
          start > horizon ||
          event.reminderSentFor?.getTime() === start.getTime()
        ) {
          continue;
        }

        try {
          const claimed = await this.calendarEventRepository.claimReminder(
            String(event._id),
            event.startDateTime,
            start,
          );

          if (claimed) {
            await this.remind(event, start);
          }
        } catch (error: unknown) {
          this.logger.error(
            `Failed to send reminder for meeting ${String(event._id)}`,
            error as Error,
          );
        }
      }
    } catch (error: unknown) {
      this.logger.error('Failed to check meeting reminders', error as Error);
    } finally {
      this.running = false;
    }
  }

  private async remind(
    event: CalendarEventDocument,
    start: Date,
  ): Promise<void> {
    const inviteeIds = (event.invitees ?? [])
      .filter((invitee) => invitee.rsvp !== CalendarRsvp.NO)
      .map((invitee) => invitee.inviteeId);
    const people = await this.directory.resolve(
      event.organizationId,
      inviteeIds,
    );
    const recipients = [...people].filter(([, person]) => !person.isTerminated);

    if (recipients.length === 0) {
      return;
    }

    const offset = eventOffset(event);
    const when = `${timeAt(start, offset)} on ${dateKeyAt(start, offset)}`;
    // The invitee id is the inbox: an employee id lands in the employee feed,
    // an admin user id in the admin feed.
    const recipientUserIds = recipients.map(([id]) => id);

    await this.notificationService.dispatch({
      organizationId: event.organizationId,
      type: NotificationType.MEETING_REMINDER,
      category: NotificationCategory.CALENDAR,
      message: `Reminder: "${event.title}" starts at ${when}.`,
      createdByUserId: event.createdByUserId,
      createdByEmail: event.createdByEmail,
      actor: { name: 'FoundationHR' },
      entity: {
        type: NotificationEntityType.CALENDAR_EVENT,
        id: String(event._id),
      },
      action: { type: NotificationActionType.VIEW },
      recipientUserIds,
      includeAdmins: false,
    });

    const emailable = new Set(
      (
        await this.notificationService.emailAllowed(
          NotificationType.MEETING_REMINDER,
          { adminUserIds: recipientUserIds },
        )
      ).adminUserIds,
    );

    const company = await this.notificationService.companyName(
      event.organizationId,
    );
    const starts = `${longDate(new Date(dateKeyAt(start, offset)))}, ${timeAt(start, offset)}`;
    for (const [id, person] of recipients) {
      if (!person.email || !emailable.has(id)) {
        continue;
      }

      await this.emailService.brevoEmailDispatcher({
        to: person.email,
        from: 'Foundation HR <no-reply@foundationhr.com>',
        ...buildMessage(
          {
            group: 'CO',
            subject: `Reminder: ${event.title}`,
            preview: starts,
            heading: event.title,
            blocks: [
              'Your meeting starts soon.',
              {
                facts: [
                  ['When', starts],
                  ...(event.location
                    ? [['Where', event.location] as const]
                    : []),
                ],
              },
            ],
            button: event.meetingLink ? 'Join the meeting' : 'Open my calendar',
          },
          {
            firstName: person.firstName,
            company,
            buttonUrl: event.meetingLink,
            canTurnOff: true,
          },
        ),
      });
    }
  }
}
