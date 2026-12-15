import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { UserRepository } from '../auth/repository/user.repository';
import { ActivityLogRepository } from './activity-log.repository';
import { ActivityLogEmployee } from './activity-log.schema';

export interface ActivityLogEntry {
  organizationId: string;
  type: string;
  action: string;
  title: string;
  description: string;
  employee: ActivityLogEmployee;
  actor?: { userId: string; name: string | null } | null;
}

@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger(ActivityLogService.name);

  constructor(
    @Inject(ActivityLogRepository)
    private readonly repository: ActivityLogRepository,
    @Inject(UserRepository)
    private readonly userRepository: UserRepository,
  ) {}

  /** Writes an activity. A failure is logged and never fails the action it records. */
  async record(entry: ActivityLogEntry): Promise<void> {
    try {
      await this.repository.create({
        organizationId: entry.organizationId,
        type: entry.type,
        action: entry.action,
        title: entry.title,
        description: entry.description,
        employeeId: entry.employee.employeeId,
        employee: entry.employee,
        actor: entry.actor ?? null,
      });
    } catch (error: any) {
      this.logger.warn(`Could not log the activity: ${error?.message}`);
    }
  }

  /** The signed-in person as an activity actor, with their real name rather than their email. */
  async actorOf(
    user?: Pick<ICurrentUser, 'userId' | 'adminUserId' | 'email'> | null,
  ): Promise<{ userId: string; name: string | null } | null> {
    if (!user) return null;
    const userId = user.adminUserId ?? user.userId;
    return {
      userId,
      name: (await this.nameOf(userId)) ?? user.email ?? 'Unknown user',
    };
  }

  /** The employee as the activity shows them, kept in case the record is deleted later. */
  employeeSnapshot(employee: {
    _id: unknown;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    employeeId?: string | null;
    avatarUrl?: string | null;
    departmentCode?: string | null;
    jobTitleCode?: string | null;
  }): ActivityLogEmployee {
    return {
      employeeId: String(employee._id),
      employeeName:
        [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||
        employee.email ||
        'Unknown employee',
      employeeUniqueId: employee.employeeId ?? null,
      avatarUrl: employee.avatarUrl ?? null,
      departmentCode: employee.departmentCode ?? null,
      jobTitleCode: employee.jobTitleCode ?? null,
    };
  }

  async nameOf(userId: string): Promise<string | null> {
    try {
      const admin = await this.userRepository.findUser(
        { _id: userId },
        'firstName lastName',
      );
      const name = [admin?.firstName, admin?.lastName]
        .filter(Boolean)
        .join(' ');
      return name || null;
    } catch {
      return null;
    }
  }
}
