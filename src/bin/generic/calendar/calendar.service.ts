import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { QueryFilter } from 'mongoose';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { AppResponse } from '../../../common/response/app-response';
import { EmployeeDocument } from '../../core_hr/employee/entity/employee.schema';
import { EmployeeStatus } from '../../core_hr/employee/enum/employee.enum';
import { EmployeeRepository } from '../../core_hr/employee/repository/employee.repository';
import { CalendarEventDocument } from './entity/calendar-event.schema';
import {
  CalendarEventCategory,
  CalendarRecurrence,
  CalendarView,
  REPEATING_RECURRENCES,
} from './enum/calendar.enum';
import {
  CalendarBirthdayListView,
  CalendarBirthdayView,
  CalendarBirthdayItem,
  CalendarEventInvitee,
  CalendarEventListView,
  CalendarEventView,
  CalendarPerson,
  CalendarTimelineItem,
  CalendarWidgetView,
} from './interface/calendar.interface';
import { CalendarEventRepository } from './repository/calendar-event.repository';
import { UserRepository } from '../auth/repository/user.repository';
import { CalendarDirectoryService } from './calendar-directory.service';
import {
  CreateCalendarEventDto,
  ListCalendarEventQueryDto,
  RetrieveCalendarEventDto,
  UpdateCalendarEventDto,
  CalendarWidgetQueryDto,
  CalendarBirthdaysQueryDto,
} from './dto/calendar.dto';
import {
  addDays,
  defaultColorForCategory,
  endOfDay,
  endOfMonth,
  endOfWeek,
  endOfYear,
  formatDate,
  formatDateTime,
  formatWeekdayMonthDay,
  initialsFromName,
  parseDate,
  parseDateTime,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  dateKeyAt,
  dayBoundaryAt,
  eventOffset,
  msUntilWeekday,
  occurrencesBetween,
  Occurrence,
  timeAt,
  utcOffsetOf,
} from './calendar.utility';

const DEFAULT_BATCH = 1;
const DEFAULT_LIMIT = 10;
const BIRTHDAY_ID_PREFIX = 'birthday:';

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    @Inject(CalendarEventRepository)
    private readonly calendarEventRepository: CalendarEventRepository,
    @Inject(EmployeeRepository)
    private readonly employeeRepository: EmployeeRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
    @Inject(CalendarDirectoryService)
    private readonly directory: CalendarDirectoryService,
  ) {}

  async addEvent(
    organizationId: string,
    user: ICurrentUser,
    dto: CreateCalendarEventDto,
  ) {
    try {
      const startDateTime = parseDateTime(dto.startDateTime) as Date;
      const endDateTime = parseDateTime(dto.endDateTime) as Date;

      if (!startDateTime || !endDateTime) {
        AppResponse.error({
          message: 'Start and end date time must be valid.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      if (endDateTime.getTime() <= startDateTime.getTime()) {
        AppResponse.error({
          message: 'End date time must be after start date time.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const allDay = dto.allDay ?? false;
      const utcOffsetMinutes = utcOffsetOf(dto.startDateTime, startDateTime);
      const invitees = dto.invitees ?? [];

      await this.assertValidInvitees(organizationId, invitees);

      const createdBy = await this.resolveCreator(organizationId, user);
      // Holidays change how leave days are counted, so only admins add them.
      const isHoliday = dto.category === CalendarEventCategory.HOLIDAY;
      if (isHoliday) {
        await this.assertCanManageHolidays(organizationId, user);
      }
      const category = isHoliday
        ? CalendarEventCategory.HOLIDAY
        : CalendarEventCategory.MEETING;

      const event = await this.calendarEventRepository.create({
        organizationId,
        title: dto.title.trim(),
        description: dto.description ?? null,
        ...this.scheduleTimes(
          startDateTime,
          endDateTime,
          utcOffsetMinutes,
          allDay,
          dto.recurrence,
        ),
        utcOffsetMinutes,
        allDay,
        location: dto.location ?? null,
        meetingLink: dto.meetingLink ?? null,
        recurrence: dto.recurrence ?? CalendarRecurrence.NONE,
        category,
        color: dto.color ?? defaultColorForCategory(category),
        invitees: invitees.map((invitee) => ({
          isHost: invitee.isHost,
          inviteeId: invitee.inviteeId,
          rsvp: null,
        })),
        createdByUserId: createdBy.userId,
        createdByEmail: createdBy.email,
        createdByName: createdBy.name,
      });

      return await this.toSingleView(organizationId, event);
    } catch (error: unknown) {
      this.handleError(error, this.addEvent.name);
    }
  }

  async listEvents(
    organizationId: string,
    user: ICurrentUser,
    query: ListCalendarEventQueryDto,
  ): Promise<CalendarEventListView> {
    try {
      const range = this.resolveRange(query);
      const filters = await this.visibilityFilters(organizationId, user);

      if (query.category) {
        filters.push({ category: query.category });
      }

      if (query.search?.trim()) {
        const search = this.escapeRegex(query.search.trim());
        filters.push({
          $or: [
            { title: { $regex: search, $options: 'i' } },
            { description: { $regex: search, $options: 'i' } },
            { location: { $regex: search, $options: 'i' } },
          ],
        });
      }

      const data: CalendarTimelineItem[] = await this.findMeetings(
        organizationId,
        range.startDate,
        range.endDate,
        filters,
      );

      if (query.includeBirthdays === 'true') {
        data.push(
          ...(await this.findBirthdayItems(
            organizationId,
            range.startDate,
            range.endDate,
            query.search,
          )),
        );
        data.sort((a, b) => a.startDateTime.localeCompare(b.startDateTime));
      }

      return {
        data,
        count: data.length,
        range: {
          view: range.view,
          startDate: formatDate(range.startDate) as string,
          endDate: formatDate(range.endDate) as string,
        },
      };
    } catch (error: unknown) {
      this.handleError(error, this.listEvents.name);
    }
  }

  async retrieveEvent(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveCalendarEventDto,
  ): Promise<CalendarEventView> {
    try {
      const event = await this.findEventOrFail(organizationId, dto.eventId);
      const ownIds = this.identitiesOf(user);
      const isInvolved =
        this.isCreatorOrHost(event, ownIds) ||
        event.invitees.some((invitee) => ownIds.includes(invitee.inviteeId));

      if (
        !isInvolved &&
        !(await this.directory.isCalendarAdmin(organizationId, user.userId))
      ) {
        AppResponse.error({
          message: 'Calendar event not found',
          status: HttpStatus.NOT_FOUND,
        });
      }

      return await this.toSingleView(organizationId, event);
    } catch (error: unknown) {
      this.handleError(error, this.retrieveEvent.name);
    }
  }

  async updateEvent(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveCalendarEventDto & UpdateCalendarEventDto,
  ): Promise<CalendarEventView> {
    try {
      this.assertNotBirthday(dto.eventId);

      const event = await this.findEventOrFail(organizationId, dto.eventId);
      const ownIds = this.identitiesOf(user);
      const canEdit = this.isCreatorOrHost(event, ownIds);
      const hasEdits = Object.entries(dto).some(
        ([field, value]) =>
          field !== 'eventId' && field !== 'rsvp' && value !== undefined,
      );

      if (!canEdit && (hasEdits || dto.rsvp === undefined)) {
        AppResponse.error({
          message: 'Only the host can edit this meeting.',
          status: HttpStatus.FORBIDDEN,
        });
      }

      const invitees = dto.invitees ?? event.invitees;

      if (
        dto.rsvp !== undefined &&
        !invitees.some((invitee) => ownIds.includes(invitee.inviteeId))
      ) {
        AppResponse.error({
          message: 'Only an invitee can RSVP to this meeting.',
          status: HttpStatus.FORBIDDEN,
        });
      }

      let updated = event;

      if (hasEdits) {
        const changes = await this.buildChanges(organizationId, event, dto);
        updated =
          (await this.calendarEventRepository.updateById(
            String(event._id),
            changes,
          )) ?? event;
      }

      if (dto.rsvp !== undefined) {
        updated =
          (await this.calendarEventRepository.setRsvp(
            String(event._id),
            ownIds,
            dto.rsvp,
          )) ?? updated;
      }

      return await this.toSingleView(organizationId, updated);
    } catch (error: unknown) {
      this.handleError(error, this.updateEvent.name);
    }
  }

  async deleteEvent(
    organizationId: string,
    user: ICurrentUser,
    dto: RetrieveCalendarEventDto,
  ): Promise<{ id: string }> {
    try {
      this.assertNotBirthday(dto.eventId);

      const event = await this.findEventOrFail(organizationId, dto.eventId);

      if (
        !this.isCreatorOrHost(event, this.identitiesOf(user)) &&
        !(await this.directory.isCalendarAdmin(organizationId, user.userId))
      ) {
        AppResponse.error({
          message: 'Only the host or an HR admin can remove this meeting.',
          status: HttpStatus.FORBIDDEN,
        });
      }

      await this.calendarEventRepository.deleteById(String(event._id));

      this.logger.log(
        `Deleted calendar event ${String(event._id)} in org ${organizationId}`,
      );

      return { id: dto.eventId };
    } catch (error: unknown) {
      this.handleError(error, this.deleteEvent.name);
    }
  }

  async retrieveWidget(
    organizationId: string,
    user: ICurrentUser,
    query: CalendarWidgetQueryDto,
  ): Promise<CalendarWidgetView> {
    try {
      const anchor = query.date
        ? startOfDay(parseDate(query.date) as Date)
        : startOfDay(new Date());

      const todayStart = anchor;
      const todayEnd = endOfDay(anchor);
      const tomorrowStart = startOfDay(addDays(anchor, 1));
      const tomorrowEnd = endOfDay(tomorrowStart);

      const employees = await this.getActiveEmployeesWithDob(organizationId);
      const filters = await this.visibilityFilters(organizationId, user);

      const today = await this.buildDayView(
        organizationId,
        todayStart,
        todayEnd,
        employees,
        formatWeekdayMonthDay(anchor),
        filters,
      );
      const tomorrow = await this.buildDayView(
        organizationId,
        tomorrowStart,
        tomorrowEnd,
        employees,
        'TOMORROW',
        filters,
      );

      return {
        generatedAt: new Date().toISOString(),
        today,
        tomorrow,
        birthdayBanner: {
          count: today.birthdays.length,
          employees: today.birthdays.map((birthday) => ({
            employeeId: birthday.employeeId,
            employeeName: birthday.employeeName,
            email: birthday.email,
            avatar: birthday.avatar,
            avatarUrl: birthday.avatar,
            initials: birthday.initials,
          })),
        },
      };
    } catch (error: unknown) {
      this.handleError(error, this.retrieveWidget.name);
    }
  }

  async retrieveBirthdays(
    organizationId: string,
    query: CalendarBirthdaysQueryDto,
  ): Promise<CalendarBirthdayListView> {
    try {
      const batch = query.batch ?? DEFAULT_BATCH;
      const limit = query.limit ?? DEFAULT_LIMIT;

      const startDate =
        query.startDate != null
          ? (startOfDay(parseDate(query.startDate) as Date) as Date)
          : startOfDay(new Date());
      const endDate =
        query.endDate != null
          ? (endOfDay(parseDate(query.endDate) as Date) as Date)
          : endOfDay(startDate);

      if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) {
        AppResponse.error({
          message: 'Start and end date must be valid.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      const employees = await this.getActiveEmployeesWithDob(organizationId);
      const birthdays = this.getBirthdaysInRange(
        employees,
        startDate,
        endDate,
        undefined,
      ).sort(
        (a, b) =>
          new Date(a.date).getTime() - new Date(b.date).getTime() ||
          a.employeeName.localeCompare(b.employeeName),
      );

      const count = birthdays.length;
      const start = (batch - 1) * limit;
      const data = birthdays.slice(start, start + limit);

      return {
        data,
        count,
        page: batch,
        limit,
        range: {
          startDate: formatDate(startDate) as string,
          endDate: formatDate(endDate) as string,
        },
      };
    } catch (error: unknown) {
      this.handleError(error, this.retrieveBirthdays.name);
    }
  }

  private resolveRange(query: ListCalendarEventQueryDto): {
    view: CalendarView;
    startDate: Date;
    endDate: Date;
  } {
    if (query.startDate && query.endDate) {
      const start = startOfDay(parseDate(query.startDate) as Date);
      const end = endOfDay(parseDate(query.endDate) as Date);

      if (!start || !end || end.getTime() < start.getTime()) {
        AppResponse.error({
          message: 'Start and end date must be valid.',
          status: HttpStatus.BAD_REQUEST,
        });
      }

      return { view: CalendarView.DAY, startDate: start, endDate: end };
    }

    const view = query.view ?? CalendarView.DAY;
    const anchor = query.date ? (parseDate(query.date) as Date) : new Date();

    if (!anchor) {
      AppResponse.error({
        message: 'Date must be valid.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    switch (view) {
      case CalendarView.WEEK:
        return {
          view,
          startDate: startOfWeek(anchor),
          endDate: endOfWeek(anchor),
        };
      case CalendarView.MONTH:
        return {
          view,
          startDate: startOfMonth(anchor),
          endDate: endOfMonth(anchor),
        };
      case CalendarView.YEAR:
        return {
          view,
          startDate: startOfYear(anchor),
          endDate: endOfYear(anchor),
        };
      case CalendarView.DAY:
      default:
        return {
          view,
          startDate: startOfDay(anchor),
          endDate: endOfDay(anchor),
        };
    }
  }

  private async buildChanges(
    organizationId: string,
    event: CalendarEventDocument,
    dto: UpdateCalendarEventDto,
  ): Promise<Record<string, unknown>> {
    const startDateTime = dto.startDateTime
      ? (parseDateTime(dto.startDateTime) as Date)
      : event.startDateTime;
    const endDateTime = dto.endDateTime
      ? (parseDateTime(dto.endDateTime) as Date)
      : event.endDateTime;

    if (!startDateTime || !endDateTime) {
      AppResponse.error({
        message: 'Start and end date time must be valid.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    if (endDateTime.getTime() <= startDateTime.getTime()) {
      AppResponse.error({
        message: 'End date time must be after start date time.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const changes: Record<string, unknown> = {};
    const allDay = dto.allDay ?? event.allDay;

    if (
      dto.startDateTime ||
      dto.endDateTime ||
      dto.allDay != null ||
      dto.recurrence === CalendarRecurrence.WEEKDAYS
    ) {
      const offset = dto.startDateTime
        ? utcOffsetOf(dto.startDateTime, startDateTime)
        : eventOffset(event);

      changes.utcOffsetMinutes = offset;
      changes.allDay = allDay;
      Object.assign(
        changes,
        this.scheduleTimes(
          startDateTime,
          endDateTime,
          offset,
          allDay,
          dto.recurrence ?? event.recurrence,
        ),
      );
    }

    if (dto.title != null) {
      changes.title = dto.title.trim();
    }

    if (dto.description !== undefined) {
      changes.description = dto.description;
    }

    // A meeting is moved between a venue and a call by sending just the new one.
    if (dto.location !== undefined) {
      changes.location = dto.location;
      if (dto.location && dto.meetingLink === undefined) {
        changes.meetingLink = null;
      }
    }

    if (dto.meetingLink !== undefined) {
      changes.meetingLink = dto.meetingLink;
      if (dto.meetingLink && dto.location === undefined) {
        changes.location = null;
      }
    }

    if (dto.recurrence != null) {
      changes.recurrence = dto.recurrence;
    }

    if (dto.color !== undefined) {
      changes.color = dto.color;
    }

    if (dto.invitees) {
      await this.assertValidInvitees(organizationId, dto.invitees);

      const replies = new Map(
        event.invitees.map((invitee) => [invitee.inviteeId, invitee.rsvp]),
      );
      changes.invitees = dto.invitees.map((invitee) => ({
        isHost: invitee.isHost,
        inviteeId: invitee.inviteeId,
        rsvp: replies.get(invitee.inviteeId) ?? null,
      }));
    }

    return changes;
  }

  /** The times to store: whole days if all-day, never starting on a weekend. */
  private scheduleTimes(
    start: Date,
    end: Date,
    offset: number,
    allDay: boolean,
    recurrence?: CalendarRecurrence,
  ): { startDateTime: Date; endDateTime: Date } {
    const shift =
      recurrence === CalendarRecurrence.WEEKDAYS
        ? msUntilWeekday(start, offset)
        : 0;
    const startDateTime = new Date(start.getTime() + shift);
    const endDateTime = new Date(end.getTime() + shift);

    return allDay
      ? {
          startDateTime: dayBoundaryAt(startDateTime, offset, 'start'),
          endDateTime: dayBoundaryAt(endDateTime, offset, 'end'),
        }
      : { startDateTime, endDateTime };
  }

  private async assertCanManageHolidays(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<void> {
    if (
      !(await this.directory.isCalendarAdmin(
        organizationId,
        user.adminUserId ?? user.userId,
      ))
    ) {
      AppResponse.error({
        message: 'Only an owner or HR admin can add a public holiday.',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  private async assertValidInvitees(
    organizationId: string,
    invitees: { isHost: boolean; inviteeId: string }[],
  ): Promise<void> {
    if (invitees.filter((invitee) => invitee.isHost).length !== 1) {
      AppResponse.error({
        message: 'Exactly one invitee must be the host.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const ids = invitees.map((invitee) => invitee.inviteeId);

    if (new Set(ids).size !== ids.length) {
      AppResponse.error({
        message: 'Each invitee can only be added once.',
        status: HttpStatus.BAD_REQUEST,
      });
    }

    const people = await this.directory.resolve(organizationId, ids);

    if (people.size !== ids.length) {
      AppResponse.error({
        message: 'Every invitee must belong to your organization.',
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  private assertNotBirthday(eventId: string): void {
    if (eventId.startsWith(BIRTHDAY_ID_PREFIX)) {
      AppResponse.error({
        message: 'Birthdays are read-only.',
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }

  /**
   * The id the logged-in person appears under on a meeting. It follows the
   * `user-type` mode: the admin id in admin mode, the employee id in employee
   * mode, so a dual account never sees the other side's meetings.
   */
  private identitiesOf(user: ICurrentUser): string[] {
    return [user.userId];
  }

  private isCreatorOrHost(
    event: CalendarEventDocument,
    ownIds: string[],
  ): boolean {
    return (
      ownIds.includes(event.createdByUserId) ||
      event.invitees.some(
        (invitee) => invitee.isHost && ownIds.includes(invitee.inviteeId),
      )
    );
  }

  /** Everyone but an admin sees only meetings they created or are invited to. */
  private async visibilityFilters(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<QueryFilter<CalendarEventDocument>[]> {
    if (await this.directory.isCalendarAdmin(organizationId, user.userId)) {
      return [];
    }

    const ownIds = this.identitiesOf(user);

    return [
      {
        $or: [
          { createdByUserId: { $in: ownIds } },
          { 'invitees.inviteeId': { $in: ownIds } },
        ],
      },
    ];
  }

  /** One entry per occurrence that falls between the two dates. */
  private async findMeetings(
    organizationId: string,
    startDate: Date,
    endDate: Date,
    filters: QueryFilter<CalendarEventDocument>[] = [],
  ): Promise<CalendarEventView[]> {
    // Padded by a day each side: the exact day is decided per event below.
    const where: QueryFilter<CalendarEventDocument> = {
      organizationId,
      startDateTime: { $lte: addDays(endDate, 1) },
      $and: [
        {
          $or: [
            { recurrence: { $in: REPEATING_RECURRENCES } },
            { endDateTime: { $gte: addDays(startDate, -1) } },
          ],
        },
        ...filters,
      ],
    };

    const events = await this.calendarEventRepository.findAll(where, {
      startDateTime: 1,
    });
    const fromKey = formatDate(startDate) as string;
    const toKey = formatDate(endDate) as string;
    const people = await this.resolvePeople(organizationId, events);

    return events
      .flatMap((event) =>
        occurrencesBetween(event, fromKey, toKey).map((occurrence) =>
          this.toEventView(event, people, occurrence),
        ),
      )
      .sort((a, b) => a.startDateTime.localeCompare(b.startDateTime));
  }

  private async findBirthdayItems(
    organizationId: string,
    startDate: Date,
    endDate: Date,
    search?: string,
  ): Promise<CalendarBirthdayItem[]> {
    const [employees, jobTitles] = await Promise.all([
      this.getActiveEmployeesWithDob(organizationId),
      this.directory.jobTitleNames(organizationId),
    ]);
    const byId = new Map(
      employees.map((employee) => [String(employee._id), employee]),
    );

    return this.getBirthdaysInRange(employees, startDate, endDate, search).map(
      (birthday) => {
        const employee = byId.get(birthday.employeeId) as EmployeeDocument;
        const createdAt = formatDateTime(new Date(birthday.date)) as string;

        return {
          id: birthday.id,
          source: 'birthday',
          title: birthday.label,
          description: null,
          startDateTime: `${birthday.date}T00:00:00.000Z`,
          endDateTime: `${birthday.date}T23:59:59.999Z`,
          allDay: true,
          location: null,
          meetingLink: null,
          recurrence: null,
          category: CalendarEventCategory.OTHER,
          color: defaultColorForCategory(CalendarEventCategory.OTHER),
          startTime: null,
          endTime: null,
          dateLabel: birthday.date,
          createdBy: null,
          createdAt,
          updatedAt: createdAt,
          employee: {
            employeeId: birthday.employeeId,
            firstName: employee.firstName ?? null,
            lastName: employee.lastName ?? null,
            avatar: birthday.avatar,
            avatarUrl: birthday.avatar,
            jobTitle: employee.jobTitleCode
              ? (jobTitles.get(employee.jobTitleCode) ?? null)
              : null,
            email: birthday.email,
          },
        };
      },
    );
  }

  private async findEventOrFail(
    organizationId: string,
    eventId: string,
  ): Promise<CalendarEventDocument> {
    const event = await this.calendarEventRepository.findById(
      organizationId,
      eventId,
    );

    if (!event) {
      AppResponse.error({
        message: 'Calendar event not found',
        status: HttpStatus.NOT_FOUND,
      });
    }

    return event as CalendarEventDocument;
  }

  private async resolveCreator(
    organizationId: string,
    user: ICurrentUser,
  ): Promise<{ userId: string; email: string; name: string | null }> {
    let name: string | null = null;

    if (user.employeeId) {
      const employee = await this.employeeRepository.findById(user.employeeId);

      if (employee && employee.organizationId === organizationId) {
        name = this.getEmployeeName(employee);
      }
    }

    if (!name) {
      const account = await this.userRepository.findUser(
        { _id: user.userId },
        'firstName lastName',
      );
      name = account ? this.getEmployeeName(account) : null;
    }

    return {
      userId: user.userId,
      email: user.email,
      name,
    };
  }

  private async getActiveEmployeesWithDob(
    organizationId: string,
  ): Promise<EmployeeDocument[]> {
    const employees = await this.employeeRepository.findByOrganization(
      organizationId,
      'firstName lastName email avatarUrl personalDetails status jobTitleCode',
    );

    return employees.filter(
      (employee) =>
        (employee.status === EmployeeStatus.ACTIVE ||
          employee.status === EmployeeStatus.ON_LEAVE) &&
        employee.personalDetails?.dateOfBirth,
    );
  }

  private getBirthdaysInRange(
    employees: EmployeeDocument[],
    start: Date,
    end: Date,
    search?: string | null,
  ): CalendarBirthdayView[] {
    const searchTerm = search?.trim().toLowerCase();
    const birthdays: CalendarBirthdayView[] = [];
    const seen = new Set<string>();

    for (const employee of employees) {
      const dob = employee.personalDetails?.dateOfBirth;
      if (!dob) {
        continue;
      }

      const candidateDates = this.birthdayCandidateDates(dob, start, end);

      for (const date of candidateDates) {
        const key = `${String(employee._id)}:${date}`;
        if (seen.has(key)) {
          continue;
        }

        seen.add(key);

        const employeeName = this.getEmployeeName(employee);

        if (searchTerm && !employeeName.toLowerCase().includes(searchTerm)) {
          continue;
        }

        birthdays.push({
          id: `birthday:${String(employee._id)}:${date}`,
          employeeId: String(employee._id),
          employeeName,
          email: employee.email ?? null,
          avatar: employee.avatarUrl ?? null,
          avatarUrl: employee.avatarUrl ?? null,
          initials: initialsFromName(employee.firstName, employee.lastName),
          date,
          label: `${employeeName}’s Birthday`,
          source: 'birthday',
        });
      }
    }

    return birthdays;
  }

  private birthdayCandidateDates(dob: Date, start: Date, end: Date): string[] {
    const dates: string[] = [];
    const startYear = start.getFullYear();
    const endYear = end.getFullYear();

    for (let year = startYear; year <= endYear; year++) {
      let candidate = new Date(year, dob.getMonth(), dob.getDate());

      if (
        dob.getMonth() === 1 &&
        dob.getDate() === 29 &&
        candidate.getDate() !== 29
      ) {
        candidate = new Date(year, 1, 28);
      }

      if (
        candidate.getTime() >= start.getTime() &&
        candidate.getTime() <= end.getTime()
      ) {
        dates.push(formatDate(candidate) as string);
      }
    }

    return dates.sort();
  }

  private async buildDayView(
    organizationId: string,
    start: Date,
    end: Date,
    employees: EmployeeDocument[],
    label: string,
    filters: QueryFilter<CalendarEventDocument>[],
  ): Promise<{
    date: string;
    label: string;
    events: CalendarEventView[];
    birthdays: CalendarBirthdayView[];
  }> {
    return {
      date: formatDate(start) as string,
      label,
      events: await this.findMeetings(organizationId, start, end, filters),
      birthdays: this.getBirthdaysInRange(employees, start, end),
    };
  }

  private resolvePeople(
    organizationId: string,
    events: CalendarEventDocument[],
  ): Promise<Map<string, CalendarPerson>> {
    return this.directory.resolve(
      organizationId,
      events.flatMap((event) => [
        ...(event.invitees ?? []).map((invitee) => invitee.inviteeId),
        // Older meetings were saved without a creator name.
        ...(event.createdByName ? [] : [event.createdByUserId]),
      ]),
    );
  }

  private async toSingleView(
    organizationId: string,
    event: CalendarEventDocument,
  ): Promise<CalendarEventView> {
    const people = await this.resolvePeople(organizationId, [event]);

    return this.toEventView(event, people);
  }

  private toEventView(
    event: CalendarEventDocument,
    people: Map<string, CalendarPerson>,
    occurrence: Occurrence = {
      start: event.startDateTime,
      end: event.endDateTime,
    },
  ): CalendarEventView {
    const offset = eventOffset(event);
    const creator = people.get(event.createdByUserId);
    const invitees: CalendarEventInvitee[] = (event.invitees ?? []).map(
      (invitee) => {
        const person = people.get(invitee.inviteeId);

        return {
          isHost: invitee.isHost,
          inviteeId: invitee.inviteeId,
          firstName: person?.firstName ?? 'Unknown',
          lastName: person?.lastName ?? 'Employee',
          avatar: person?.avatar ?? null,
          avatarUrl: person?.avatar ?? null,
          jobTitle: person?.jobTitle ?? null,
          email: person?.email ?? null,
          rsvp: invitee.rsvp ?? null,
        };
      },
    );

    return {
      id: String(event._id),
      title: event.title,
      description: event.description ?? null,
      startDateTime: formatDateTime(occurrence.start) as string,
      endDateTime: formatDateTime(occurrence.end) as string,
      allDay: event.allDay,
      location: event.location ?? null,
      meetingLink: event.meetingLink ?? null,
      recurrence: event.recurrence ?? CalendarRecurrence.NONE,
      category: event.category,
      color: event.color ?? defaultColorForCategory(event.category),
      source: 'event',
      invitees,
      startTime: event.allDay ? null : timeAt(occurrence.start, offset),
      endTime: event.allDay ? null : timeAt(occurrence.end, offset),
      dateLabel: dateKeyAt(occurrence.start, offset),
      createdBy: {
        userId: event.createdByUserId,
        email: event.createdByEmail,
        name:
          event.createdByName ??
          (creator ? this.getEmployeeName(creator) : null),
      },
      createdAt: formatDateTime(event.createdAt) as string,
      updatedAt: formatDateTime(event.updatedAt) as string,
    };
  }

  private getEmployeeName(employee: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  }): string {
    return (
      `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
      employee.email ||
      'Unknown employee'
    );
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private handleError(error: unknown, method: string): never {
    const err = error as Error & { location?: string };
    err.location = `CalendarService.${method}`;
    AppResponse.error(err);
    throw error;
  }
}
