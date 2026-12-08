import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { AppException } from '../../../common/response/app-exception';
import { Test } from '@nestjs/testing';
import { CalendarService } from './calendar.service';
import { CalendarDirectoryService } from './calendar-directory.service';
import { JobTitleRepository } from '../../core_hr/organization/repository/job-title.repository';
import { OrganizationRepository } from '../../core_hr/organization/repository/organization.repository';
import { UserRoleRepository } from '../setting/access-control/repository/user-role.repository';
import { CalendarEventRepository } from './repository/calendar-event.repository';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import { UserRepository } from '../auth/repository/user.repository';
import { CalendarEventCategory } from './enum/calendar.enum';
import { CalendarView } from './enum/calendar.enum';
import { formatWeekdayMonthDay } from './calendar.utility';

const ORG_ID = '64f1b2c3d4e5f678901234ab';
const EVENT_ID = '64f1b2c3d4e5f678901234ac';
const EMPLOYEE_ID = '64f1b2c3d4e5f678901234ad';
const GUEST_ID = '64f1b2c3d4e5f678901234ae';
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

type AnyPromiseFn = (...args: any[]) => Promise<any>;

const user = {
  userId: 'usr123',
  email: 'admin@example.com',
  organizationId: ORG_ID,
  employeeId: EMPLOYEE_ID,
};

const buildEventDocument = (overrides: Record<string, any> = {}) => ({
  _id: EVENT_ID,
  organizationId: ORG_ID,
  title: 'Weekly Prep',
  description: null,
  startDateTime: new Date(TODAY),
  endDateTime: new Date(TODAY.getTime() + 2 * 60 * 60 * 1000),
  allDay: false,
  location: 'Conference room',
  category: CalendarEventCategory.MEETING,
  color: '#2196F3',
  invitees: [],
  createdByUserId: user.userId,
  createdByEmail: user.email,
  createdByName: 'John Doe',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const buildEmployee = (overrides: Record<string, any> = {}) => ({
  _id: EMPLOYEE_ID,
  organizationId: ORG_ID,
  employeeId: 'FHR0001',
  employeeUniqueId: 'E-0001',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  avatarUrl: null,
  personalDetails: { dateOfBirth: new Date(1990, 5, 15) },
  status: 'active',
  ...overrides,
});

function formatDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

describe('CalendarService', () => {
  let calendarEventRepository: {
    create: jest.Mock<AnyPromiseFn>;
    findById: jest.Mock<AnyPromiseFn>;
    updateById: jest.Mock<AnyPromiseFn>;
    deleteById: jest.Mock<AnyPromiseFn>;
    setRsvp: jest.Mock<AnyPromiseFn>;
    findAll: jest.Mock<AnyPromiseFn>;
  };
  let userRepository: {
    findUser: jest.Mock<AnyPromiseFn>;
  };
  let employeeRepository: {
    findById: jest.Mock<AnyPromiseFn>;
    findByOrganization: jest.Mock<AnyPromiseFn>;
  };
  let service: CalendarService;

  beforeEach(async () => {
    jest.clearAllMocks();

    calendarEventRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      updateById: jest.fn(),
      deleteById: jest.fn(),
      setRsvp: jest.fn(),
      findAll: jest.fn(),
    };
    employeeRepository = {
      findById: jest.fn<AnyPromiseFn>().mockResolvedValue(buildEmployee()),
      findByOrganization: jest.fn<AnyPromiseFn>().mockResolvedValue([
        buildEmployee(),
        buildEmployee({
          _id: GUEST_ID,
          firstName: 'Ada',
          email: 'ada@example.com',
          avatarUrl: 'https://cdn/ada.png',
          jobTitleCode: 'HOD',
        }),
      ]),
    };
    userRepository = {
      findUser: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        CalendarService,
        CalendarDirectoryService,
        {
          provide: JobTitleRepository,
          useValue: {
            findByOrganization: jest
              .fn<AnyPromiseFn>()
              .mockResolvedValue([{ code: 'HOD', name: 'Head of Department' }]),
          },
        },
        {
          provide: OrganizationRepository,
          useValue: {
            isOwner: jest.fn(async (_: string, id: string) => id === 'usr123'),
          },
        },
        {
          provide: UserRoleRepository,
          useValue: {
            findByUserAndOrganization: jest
              .fn<AnyPromiseFn>()
              .mockResolvedValue([]),
          },
        },
        { provide: CalendarEventRepository, useValue: calendarEventRepository },
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: UserRepository, useValue: userRepository },
      ],
    }).compile();

    service = module.get(CalendarService);
  });

  const addDto = {
    title: 'Weekly Prep',
    startDateTime: '2026-12-08T09:00:00.000+01:00',
    endDateTime: '2026-12-08T10:00:00.000+01:00',
    invitees: [{ inviteeId: EMPLOYEE_ID, isHost: true }],
  };

  const asGuest = {
    userId: GUEST_ID,
    email: 'guest@example.com',
    employeeId: GUEST_ID,
    organizationId: ORG_ID,
  };

  const withGuest = (overrides: Record<string, any> = {}) =>
    buildEventDocument({
      invitees: [
        { inviteeId: EMPLOYEE_ID, isHost: true, rsvp: null },
        { inviteeId: GUEST_ID, isHost: false, rsvp: 'maybe' },
      ],
      ...overrides,
    });

  const statusOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      return (error as AppException).getStatus();
    }
    return 200;
  };

  it('should always create a meeting with no replies yet', async () => {
    calendarEventRepository.create.mockResolvedValue(buildEventDocument());

    await service.addEvent(ORG_ID, user, {
      ...addDto,
      category: CalendarEventCategory.TRAINING,
    } as any);

    expect(calendarEventRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category: CalendarEventCategory.MEETING,
        recurrence: 'none',
        meetingLink: null,
        utcOffsetMinutes: 60,
        invitees: [{ inviteeId: EMPLOYEE_ID, isHost: true, rsvp: null }],
        createdByName: 'John Doe',
      }),
    );
  });

  it('should keep an all-day meeting on the day it was booked for', async () => {
    calendarEventRepository.create.mockResolvedValue(buildEventDocument());

    await service.addEvent(ORG_ID, user, {
      ...addDto,
      allDay: true,
      startDateTime: '2026-12-08T00:00:00.000+01:00',
      endDateTime: '2026-12-08T23:59:59.999+01:00',
    } as any);

    expect(calendarEventRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        startDateTime: new Date('2026-12-07T23:00:00.000Z'),
        endDateTime: new Date('2026-12-08T22:59:59.999Z'),
      }),
    );
  });

  it.each([
    ['no host', [{ inviteeId: EMPLOYEE_ID, isHost: false }]],
    [
      'two hosts',
      [
        { inviteeId: EMPLOYEE_ID, isHost: true },
        { inviteeId: GUEST_ID, isHost: true },
      ],
    ],
    ['an outsider', [{ inviteeId: 'someone-else', isHost: true }]],
  ])('should reject invitees with %s', async (_, invitees) => {
    const status = await statusOf(
      service.addEvent(ORG_ID, user, { ...addDto, invitees } as any),
    );

    expect(status).toBe(400);
    expect(calendarEventRepository.create).not.toHaveBeenCalled();
  });

  it('should reject end date time before start date time', async () => {
    await expect(
      service.addEvent(ORG_ID, user, {
        ...addDto,
        endDateTime: '2026-12-08T08:00:00.000+01:00',
      } as any),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('should return one entry per day of a daily meeting', async () => {
    calendarEventRepository.findAll.mockResolvedValue([
      withGuest({
        recurrence: 'daily',
        utcOffsetMinutes: 60,
        startDateTime: new Date('2026-12-02T08:00:00.000Z'),
        endDateTime: new Date('2026-12-02T09:00:00.000Z'),
      }),
    ]);

    const result = await service.listEvents(ORG_ID, user, {
      startDate: '2026-12-01',
      endDate: '2026-12-04',
    } as any);

    expect(result.count).toBe(3);
    expect(result.data.map((item) => item.dateLabel)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]);
    expect(result.data.every((item) => item.id === EVENT_ID)).toBe(true);
    expect((result.data[0] as any).invitees[1]).toMatchObject({
      firstName: 'Ada',
      avatar: 'https://cdn/ada.png',
      jobTitle: 'Head of Department',
      email: 'ada@example.com',
      rsvp: 'maybe',
    });
  });

  it('should skip weekends by the day in the meeting own offset', async () => {
    // 00:30 in Lagos is still the previous day in UTC.
    calendarEventRepository.findAll.mockResolvedValue([
      buildEventDocument({
        recurrence: 'weekdays',
        utcOffsetMinutes: 60,
        startDateTime: new Date('2026-12-03T23:30:00.000Z'),
        endDateTime: new Date('2026-12-04T00:00:00.000Z'),
      }),
    ]);

    const result = await service.listEvents(ORG_ID, user, {
      startDate: '2026-12-04',
      endDate: '2026-12-08',
    } as any);

    expect(result.data.map((item) => item.dateLabel)).toEqual([
      '2026-12-04',
      '2026-12-07',
      '2026-12-08',
    ]);
  });

  it('should start a weekday series on Monday when booked for a weekend', async () => {
    calendarEventRepository.create.mockResolvedValue(buildEventDocument());

    await service.addEvent(ORG_ID, user, {
      ...addDto,
      recurrence: 'weekdays',
      startDateTime: '2026-12-05T09:00:00.000+01:00',
      endDateTime: '2026-12-05T10:00:00.000+01:00',
    } as any);

    expect(calendarEventRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        startDateTime: new Date('2026-12-07T08:00:00.000Z'),
        endDateTime: new Date('2026-12-07T09:00:00.000Z'),
      }),
    );
  });

  it('should move a weekend start when a meeting becomes weekdays', async () => {
    const saturday = withGuest({
      utcOffsetMinutes: 60,
      startDateTime: new Date('2026-12-05T08:00:00.000Z'),
      endDateTime: new Date('2026-12-05T09:00:00.000Z'),
    });
    calendarEventRepository.findById.mockResolvedValue(saturday);
    calendarEventRepository.updateById.mockResolvedValue(saturday);

    await service.updateEvent(ORG_ID, user, {
      eventId: EVENT_ID,
      recurrence: 'weekdays',
    } as any);

    expect(calendarEventRepository.updateById).toHaveBeenCalledWith(
      EVENT_ID,
      expect.objectContaining({
        recurrence: 'weekdays',
        startDateTime: new Date('2026-12-07T08:00:00.000Z'),
        endDateTime: new Date('2026-12-07T09:00:00.000Z'),
      }),
    );
  });

  it('should add employee details to birthdays and skip former staff', async () => {
    calendarEventRepository.findAll.mockResolvedValue([]);
    const personalDetails = { dateOfBirth: new Date(1990, 0, 2) };
    employeeRepository.findByOrganization.mockResolvedValue([
      buildEmployee({ personalDetails, jobTitleCode: 'HOD' }),
      buildEmployee({
        _id: GUEST_ID,
        personalDetails,
        status: 'terminated',
      }),
    ]);

    const result = await service.listEvents(ORG_ID, user, {
      view: CalendarView.YEAR,
      date: '2026-01-01',
      includeBirthdays: 'true',
    } as any);

    expect(result.count).toBe(1);
    expect((result.data[0] as any).employee).toEqual({
      employeeId: EMPLOYEE_ID,
      firstName: 'John',
      lastName: 'Doe',
      avatar: null,
      jobTitle: 'Head of Department',
      email: 'john.doe@example.com',
    });
  });

  it('should retrieve a single event', async () => {
    const event = buildEventDocument();
    calendarEventRepository.findById.mockResolvedValue(event);

    const result = await service.retrieveEvent(ORG_ID, user, {
      eventId: EVENT_ID,
    });

    expect(result.id).toBe(EVENT_ID);
    expect(calendarEventRepository.findById).toHaveBeenCalledWith(
      ORG_ID,
      EVENT_ID,
    );
  });

  it('should throw 404 for missing event', async () => {
    calendarEventRepository.findById.mockResolvedValue(null);

    await expect(
      service.retrieveEvent(ORG_ID, user, { eventId: EVENT_ID }),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('should let the host edit and keep existing replies', async () => {
    calendarEventRepository.findById.mockResolvedValue(withGuest());
    calendarEventRepository.updateById.mockResolvedValue(withGuest());

    await service.updateEvent(ORG_ID, user, {
      eventId: EVENT_ID,
      meetingLink: 'https://meet.google.com/abc',
      invitees: [
        { inviteeId: EMPLOYEE_ID, isHost: true },
        { inviteeId: GUEST_ID, isHost: false },
      ],
    } as any);

    expect(calendarEventRepository.updateById).toHaveBeenCalledWith(EVENT_ID, {
      meetingLink: 'https://meet.google.com/abc',
      location: null,
      invitees: [
        { inviteeId: EMPLOYEE_ID, isHost: true, rsvp: null },
        { inviteeId: GUEST_ID, isHost: false, rsvp: 'maybe' },
      ],
    });
  });

  it('should let an invitee set only their own reply', async () => {
    calendarEventRepository.findById.mockResolvedValue(withGuest());
    calendarEventRepository.setRsvp.mockResolvedValue(withGuest());

    await service.updateEvent(ORG_ID, asGuest, {
      eventId: EVENT_ID,
      rsvp: 'yes',
    } as any);

    expect(calendarEventRepository.setRsvp).toHaveBeenCalledWith(
      EVENT_ID,
      [GUEST_ID, GUEST_ID],
      'yes',
    );
    expect(calendarEventRepository.updateById).not.toHaveBeenCalled();
  });

  it('should refuse edits from a guest and replies from outsiders', async () => {
    calendarEventRepository.findById.mockResolvedValue(withGuest());

    const edit = await statusOf(
      service.updateEvent(ORG_ID, asGuest, {
        eventId: EVENT_ID,
        title: 'Mine now',
        rsvp: 'yes',
      } as any),
    );
    const outsider = await statusOf(
      service.updateEvent(ORG_ID, { userId: 'x', email: 'x@example.com' }, {
        eventId: EVENT_ID,
        rsvp: 'yes',
      } as any),
    );

    expect([edit, outsider]).toEqual([403, 403]);
    expect(calendarEventRepository.updateById).not.toHaveBeenCalled();
    expect(calendarEventRepository.setRsvp).not.toHaveBeenCalled();
  });

  it('should show an employee only meetings they are part of', async () => {
    calendarEventRepository.findAll.mockResolvedValue([]);

    await service.listEvents(ORG_ID, asGuest, {} as any);

    expect(calendarEventRepository.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([
          {
            $or: [
              { createdByUserId: { $in: [GUEST_ID, GUEST_ID] } },
              { 'invitees.inviteeId': { $in: [GUEST_ID, GUEST_ID] } },
            ],
          },
        ]),
      }),
      { startDateTime: 1 },
    );
  });

  it('should stop employees opening or removing other meetings', async () => {
    calendarEventRepository.findById.mockResolvedValue(withGuest());
    const stranger = { userId: 'x', email: 'x@example.com' };

    const statuses = [
      await statusOf(
        service.retrieveEvent(ORG_ID, stranger, { eventId: EVENT_ID }),
      ),
      await statusOf(
        service.deleteEvent(ORG_ID, stranger, { eventId: EVENT_ID }),
      ),
      await statusOf(
        service.deleteEvent(ORG_ID, asGuest, { eventId: EVENT_ID }),
      ),
    ];

    expect(statuses).toEqual([404, 403, 403]);
    expect(calendarEventRepository.deleteById).not.toHaveBeenCalled();
  });

  it('should treat birthdays as read-only', async () => {
    const eventId = `birthday:${EMPLOYEE_ID}:2026-01-02`;

    const statuses = await Promise.all([
      statusOf(
        service.updateEvent(ORG_ID, user, { eventId, rsvp: 'yes' } as any),
      ),
      statusOf(service.deleteEvent(ORG_ID, user, { eventId })),
    ]);

    expect(statuses).toEqual([400, 400]);
  });

  it('should delete an event', async () => {
    const existing = buildEventDocument();
    calendarEventRepository.findById.mockResolvedValue(existing);
    calendarEventRepository.deleteById.mockResolvedValue(existing);

    const result = await service.deleteEvent(ORG_ID, user, {
      eventId: EVENT_ID,
    });

    expect(result).toEqual({ id: EVENT_ID });
    expect(calendarEventRepository.deleteById).toHaveBeenCalledWith(EVENT_ID);
  });

  it('should retrieve widget feed with today and tomorrow', async () => {
    const event = buildEventDocument();
    calendarEventRepository.findAll.mockResolvedValue([event]);
    employeeRepository.findByOrganization.mockResolvedValue([
      buildEmployee({
        personalDetails: {
          dateOfBirth: new Date(1990, TODAY.getMonth(), TODAY.getDate()),
        },
      }),
    ]);

    const result = await service.retrieveWidget(ORG_ID, user, {
      date: formatDate(TODAY),
    } as any);

    expect(result.today.label).toBe(formatWeekdayMonthDay(TODAY));
    expect(result.tomorrow.label).toBe('TOMORROW');
    expect(result.birthdayBanner.count).toBeGreaterThanOrEqual(0);
    expect(calendarEventRepository.findAll).toHaveBeenCalledTimes(2);
  });

  it('should retrieve birthdays in a range', async () => {
    employeeRepository.findByOrganization.mockResolvedValue([
      buildEmployee({
        personalDetails: {
          dateOfBirth: new Date(1990, TODAY.getMonth(), TODAY.getDate()),
        },
      }),
    ]);

    const result = await service.retrieveBirthdays(ORG_ID, {
      startDate: formatDate(TODAY),
      endDate: formatDate(TODAY),
    } as any);

    expect(result.count).toBe(1);
    expect(result.data[0].source).toBe('birthday');
  });
});
