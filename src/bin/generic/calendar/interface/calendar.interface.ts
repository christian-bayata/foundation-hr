import { CalendarEventCategory } from '../enum/calendar.enum';
import {
  CalendarRecurrence,
  CalendarRsvp,
  CalendarView,
} from '../enum/calendar.enum';

export interface CalendarEventCreator {
  userId: string;
  email: string;
  name: string | null;
}

export interface CalendarEventInvitee {
  isHost: boolean;
  inviteeId: string;
  firstName: string;
  lastName: string;
  avatar: string | null;
  avatarUrl: string | null;
  jobTitle: string | null;
  email: string | null;
  rsvp: CalendarRsvp | null;
}

/** An employee or admin account that can be invited to a meeting. */
export interface CalendarPerson {
  firstName: string;
  lastName: string;
  avatar: string | null;
  avatarUrl: string | null;
  jobTitle: string | null;
  email: string | null;
  isEmployeeRecord: boolean;
  isTerminated: boolean;
}

export interface CalendarEventView {
  id: string;
  title: string;
  description: string | null;
  startDateTime: string;
  endDateTime: string;
  allDay: boolean;
  location: string | null;
  meetingLink: string | null;
  recurrence: CalendarRecurrence;
  category: CalendarEventCategory;
  color: string;
  source: 'event';
  invitees: CalendarEventInvitee[];
  startTime: string | null;
  endTime: string | null;
  dateLabel: string | null;
  createdBy: CalendarEventCreator | null;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarBirthdayEmployee {
  employeeId: string;
  employeeName: string;
  email: string | null;
  avatar: string | null;
  avatarUrl: string | null;
  initials: string;
}

export interface CalendarBirthdayView {
  id: string;
  employeeId: string;
  employeeName: string;
  email: string | null;
  avatar: string | null;
  avatarUrl: string | null;
  initials: string;
  date: string;
  label: string;
  source: 'birthday';
}

export interface CalendarBirthdayItem {
  id: string;
  source: 'birthday';
  title: string;
  description: null;
  startDateTime: string;
  endDateTime: string;
  allDay: true;
  location: null;
  meetingLink: null;
  recurrence: null;
  category: CalendarEventCategory;
  color: string;
  startTime: null;
  endTime: null;
  dateLabel: string;
  createdBy: null;
  createdAt: string;
  updatedAt: string;
  employee: {
    employeeId: string;
    firstName: string | null;
    lastName: string | null;
    avatar: string | null;
    avatarUrl: string | null;
    jobTitle: string | null;
    email: string | null;
  };
}

export type CalendarTimelineItem = CalendarEventView | CalendarBirthdayItem;

export interface CalendarDayView {
  date: string;
  label: string;
  events: CalendarEventView[];
  birthdays: CalendarBirthdayView[];
}

export interface CalendarWidgetBirthdayEmployee extends CalendarBirthdayEmployee {}

export interface CalendarWidgetView {
  generatedAt: string;
  today: CalendarDayView;
  tomorrow: CalendarDayView;
  birthdayBanner: {
    count: number;
    employees: CalendarWidgetBirthdayEmployee[];
  };
}

export interface CalendarEventListView {
  data: CalendarTimelineItem[];
  count: number;
  range: {
    view: CalendarView;
    startDate: string;
    endDate: string;
  };
}

export interface CalendarBirthdayListView {
  data: CalendarBirthdayView[];
  count: number;
  page: number;
  limit: number;
  range: {
    startDate: string;
    endDate: string;
  };
}
