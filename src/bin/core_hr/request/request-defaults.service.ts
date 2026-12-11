import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { SystemRole } from '../../generic/auth/enum/role.enum';
import { RoleRepository } from '../../generic/setting/access-control/repository/role.repository';
import {
  REQUEST_TYPE_LABELS,
  RequestType,
  RequestTypeDirection,
} from '../../generic/setting/request-management/enum/request-management.enum';
import {
  ApprovalRouteRepository,
  RequestSettingsRepository,
  RequestTypeConfigRepository,
} from './repository/request-flow.repository';
import { RequestRepository } from './repository/request.repository';
import { convertLegacyFields, defaultFieldsFor } from './form/request-fields';
import {
  DEFAULT_REQUEST_TYPES,
  DEFAULT_ROUTES,
  DEFAULT_TEMPLATES,
  DefaultRequestType,
  LEGACY_APPROVER_ROLES,
  REQUEST_DEFAULTS_VERSION,
  RETIRED_ROUTE_NAME,
  SEEDED_VERSION,
} from './util/request-defaults';

type RoleIds = Partial<Record<SystemRole, string>>;

/**
 * Gives every organization the default approval routes, letter templates and
 * request types, converting what it already has to role ids. Runs once per
 * organization, at startup or on first use.
 */
@Injectable()
export class RequestDefaultsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RequestDefaultsService.name);
  private readonly running = new Map<string, Promise<void>>();
  private readonly done = new Set<string>();

  constructor(
    @Inject(RoleRepository)
    private readonly roleRepository: RoleRepository,
    @Inject(ApprovalRouteRepository)
    private readonly routeRepository: ApprovalRouteRepository,
    @Inject(RequestTypeConfigRepository)
    private readonly typeRepository: RequestTypeConfigRepository,
    @Inject(RequestSettingsRepository)
    private readonly settingsRepository: RequestSettingsRepository,
    @Inject(RequestRepository)
    private readonly requestRepository: RequestRepository,
  ) {}

  onApplicationBootstrap(): void {
    void this.ensureAll();
  }

  async ensureAll(): Promise<void> {
    try {
      for (const id of await this.roleRepository.findOrganizationIds()) {
        await this.ensure(id).catch((error: unknown) =>
          this.logger.error(
            `Failed to add request defaults for org ${id}`,
            error as Error,
          ),
        );
      }
    } catch (error: unknown) {
      // Never block startup on this; each organization also runs on first use.
      this.logger.error('Failed to add request defaults', error as Error);
    }
  }

  async ensure(organizationId: string): Promise<void> {
    if (this.done.has(organizationId)) return;
    let run = this.running.get(organizationId);
    if (!run) {
      run = this.apply(organizationId).finally(() =>
        this.running.delete(organizationId),
      );
      this.running.set(organizationId, run);
    }
    await run;
  }

  private async apply(organizationId: string): Promise<void> {
    const settings = await this.settingsRepository.ensure(organizationId);
    const version = settings.defaultsVersion ?? 0;
    if (version >= REQUEST_DEFAULTS_VERSION) {
      this.done.add(organizationId);
      return;
    }

    // Seeding happens once. Later versions only convert what is stored, so a
    // default an organization deleted is never brought back.
    if (version < SEEDED_VERSION) {
      const roles = await this.systemRoleIds(organizationId);
      // The organization has no roles yet; try again later.
      if (!roles.hr_admin || !roles.employee) return;

      const routes = await this.applyRoutes(organizationId, roles);
      const templates = await this.applyTemplates(organizationId, roles);
      await this.applyTypes(organizationId, roles, routes, templates);
      await this.applySettings(organizationId);
    }

    await this.applyFields(organizationId);
    this.done.add(organizationId);
  }

  /** Gives each stored type its own fields, once. Never adds or removes a type. */
  private async applyFields(organizationId: string): Promise<void> {
    for (const config of await this.typeRepository.findRaw(organizationId)) {
      const set: Record<string, unknown> = {};
      const unset: string[] = [];

      if (!Array.isArray(config.fields)) {
        // The built-in form, then whatever the organization added to it.
        set.fields = convertLegacyFields(
          defaultFieldsFor(config.type),
          config.customFields ?? [],
        );
      }
      if (config.customFields !== undefined) unset.push('customFields');

      if (Object.keys(set).length || unset.length) {
        await this.typeRepository.rewrite(config._id, set, unset);
      }
    }

    const [settings] = await this.settingsRepository.findRaw(organizationId);
    await this.settingsRepository.rewrite(
      settings._id,
      { defaultsVersion: REQUEST_DEFAULTS_VERSION },
      [],
    );
  }

  private async systemRoleIds(organizationId: string): Promise<RoleIds> {
    const roles = await this.roleRepository.findSystemRoles(organizationId);
    const ids: RoleIds = {};
    for (const role of roles) {
      if (role.parentSystemRole) ids[role.parentSystemRole] = String(role._id);
    }
    return ids;
  }

  private ids(roles: RoleIds, keys: SystemRole[]): string[] {
    return keys.flatMap((key) => roles[key] ?? []);
  }

  /** Returns every route id by name. */
  private async applyRoutes(
    organizationId: string,
    roles: RoleIds,
  ): Promise<Map<string, string>> {
    const byName = new Map<string, string>();

    for (const route of await this.routeRepository.findRaw(organizationId)) {
      const id = String(route._id);
      if (route.name === RETIRED_ROUTE_NAME) {
        await this.routeRepository.deleteById(organizationId, id);
        continue;
      }
      if (!route.approverRoleIds?.length) {
        const keys = (route.approvers ?? []).flatMap(
          (key: string) => LEGACY_APPROVER_ROLES[key] ?? [],
        );
        const approverRoleIds = [...new Set(this.ids(roles, keys))];
        if (approverRoleIds.length === 0) {
          await this.routeRepository.deleteById(organizationId, id);
          continue;
        }
        await this.routeRepository.rewrite(route._id, { approverRoleIds }, [
          'approvers',
        ]);
      }
      byName.set(route.name, id);
    }

    for (const route of DEFAULT_ROUTES) {
      if (byName.has(route.name)) continue;
      const approverRoleIds = this.ids(roles, route.approvers);
      if (approverRoleIds.length === 0) continue;
      const created = await this.routeRepository.create({
        organizationId,
        name: route.name,
        approverRoleIds,
      });
      byName.set(route.name, String(created._id));
    }
    return byName;
  }

  /** Keeps existing templates and adds the missing defaults. */
  private async applyTemplates(
    organizationId: string,
    roles: RoleIds,
  ): Promise<Map<string, string>> {
    const settings = await this.settingsRepository.ensure(organizationId);
    const templates = [...(settings.templates ?? [])];
    const byName = new Map(templates.map((item) => [item.name, item.id]));

    for (const template of DEFAULT_TEMPLATES) {
      if (byName.has(template.name)) continue;
      const id = new Types.ObjectId().toString();
      templates.push({
        id,
        name: template.name,
        body: template.body,
        signatoryRoleIds: this.ids(roles, template.signatories),
      });
      byName.set(template.name, id);
    }

    await this.settingsRepository.update(organizationId, { templates });
    return byName;
  }

  private async applyTypes(
    organizationId: string,
    roles: RoleIds,
    routes: Map<string, string>,
    templates: Map<string, string>,
  ): Promise<void> {
    const stored = await this.typeRepository.findRaw(organizationId);
    const defaults = new Map<string, DefaultRequestType>(
      DEFAULT_REQUEST_TYPES.map((item) => [item.type, item]),
    );
    const routeIds = new Set(routes.values());

    const full = (item: DefaultRequestType) => ({
      description: item.description,
      category: item.category,
      direction: item.direction,
      raiserRoleIds: this.ids(roles, item.raisers),
      routeId: routes.get(item.route) ?? null,
      documentTemplateId: item.template
        ? (templates.get(item.template) ?? null)
        : null,
      attachmentsRequired: item.attachmentsRequired,
      restricted: item.restricted,
      fields: defaultFieldsFor(item.type),
    });

    for (const item of DEFAULT_REQUEST_TYPES) {
      if (stored.some((config) => config.type === item.type)) continue;
      await this.typeRepository.upsert(organizationId, item.type, {
        label: REQUEST_TYPE_LABELS[item.type],
        enabled: true,
        ...full(item),
      });
    }

    for (const config of stored) {
      const item = defaults.get(config.type);
      // Only switched on or off, or renamed: nothing here to keep.
      const untouched =
        !config.whoMayRaise?.length &&
        !config.raiserRoleIds?.length &&
        !config.routeId &&
        !config.documentTemplateId &&
        !config.customFields?.length &&
        !config.description;

      if (untouched && config.type === RequestType.CONFIRMATION_REQUEST) {
        await this.typeRepository.deleteByType(organizationId, config.type);
        continue;
      }
      if (untouched && item) {
        await this.typeRepository.rewrite(config._id, full(item), [
          'whoMayRaise',
        ]);
        continue;
      }

      const direction = config.direction ?? item?.direction;
      let raiserRoleIds: string[] = config.raiserRoleIds?.length
        ? config.raiserRoleIds
        : this.ids(roles, config.whoMayRaise ?? []);
      if (direction === RequestTypeDirection.FROM_EMPLOYEE) {
        raiserRoleIds = this.ids(roles, [SystemRole.EMPLOYEE]);
      } else {
        raiserRoleIds = raiserRoleIds.filter((id) => id !== roles.employee);
        if (raiserRoleIds.length === 0 && item) {
          raiserRoleIds = this.ids(roles, item.raisers);
        }
      }

      const set: Record<string, unknown> = { raiserRoleIds };
      if (item) {
        if (!config.routeId || !routeIds.has(config.routeId)) {
          set.routeId = routes.get(item.route) ?? null;
        }
        if (!config.documentTemplateId && item.template) {
          set.documentTemplateId = templates.get(item.template) ?? null;
        }
      } else if (config.routeId && !routeIds.has(config.routeId)) {
        set.routeId = null;
      }
      await this.typeRepository.rewrite(config._id, set, ['whoMayRaise']);
    }
  }

  private async applySettings(organizationId: string): Promise<void> {
    const types = await this.typeRepository.findByOrganization(organizationId);
    // Older requests were all marked restricted; follow the type instead.
    for (const type of types) {
      const where = { organizationId, requestType: type.type as RequestType };
      await this.requestRepository.updateMany(
        { ...where, visibility: { $ne: null } },
        { 'visibility.restricted': type.restricted },
      );
      // A field cannot be set inside a null object.
      await this.requestRepository.updateMany(
        { ...where, visibility: null },
        {
          visibility: {
            restricted: type.restricted,
            logViews: true,
            retentionUntil: null,
          },
        },
      );
      await this.requestRepository.updateMany(where, {
        typeDirection: type.direction,
      });
    }

    const [settings] = await this.settingsRepository.findRaw(organizationId);
    await this.settingsRepository.rewrite(
      settings._id,
      {
        'visibilityPolicy.restrictedVisibleTo': ['approvers'],
        defaultsVersion: SEEDED_VERSION,
      },
      [
        'visibilityPolicy.hideRestrictedFromLists',
        'templatesConfig.signatureMethod',
        'delegation',
      ],
    );
  }
}
