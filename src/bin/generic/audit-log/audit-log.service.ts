import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, isValidObjectId, Model } from 'mongoose';
import { Organization } from '../../core_hr/organization/entity/organization.schema';
import { Employee } from '../../core_hr/employee/entity/employee.schema';
import { User } from '../auth/entity/user.schema';
import { Role } from '../setting/access-control/entity/role.schema';
import { UserRole } from '../setting/access-control/entity/user-role.schema';
import { grantsAccess } from '../setting/access-control/enum/admin-status.enum';
import { SystemRole } from '../auth/enum/role.enum';
import { PermissionModule } from '../auth/enum/module.enum';
import { AuditLog, AuditLogStatus } from './audit-log.schema';
import {
  AuditRoute,
  LOGIN_PATH,
  LOGOUT_PATH,
  USER_ROLE_FLAG_ACTIONS,
} from './audit-log.actions';

export interface ListAuditLogQuery {
  batch?: string | number;
  limit?: string | number;
  search?: string;
  action?: string;
  module?: string;
  status?: string;
  date?: string;
  sort_by?: string;
  sort_dir?: string;
}

/** What the recorder knows about a finished request. */
export interface AuditedRequest {
  route: AuditRoute;
  params: Record<string, string>;
  query: Record<string, any>;
  body: Record<string, any>;
  user?: {
    userId?: string;
    adminUserId?: string;
    email?: string;
    organizationId?: string;
  };
}

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const fullName = (doc: any): string | null =>
  [doc?.firstName, doc?.lastName].filter(Boolean).join(' ') || null;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  private model(name: string): Model<any> {
    return this.connection.model(name) as unknown as Model<any>;
  }

  /**
   * Writes the entry for a finished request. Never throws: a logging problem
   * must not affect the action being logged.
   */
  async record(
    request: AuditedRequest,
    outcome: {
      statusCode: number;
      ipAddress: string | null;
      responseBody?: any;
      keyword: string | null;
    },
  ): Promise<void> {
    try {
      const actor = await this.resolveActor(request);
      if (!actor) return;

      let { action, label } = request.route;
      if (action === 'admin_status_changed') {
        const refined = USER_ROLE_FLAG_ACTIONS[String(request.query.flag)];
        if (refined) ({ action, label } = refined);
      }

      const keyword =
        outcome.keyword ??
        (await this.resolveKeyword(request, actor.organizationId)) ??
        this.keywordFromPayload(request.body, outcome.responseBody?.data);

      const failed = outcome.statusCode >= 400;
      if (failed && request.route.path === LOGIN_PATH) label = 'Failed to log in';

      await this.model(AuditLog.name).create({
        ...actor,
        actionKey: action,
        action: label,
        keyword: keyword ? keyword.slice(0, 200) : null,
        module: request.route.module,
        ipAddress: outcome.ipAddress,
        status: failed ? AuditLogStatus.FAILED : AuditLogStatus.SUCCESSFUL,
      });
    } catch (error) {
      this.logger.error(
        `Failed to record ${request.route.action}: ${(error as Error)?.message}`,
      );
    }
  }

  /** The admin behind a request, or null when it was not made as an admin. */
  private async resolveActor(request: AuditedRequest) {
    const { path } = request.route;
    let user: any = null;
    let organizationId: string | undefined;

    if (path === LOGIN_PATH || path === LOGOUT_PATH) {
      // Login is public, and someone who is both admin and employee may log
      // out without the user-type header, so both are matched by email.
      const email = text(
        path === LOGIN_PATH ? request.body.email : request.user?.email,
      )?.toLowerCase();
      if (!email) return null;
      user = await this.model(User.name).findOne({ email }).lean();
    } else {
      const id = request.user?.adminUserId;
      if (!id || !isValidObjectId(id)) return null;
      user = await this.model(User.name).findById(id).lean();
      organizationId = request.user?.organizationId;
    }
    if (!user) return null;

    const userId = String(user._id);
    organizationId ??= (await this.findAdminOrganization(userId)) ?? undefined;
    if (!organizationId) return null;

    return {
      organizationId,
      userId,
      name: fullName(user) ?? '',
      email: user.email ?? '',
    };
  }

  private async findAdminOrganization(userId: string): Promise<string | null> {
    const owned = await this.model(Organization.name)
      .findOne({ ownerId: userId })
      .select('_id')
      .lean<{ _id: unknown }>();
    if (owned) return String(owned._id);

    const assignments = await this.model(UserRole.name)
      .find({ userId })
      .populate('roleId')
      .lean<any[]>();
    const admin = assignments.find(
      (a) => a.roleId && a.roleId.parentSystemRole !== SystemRole.EMPLOYEE,
    );
    return admin?.organizationId ?? null;
  }

  /**
   * Looks up the name of the thing being acted on, where the request only
   * carries its id. Also called before deletions, while the record exists.
   */
  async resolveKeyword(
    request: AuditedRequest,
    organizationId?: string,
  ): Promise<string | null> {
    const { action, path } = request.route;
    const { params, query, body } = request;
    const scope = organizationId ? { organizationId } : {};
    const find = async (name: string, id: unknown) =>
      typeof id === 'string' && isValidObjectId(id)
        ? this.model(name)
            .findOne({ _id: id, ...scope })
            .lean<any>()
        : null;

    try {
      if (['role_updated', 'role_deleted'].includes(action)) {
        return (await find(Role.name, params.id))?.name ?? null;
      }
      if (action === 'admin_role_changed') {
        return (await find(Role.name, params.roleId))?.name ?? null;
      }
      if (['role_assigned', 'role_unassigned'].includes(action)) {
        return (await find(Role.name, body.roleId))?.name ?? null;
      }
      if (['company_admin_updated', 'admin_status_changed'].includes(action)) {
        const assignment = await find(UserRole.name, query.roleId);
        const userId = assignment?.userId;
        if (!userId || !isValidObjectId(userId)) return null;
        return fullName(await this.model(User.name).findById(userId).lean());
      }
      if (action === 'company_admin_created') {
        return fullName(body);
      }
      if (path.startsWith('leave/requests/')) {
        const id = body.requestId ?? body.id ?? query.requestId ?? query.id;
        const leave = await find('LeaveRequest', id);
        return leave ? fullName(await find(Employee.name, leave.employeeId)) : null;
      }
      if (action === 'employee_created' && Array.isArray(body.employees)) {
        const names = body.employees.map((item: any) => fullName(item));
        return body.employees.length === 1
          ? names[0]
          : `${body.employees.length} employees`;
      }
      if (/^(employees|onboarding|offboarding)\//.test(path)) {
        const id = params.employeeId ?? query.employeeId ?? body.employeeId;
        return fullName(await find(Employee.name, id));
      }
      if (path.startsWith('performance-management/')) {
        if (query.section) return String(query.section);
        const plan = path.includes('/development-plans/')
          ? 'DevelopmentPlan'
          : 'ImprovementPlan';
        const record =
          (await find('Appraisal', query.appraisalId)) ??
          (await find('Appeal', query.appealId)) ??
          (await find('FeedbackSubject', query.subjectId)) ??
          (await find('PlanRequest', query.requestId)) ??
          (await find(plan, query.planId)) ??
          (await find('CalibrationSession', query.sessionId)) ??
          (await find('FeedbackCycle', query.feedbackCycleId)) ??
          (await find('Cycle', query.cycleId));
        return record?.person?.name ?? record?.name ?? null;
      }
      if (['department_updated', 'department_deleted'].includes(action)) {
        const id = query.id ?? query.departmentId ?? body.id;
        return (await find('Department', id))?.name ?? null;
      }
      if (['job_title_updated', 'job_title_deleted'].includes(action)) {
        const id = query.id ?? query.jobTitleId ?? body.id;
        return (await find('JobTitle', id))?.name ?? null;
      }
    } catch {
      return null;
    }
    return null;
  }

  private keywordFromPayload(body: any, data: any): string | null {
    for (const source of [body, data]) {
      if (!source || typeof source !== 'object') continue;
      const found =
        text(source.name) ??
        text(source.title) ??
        text(source.label) ??
        fullName(source);
      if (found) return found;
    }
    return null;
  }

  /** Whether this admin's role grants `audit_log.view`. The owner always has it. */
  async canView(userId: string, organizationId: string): Promise<boolean> {
    if (!isValidObjectId(organizationId)) return false;
    const owner = await this.model(Organization.name).exists({
      _id: organizationId,
      ownerId: userId,
    });
    if (owner) return true;

    const assignments = await this.model(UserRole.name)
      .find({ userId, organizationId })
      .populate('roleId')
      .lean<any[]>();

    return assignments.filter(grantsAccess).some((assignment) => {
      const role = assignment.roleId;
      if (!role || role.parentSystemRole === SystemRole.EMPLOYEE) return false;
      const permissions = role.modulePermissions;
      const entry =
        permissions instanceof Map
          ? permissions.get(PermissionModule.AUDIT_LOG)
          : permissions?.[PermissionModule.AUDIT_LOG];
      return entry?.view === true;
    });
  }

  async list(organizationId: string, query: ListAuditLogQuery) {
    const where: Record<string, any> = { organizationId };
    const value = (input: unknown) => {
      const v = text(input);
      return v && v !== 'all' ? v : null;
    };

    const action = value(query.action);
    if (action) where.actionKey = action;
    const module = value(query.module);
    if (module) where.module = module as PermissionModule;
    const status = value(query.status);
    if (status) where.status = status as AuditLogStatus;

    const date = value(query.date);
    if (date) {
      const from = new Date(`${date}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(from.getTime())) {
        return { data: [], count: 0 };
      }
      where.createdAt = {
        $gte: from,
        $lt: new Date(from.getTime() + 24 * 60 * 60 * 1000),
      };
    }

    const search = text(query.search);
    if (search) {
      const match = { $regex: escapeRegex(search), $options: 'i' };
      where.$or = [
        { name: match },
        { email: match },
        { action: match },
        { keyword: match },
      ];
    }

    const page = Math.max(1, Math.floor(Number(query.batch)) || 1);
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.floor(Number(query.limit)) || DEFAULT_PAGE_SIZE),
    );
    const direction = query.sort_dir === 'asc' ? 1 : -1;
    const sortKey = query.sort_by === 'name' ? 'name' : 'createdAt';

    const model = this.model(AuditLog.name);
    const [rows, count] = await Promise.all([
      model
        .find(where)
        .collation({ locale: 'en', strength: 2 })
        .sort({ [sortKey]: direction, _id: direction })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<any[]>(),
      model.countDocuments(where),
    ]);

    const userIds = [...new Set(rows.map((row) => row.userId))].filter((id) =>
      isValidObjectId(id),
    );
    const emails = [...new Set(rows.map((row) => row.email).filter(Boolean))];
    const [users, employees] = rows.length
      ? await Promise.all([
          this.model(User.name)
            .find({ _id: { $in: userIds } })
            .select('avatarUrl')
            .lean<any[]>(),
          this.model(Employee.name)
            .find({ organizationId, email: { $in: emails } })
            .select('email avatarUrl')
            .lean<any[]>(),
        ])
      : [[], []];
    const userAvatars = new Map(users.map((u) => [String(u._id), u.avatarUrl]));
    const employeeAvatars = new Map(employees.map((e) => [e.email, e.avatarUrl]));

    return {
      data: rows.map((row) => ({
        _id: String(row._id),
        userId: row.userId,
        name: row.name,
        email: row.email,
        avatarUrl:
          userAvatars.get(row.userId) ?? employeeAvatars.get(row.email) ?? null,
        action: row.action,
        actionKey: row.actionKey,
        keyword: row.keyword ?? null,
        module: row.module ?? null,
        ipAddress: row.ipAddress ?? null,
        status: row.status,
        createdAt: row.createdAt,
      })),
      count,
    };
  }
}
