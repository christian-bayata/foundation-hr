import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { Employee } from '../../../core_hr/employee/entity/employee.schema';
import { ExitTracking } from '../../../core_hr/offboarding/entity/exit-tracking.schema';
import { Organization } from '../../../core_hr/organization/entity/organization.schema';
import { OrganizationDepartmentRepository } from '../../../core_hr/organization/repository/organization-department.repository';
import { ApprovalRoute } from '../../../core_hr/request/entity/request-flow.schema';
import { RequestRecord } from '../../../core_hr/request/entity/request-record.schema';
import { EmployeeRequest } from '../../../core_hr/request/entity/request.schema';
import { InfoAccess } from '../../auth/enum/info-access.enum';
import { PermissionModule } from '../../auth/enum/module.enum';
import { SystemRole } from '../../auth/enum/role.enum';
import { RoleDocument } from './entity/role.schema';
import { HeadOfDepartmentService } from './head-of-department.service';
import { RoleRepository } from './repository/role.repository';

export const LINE_MANAGER_NAME = 'Line Manager';
export const HOD_NAME = 'HOD';

const OLD_NAME = /\b(?:dept\.?|department) manager\b|\bsupervisor\b/gi;

/** "Dept Manager" and "Supervisor" are both called Line Manager now. */
export const relabel = (text: string): string =>
  text.replace(OLD_NAME, LINE_MANAGER_NAME);

const isOldName = (text: string): boolean =>
  relabel(text) === LINE_MANAGER_NAME && text !== LINE_MANAGER_NAME;

/**
 * Brings organizations created before the HOD role in line with it: adds the
 * role, renames Dept Manager to Line Manager wherever its name was saved, and
 * empties `headOfDepartmentId` for anyone who does not hold the HOD role. It
 * runs at every startup and changes nothing once an organization is done.
 */
@Injectable()
export class RoleUpgradeService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RoleUpgradeService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Inject(RoleRepository) private readonly roles: RoleRepository,
    @Inject(OrganizationDepartmentRepository)
    private readonly departments: OrganizationDepartmentRepository,
    @Inject(HeadOfDepartmentService)
    private readonly heads: HeadOfDepartmentService,
  ) {}

  onApplicationBootstrap(): void {
    void this.upgradeAll();
  }

  async upgradeAll(): Promise<void> {
    try {
      for (const id of await this.roles.findOrganizationIds()) {
        // Never block startup, or other organizations; it runs again next time.
        await this.upgrade(id).catch((error: unknown) =>
          this.logger.error(`Failed to upgrade the roles of org ${id}`, error),
        );
      }
      await this.clearHeadsWithoutRole();
    } catch (error: unknown) {
      this.logger.error('Failed to upgrade roles', error);
    }
  }

  async upgrade(organizationId: string): Promise<void> {
    const roles = await this.roles.findByOrganization(organizationId);
    const system = (key: SystemRole) =>
      roles.find((role) => role.isSystemRole && role.parentSystemRole === key);
    const lineManager = system(SystemRole.DEPT_MANAGER);
    if (lineManager) await this.addMissingModules(organizationId, lineManager);

    if (!system(SystemRole.HEAD_OF_DEPARTMENT)) {
      await this.freeName(organizationId, roles, HOD_NAME);
      await this.addHeadRole(organizationId, lineManager);
    }
    if (lineManager && lineManager.name !== LINE_MANAGER_NAME) {
      await this.freeName(organizationId, roles, LINE_MANAGER_NAME);
      await this.renameSaved(organizationId, lineManager, roles);
      // Last: the old name is what marks an organization as not done yet.
      await this.roles.updateRole(
        { _id: lineManager._id, organizationId },
        { name: LINE_MANAGER_NAME },
      );
      this.logger.log(
        `Renamed Dept Manager to Line Manager: ${organizationId}`,
      );
    }
  }

  /**
   * Line Managers get every module by default, like HODs. Roles created before
   * a module existed have no entry for it.
   */
  private async addMissingModules(
    organizationId: string,
    role: RoleDocument,
  ): Promise<void> {
    const saved = role.modulePermissions as unknown as
      Map<string, { view: boolean; edit: boolean }> | undefined;
    const missing = Object.values(PermissionModule).filter(
      (module) => !saved?.get(module),
    );
    if (missing.length === 0) return;
    await this.roles.updateRole(
      { _id: role._id, organizationId },
      {
        modulePermissions: new Map([
          ...(saved ?? []),
          ...missing.map((module) => [module, { view: true, edit: true }]),
        ] as [string, { view: boolean; edit: boolean }][]) as any,
      },
    );
  }

  /**
   * A department's HOD is whoever holds the HOD role there. Nobody did before
   * the role existed, so the first run empties every department.
   */
  async clearHeadsWithoutRole(): Promise<void> {
    for (const department of await this.departments.findWithHead()) {
      const { organizationId, headOfDepartmentId: headId } = department;
      if (await this.heads.holdsHeadRole(organizationId, String(headId))) {
        continue;
      }
      await this.departments.setHead(
        organizationId,
        String(department._id),
        headId,
        null,
      );
    }
  }

  private async addHeadRole(
    organizationId: string,
    lineManager?: RoleDocument,
  ): Promise<void> {
    const saved = lineManager?.modulePermissions as
      Map<string, { view: boolean; edit: boolean }> | undefined;
    try {
      await this.roles.create({
        name: HOD_NAME,
        description: null,
        organizationId,
        isSystemRole: true,
        parentSystemRole: SystemRole.HEAD_OF_DEPARTMENT,
        infoAccess: InfoAccess.DEPARTMENT,
        modulePermissions: new Map(
          Object.values(PermissionModule).map((module) => {
            const entry = saved?.get(module);
            return [
              module,
              { view: entry?.view ?? true, edit: entry?.edit ?? true },
            ];
          }),
        ),
      });
    } catch (error: any) {
      // Another instance starting at the same time added it first.
      if (error?.code !== 11000) throw error;
    }
  }

  /** Role names are unique, so a custom role using one of ours gets a suffix. */
  private async freeName(
    organizationId: string,
    roles: RoleDocument[],
    name: string,
  ): Promise<void> {
    const holder = roles.find((role) => role.name === name);
    if (!holder || holder.isSystemRole) return;
    const taken = new Set(roles.map((role) => role.name));
    let next = `${name} (custom)`;
    for (let n = 2; taken.has(next); n++) next = `${name} (custom ${n})`;
    await this.roles.updateRole(
      { _id: holder._id, organizationId },
      { name: next },
    );
    this.logger.warn(`Renamed custom role "${name}" to "${next}"`);
  }

  // ---------------------------------------------------------- saved names

  private async renameSaved(
    organizationId: string,
    lineManager: RoleDocument,
    roles: RoleDocument[],
  ): Promise<void> {
    // A label naming one of the organization's own roles is not ours to change.
    const own = new Set(
      roles.filter((role) => !role.isSystemRole).map((role) => role.name),
    );
    const org = { organizationId };
    const change = (value: string) => (own.has(value) ? value : relabel(value));
    const exact = (value: string) =>
      !own.has(value) && isOldName(value) ? LINE_MANAGER_NAME : value;

    await this.renameRoutes(organizationId, change);

    const byId = { _id: new Types.ObjectId(organizationId) };
    for (const list of ['onboarding', 'leave', 'offboarding']) {
      const path = `employeeWorkflow.${list}[].responsibleParty`;
      await this.rename(Organization.name, byId, path, change);
    }
    await this.rename(
      Organization.name,
      byId,
      'requestWorkflows[].name',
      change,
    );
    await this.rename(
      Organization.name,
      byId,
      'requestWorkflows[].steps[].responsibleParty',
      change,
    );
    await this.rename(
      Organization.name,
      byId,
      'customResponsibleParties[]',
      change,
    );
    await this.rename(
      Employee.name,
      org,
      'employeeOnboardingSteps[].responsibleParty',
      change,
    );
    await this.rename(
      ExitTracking.name,
      org,
      'workflowSteps[].responsibleParty',
      change,
    );
    for (const path of [
      'workflowName',
      'steps[].responsibleParty',
      'waitingOn.name',
      'waitingOn.role',
      'automaticSteps[].label',
    ]) {
      await this.rename(
        EmployeeRequest.name,
        org,
        path,
        path === 'workflowName' ? change : exact,
      );
    }

    const roleId = String(lineManager._id);
    for (const list of ['route.approvers', 'signatures']) {
      await this.connection
        .model(RequestRecord.name)
        .collection.updateMany(
          { ...org, [`${list}.roleId`]: roleId },
          { $set: { [`${list}.$[item].roleName`]: LINE_MANAGER_NAME } },
          { arrayFilters: [{ 'item.roleId': roleId }] },
        );
    }
    await this.rename(RequestRecord.name, org, 'route.name', change);
    for (const path of [
      'route.approvers[].actedBy.roleName',
      'signatures[].signedBy.roleName',
      'activity[].actor.roleName',
      'activity[].target',
    ]) {
      await this.rename(RequestRecord.name, org, path, exact);
    }
  }

  /** Route names are unique within an organization. */
  private async renameRoutes(
    organizationId: string,
    change: (value: string) => string,
  ): Promise<void> {
    const routes = this.connection.model(ApprovalRoute.name).collection;
    const saved = await routes
      .find({ organizationId }, { projection: { name: 1 } })
      .toArray();
    const taken = new Set(saved.map((route) => String(route.name)));
    for (const route of saved) {
      const name = change(String(route.name));
      if (name === route.name) continue;
      let next = name;
      for (let n = 2; taken.has(next); n++) next = `${name} (${n})`;
      taken.add(next);
      await routes.updateOne({ _id: route._id }, { $set: { name: next } });
    }
  }

  /**
   * Rewrites one text field wherever it changes. `[]` marks a list on the path,
   * so only the matching entries are written and nothing else in the document.
   */
  private async rename(
    model: string,
    where: Record<string, unknown>,
    path: string,
    change: (value: string) => string,
  ): Promise<void> {
    const collection = this.connection.model(model).collection;
    const field = path.replaceAll('[]', '');
    for (const value of await collection.distinct(field, where)) {
      if (typeof value !== 'string') continue;
      const next = change(value);
      if (next === value) continue;

      const parts = path.split('[]');
      const arrayFilters = parts.slice(0, -1).map((_, index) => ({
        [`i${index}${parts.slice(index + 1).join('')}`]: value,
      }));
      const target = parts
        .map((part, index) =>
          index < parts.length - 1 ? `${part}.$[i${index}]` : part,
        )
        .join('');
      await collection.updateMany(
        { ...where, [field]: value },
        { $set: { [target]: next } },
        arrayFilters.length > 0 ? { arrayFilters } : {},
      );
    }
  }
}
