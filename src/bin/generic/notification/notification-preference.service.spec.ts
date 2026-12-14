import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import { NotificationPreferenceService } from './notification-preference.service';
import { NotificationService } from './notification.service';
import { NotificationType } from './enum/notification.enum';
import {
  NotificationPreferenceCategory as Category,
  NotificationPreferenceChannel as Channel,
} from './enum/notification-preference.enum';
import {
  CATEGORY_KEYS,
  CHANNEL_KEYS,
  NOTIFICATION_TYPE_PREFERENCE,
  defaultNotificationPreferences,
  resolveNotificationPreferences,
} from './notification-preference.constants';
import { AccountType } from '../account/enum/account.enum';

type Fn = (...args: any[]) => Promise<any>;

// Admin user ids and employee ids are different documents with different ids.
const ADMIN = '64f1b2c3d4e5f678901234a1';
const EMPLOYEE = '64f1b2c3d4e5f678901234a2';
const ORG = '64f1b2c3d4e5f678901234a3';

const off = (over: Record<string, any>) => ({
  notificationPreferences: over,
});

describe('notification preferences', () => {
  describe('defaults', () => {
    it('has exactly the 3 channels and 9 categories, all on', () => {
      const defaults = defaultNotificationPreferences();

      expect(Object.keys(defaults.channels).sort()).toEqual(
        ['email', 'inApp', 'push'].sort(),
      );
      expect(Object.keys(defaults.categories).sort()).toEqual(
        [
          'leaveManagement',
          'attendance',
          'performance',
          'tasksAndRequests',
          'payrollAndPayslips',
          'companyAnnouncements',
          'trainingAndDevelopment',
          'systemUpdates',
          'productTips',
        ].sort(),
      );
      expect(
        [
          ...Object.values(defaults.channels),
          ...Object.values(defaults.categories),
        ].every(Boolean),
      ).toBe(true);
    });

    it('lays stored values over the defaults and ignores junk', () => {
      const resolved = resolveNotificationPreferences({
        channels: { email: false, sms: false, push: 'no' },
        categories: { leaveManagement: false },
      });

      expect(resolved.channels).toEqual({
        inApp: true,
        email: false,
        push: true,
      });
      expect(resolved.categories.leaveManagement).toBe(false);
      expect(resolved.categories.attendance).toBe(true);
      expect(resolveNotificationPreferences(null)).toEqual(
        defaultNotificationPreferences(),
      );
    });

    it('maps every notification type, and only to real categories', () => {
      for (const type of Object.values(NotificationType)) {
        expect(type in NOTIFICATION_TYPE_PREFERENCE).toBe(true);
        const category = NOTIFICATION_TYPE_PREFERENCE[type];
        expect(category === null || CATEGORY_KEYS.includes(category)).toBe(
          true,
        );
      }
      expect(CHANNEL_KEYS).toEqual(['inApp', 'email', 'push']);
    });

    it('routes each module to its toggle', () => {
      const map = NOTIFICATION_TYPE_PREFERENCE;
      expect(map[NotificationType.LEAVE_REQUEST_APPROVED]).toBe(
        Category.LEAVE_MANAGEMENT,
      );
      expect(map[NotificationType.LEAVE_REQUEST_REJECTED]).toBe(
        Category.LEAVE_MANAGEMENT,
      );
      expect(map[NotificationType.REQUEST_NUDGED]).toBe(
        Category.TASKS_AND_REQUESTS,
      );
      expect(map[NotificationType.BROADCAST]).toBe(
        Category.COMPANY_ANNOUNCEMENTS,
      );
      expect(map[NotificationType.ACCOUNT_PASSWORD_CHANGED]).toBe(
        Category.SYSTEM_UPDATES,
      );
      expect(map[NotificationType.ACCOUNT_DEVICE_REMOVED]).toBe(
        Category.SYSTEM_UPDATES,
      );
      expect(map[NotificationType.ACCOUNT_TWO_FACTOR_ENABLED]).toBe(
        Category.SYSTEM_UPDATES,
      );
      expect(map[NotificationType.ACCOUNT_TWO_FACTOR_DISABLED]).toBe(
        Category.SYSTEM_UPDATES,
      );
      expect(map[NotificationType.MEETING_REMINDER]).toBeNull();
    });
  });

  describe('NotificationPreferenceService', () => {
    let admins: Record<string, any>;
    let employees: Record<string, any>;
    let userRepository: Record<string, jest.Mock<Fn>>;
    let employeeRepository: Record<string, jest.Mock<Fn>>;
    let service: NotificationPreferenceService;

    beforeEach(() => {
      admins = { [ADMIN]: { _id: ADMIN, email: 'a@x.com' } };
      employees = { [EMPLOYEE]: { _id: EMPLOYEE, email: 'e@x.com' } };
      const find = (store: Record<string, any>) => async (where: any) => {
        const ids: string[] | undefined = where._id?.$in;
        const emails: string[] | undefined = where.email?.$in;
        return Object.values(store).filter(
          (doc) =>
            (!ids || ids.includes(String(doc._id))) &&
            (!emails || emails.includes(doc.email)),
        );
      };
      userRepository = {
        findUser: jest.fn<Fn>(async (where: any) => admins[where._id] ?? null),
        findMany: jest.fn<Fn>(find(admins)),
        updateUser: jest.fn<Fn>(async (where: any, data: any) => {
          Object.assign(admins[where._id], data);
        }),
      };
      employeeRepository = {
        findById: jest.fn<Fn>(async (id: string) => employees[id] ?? null),
        findMany: jest.fn<Fn>(find(employees)),
        updateById: jest.fn<Fn>(async (id: string, data: any) => {
          Object.assign(employees[id], data);
        }),
      };
      service = new NotificationPreferenceService(
        userRepository as any,
        employeeRepository as any,
      );
    });

    it('reads defaults for an account that has never saved any', async () => {
      expect(await service.get(AccountType.ADMIN, ADMIN)).toEqual(
        defaultNotificationPreferences(),
      );
    });

    it('writes one toggle and returns the full object, leaving the rest', async () => {
      const result = await service.update(AccountType.EMPLOYEE, EMPLOYEE, {
        categories: { leaveManagement: false },
      });

      expect(result.categories.leaveManagement).toBe(false);
      expect(result.categories.attendance).toBe(true);
      expect(result.channels).toEqual({ inApp: true, email: true, push: true });
      expect(employees[EMPLOYEE].notificationPreferences).toEqual(result);
    });

    it('keeps admin and employee preferences apart', async () => {
      await service.update(AccountType.EMPLOYEE, EMPLOYEE, {
        categories: { leaveManagement: false },
      });

      expect(
        (await service.get(AccountType.ADMIN, ADMIN)).categories
          .leaveManagement,
      ).toBe(true);
      expect(admins[ADMIN].notificationPreferences).toBeUndefined();
    });

    it('filters ids per account: employee muted, admin still receives', async () => {
      employees[EMPLOYEE] = {
        ...employees[EMPLOYEE],
        ...off({ categories: { leaveManagement: false } }),
      };

      const allowed = await service.filterIds(
        [ADMIN, EMPLOYEE],
        Channel.IN_APP,
        Category.LEAVE_MANAGEMENT,
      );

      expect(allowed).toEqual([ADMIN]);
    });

    it('a channel off blocks every category, and null category checks the channel only', async () => {
      admins[ADMIN] = {
        ...admins[ADMIN],
        ...off({ channels: { email: false } }),
      };

      expect(
        await service.filterIds(
          [ADMIN],
          Channel.EMAIL,
          Category.TASKS_AND_REQUESTS,
        ),
      ).toEqual([]);
      expect(await service.filterIds([ADMIN], Channel.EMAIL, null)).toEqual([]);
      expect(
        await service.filterIds(
          [ADMIN],
          Channel.IN_APP,
          Category.TASKS_AND_REQUESTS,
        ),
      ).toEqual([ADMIN]);
    });

    it('keeps ids it cannot find, and tolerates ids that are not object ids', async () => {
      expect(
        await service.filterIds(['not-an-id'], Channel.IN_APP, null),
      ).toEqual(['not-an-id']);
      expect(
        await service.filterIds(
          ['64f1b2c3d4e5f678901234ff'],
          Channel.IN_APP,
          Category.LEAVE_MANAGEMENT,
        ),
      ).toEqual(['64f1b2c3d4e5f678901234ff']);
    });

    it('filters employee addresses by the employee account only', async () => {
      employees[EMPLOYEE] = {
        ...employees[EMPLOYEE],
        ...off({ channels: { email: false } }),
      };

      expect(
        await service.filterEmails(
          AccountType.EMPLOYEE,
          ['E@x.com', 'other@x.com'],
          Channel.EMAIL,
          Category.TASKS_AND_REQUESTS,
        ),
      ).toEqual(['other@x.com']);
      expect(
        await service.filterEmails(
          AccountType.ADMIN,
          ['a@x.com'],
          Channel.EMAIL,
          Category.TASKS_AND_REQUESTS,
        ),
      ).toEqual(['a@x.com']);
    });

    describe('what dispatch sends', () => {
      let notificationRepository: Record<string, jest.Mock<Fn>>;
      let deliveryRepository: Record<string, jest.Mock<Fn>>;
      let eventService: Record<string, jest.Mock<any>>;
      let notifications: NotificationService;

      beforeEach(() => {
        notificationRepository = {
          create: jest.fn<Fn>(async (data: any) => ({ _id: 'n1', ...data })),
        };
        deliveryRepository = {
          createMany: jest.fn<Fn>(async (rows: any[]) =>
            rows.map((row, index) => ({ _id: `d${index}`, ...row })),
          ),
          updateById: jest.fn<Fn>(async () => null),
        };
        eventService = {
          emitNotification: jest.fn<any>(() => true),
        };
        notifications = new NotificationService(
          {
            findById: jest.fn<Fn>(),
            findByOrganizationEmails: jest.fn<Fn>(async () => []),
          } as any,
          notificationRepository as any,
          deliveryRepository as any,
          {} as any,
          {} as any,
          {} as any,
          userRepository as any,
          eventService as any,
          service,
        );
      });

      const send = (type: NotificationType) =>
        notifications.dispatch({
          organizationId: ORG,
          type,
          category: 'leave' as any,
          message: 'm',
          createdByUserId: ADMIN,
          createdByEmail: 'a@x.com',
          recipientUserIds: [ADMIN, EMPLOYEE],
          includeAdmins: false,
        });
      const deliveredTo = () =>
        ((deliveryRepository.createMany.mock.calls[0]?.[0] ?? []) as any[]).map(
          (row) => row.recipientUserId,
        );

      it('sends to everyone while all toggles are on', async () => {
        await send(NotificationType.LEAVE_REQUEST_APPROVED);

        expect(deliveredTo()).toEqual([ADMIN, EMPLOYEE]);
        expect(eventService.emitNotification).toHaveBeenCalledTimes(2);
      });

      it('a category off sends nothing from that module to that account only', async () => {
        employees[EMPLOYEE] = {
          ...employees[EMPLOYEE],
          ...off({ categories: { leaveManagement: false } }),
        };

        await send(NotificationType.LEAVE_REQUEST_APPROVED);

        expect(deliveredTo()).toEqual([ADMIN]);
        expect(eventService.emitNotification).toHaveBeenCalledTimes(1);
        expect(eventService.emitNotification.mock.calls[0][0]).toBe(ADMIN);

        deliveryRepository.createMany.mockClear();
        await send(NotificationType.REQUEST_APPROVED);
        expect(deliveredTo()).toEqual([ADMIN, EMPLOYEE]);
      });

      it('the in-app channel off blocks every category, and email off does not', async () => {
        admins[ADMIN] = {
          ...admins[ADMIN],
          ...off({ channels: { inApp: false } }),
        };
        employees[EMPLOYEE] = {
          ...employees[EMPLOYEE],
          ...off({ channels: { email: false } }),
        };

        await send(NotificationType.BROADCAST);

        expect(deliveredTo()).toEqual([EMPLOYEE]);
      });

      it('push off changes nothing yet: it is stored for when push exists', async () => {
        admins[ADMIN] = {
          ...admins[ADMIN],
          ...off({ channels: { push: false } }),
        };

        await send(NotificationType.BROADCAST);

        expect(deliveredTo()).toEqual([ADMIN, EMPLOYEE]);
      });

      it('gates email by the same toggles', async () => {
        employees[EMPLOYEE] = {
          ...employees[EMPLOYEE],
          ...off({ categories: { tasksAndRequests: false } }),
        };

        const result = await notifications.emailAllowed(
          NotificationType.REQUEST_NUDGED,
          {
            adminUserIds: [ADMIN],
            employeeEmails: ['e@x.com', 'other@x.com'],
          },
        );

        expect(result.adminUserIds).toEqual([ADMIN]);
        expect(result.employeeEmails).toEqual(['other@x.com']);
      });
    });
  });
});
