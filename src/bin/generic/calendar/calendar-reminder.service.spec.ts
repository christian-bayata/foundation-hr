import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { CalendarReminderService } from './calendar-reminder.service';

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const NOW = new Date('2026-12-08T07:40:00.000Z');

const person = (email: string) => ({
  firstName: 'Ada',
  email,
  isEmployeeRecord: false,
  isTerminated: false,
});

const meeting = (overrides: Record<string, any> = {}) => ({
  _id: 'event-1',
  organizationId: 'org-1',
  title: 'Standup',
  startDateTime: new Date('2026-12-01T08:00:00.000Z'),
  endDateTime: new Date('2026-12-01T09:00:00.000Z'),
  recurrence: 'daily',
  utcOffsetMinutes: 60,
  reminderSentFor: null,
  createdByUserId: 'host',
  createdByEmail: 'host@example.com',
  invitees: [
    { inviteeId: 'host', isHost: true, rsvp: null },
    { inviteeId: 'declined', isHost: false, rsvp: 'no' },
  ],
  ...overrides,
});

describe('CalendarReminderService', () => {
  const repository = {
    findAll: jest.fn<AnyPromiseFn>(),
    claimReminder: jest.fn<AnyPromiseFn>(),
  };
  const directory = { resolve: jest.fn<AnyPromiseFn>() };
  const notifications = {
    dispatch: jest.fn<AnyPromiseFn>(),
    companyName: jest.fn<AnyPromiseFn>().mockResolvedValue('Acme'),
    emailAllowed: jest
      .fn<AnyPromiseFn>()
      .mockImplementation(async (_type: unknown, who: any) => ({
        adminUserIds: who.adminUserIds ?? [],
        employeeIds: [],
        employeeEmails: [],
      })),
  };
  const email = { brevoEmailDispatcher: jest.fn<AnyPromiseFn>() };
  let service: CalendarReminderService;

  beforeEach(() => {
    jest.clearAllMocks();
    repository.claimReminder.mockResolvedValue(true);
    directory.resolve.mockResolvedValue(
      new Map([['host', person('host@example.com')]]),
    );
    service = new CalendarReminderService(
      repository as any,
      directory as any,
      {} as any,
      notifications as any,
      email as any,
    );
  });

  it("should remind for today's occurrence, skipping those who declined", async () => {
    repository.findAll.mockResolvedValue([meeting()]);

    await service.sendDueReminders(NOW);

    expect(repository.claimReminder).toHaveBeenCalledWith(
      'event-1',
      new Date('2026-12-01T08:00:00.000Z'),
      new Date('2026-12-08T08:00:00.000Z'),
    );
    expect(directory.resolve).toHaveBeenCalledWith('org-1', ['host']);
    expect(notifications.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserIds: ['host'],
        includeAdmins: false,
        message: 'Reminder: "Standup" starts at 9:00AM on 2026-12-08.',
      }),
    );
    expect(email.brevoEmailDispatcher).toHaveBeenCalledTimes(1);
    expect(email.brevoEmailDispatcher).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Reminder: Standup',
        fromName: 'Acme via Foundation HR',
        text: expect.stringContaining('When: 8 December 2026, 9:00AM'),
      }),
    );
  });

  it('should remind for weekday meetings on weekdays only', async () => {
    repository.findAll.mockResolvedValue([meeting({ recurrence: 'weekdays' })]);

    await service.sendDueReminders(new Date('2026-12-05T07:40:00.000Z'));
    expect(repository.claimReminder).not.toHaveBeenCalled();

    await service.sendDueReminders(new Date('2026-12-07T07:40:00.000Z'));
    expect(repository.claimReminder).toHaveBeenCalledWith(
      'event-1',
      new Date('2026-12-01T08:00:00.000Z'),
      new Date('2026-12-07T08:00:00.000Z'),
    );
  });

  it('should not remind early or twice', async () => {
    repository.findAll.mockResolvedValue([
      meeting({ reminderSentFor: new Date('2026-12-08T08:00:00.000Z') }),
      meeting({ startDateTime: new Date('2026-12-01T10:00:00.000Z') }),
    ]);

    await service.sendDueReminders(NOW);

    expect(repository.claimReminder).not.toHaveBeenCalled();
    expect(notifications.dispatch).not.toHaveBeenCalled();
  });
});
