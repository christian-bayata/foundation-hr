import { Injectable } from '@nestjs/common';
import { SettingsDomainAccessControlService } from './domain/settings.domain.access-control.service';
import { SettingsDomainOrganisationService } from './domain/settings.domain.organisation.service';
import { CreateRoleDto } from './access-control/dto/create-role.dto';
import {
  AddCompanyAdminDto,
  UpdateCompanyAdminRoleDto,
} from './access-control/dto/company-admin.dto';
import {
  CompanyAdminRow,
  ListCompanyAdminQuery,
  PaginatedResult,
} from './access-control/interface/company-admin.interface';
import { RoleDocument } from './access-control/entity/role.schema';
import { RoleWithUsers } from './access-control/interface/role.interface';
import { UpdateGeneralInfoDto } from './organisation/dto/update-general-info.dto';
import { UpdateBusinessDetailsDto } from './organisation/dto/update-business-details.dto';
import { UpdateLocationsDto } from './organisation/dto/update-locations.dto';
import { UpdateHierarchyDto } from './organisation/dto/organization-hierarchy.dto';
import { UpdateBrandingDto } from './organisation/dto/update-branding.dto';
import { UpdateBillingDto } from './organisation/dto/update-billing.dto';
import type {
  NewLineManager,
  ReplacedHead,
} from './access-control/head-of-department.service';
import { UpdateDepartmentDto } from './organisation/dto/update-departments.dto';
import { AddPolicyDto } from './organisation/dto/add-policy.dto';
import { UpdatePolicyDto } from './organisation/dto/update-policy.dto';
import {
  AddDepartmentDto,
  AddDepartmentsDto,
  AddSingleDepartmentDto,
} from './organisation/dto/add-department.dto';
import {
  Billing,
  Branding,
  BusinessDetails,
  EmployeeWorkflowSettings,
  Location,
  OrganizationDocument,
} from '../../core_hr/organization/entity/organization.schema';
import { OrganizationDepartment } from '../../core_hr/organization/entity/organization-department.schema';
import { Invoice } from './organisation/entity/invoice.schema';
import { OrganizationPolicy } from './organisation/entity/organization-policy.schema';
import { DepartmentView } from './domain/settings.domain.organisation.service';
import { SystemRole } from '../auth/enum/role.enum';
import { UserRoleFlag } from './organisation/enum/organisation.enum';

@Injectable()
export class SettingService {
  constructor(
    private readonly accessControlDomainService: SettingsDomainAccessControlService,
    private readonly organisationDomainService: SettingsDomainOrganisationService,
  ) {}

  /**
   * @Responsibility: Module-level facade to seed the default system roles for a newly created organization
   *
   * @param organizationId - The organization to seed system roles for
   * @returns {Promise<void>}
   */
  initializeSystemRoles(organizationId: string): Promise<void> {
    return this.accessControlDomainService.initializeSystemRoles(
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to assign the COMPANY_OWNER role to the first signup user
   *
   * @param userId - The user to assign the owner role to
   * @param organizationId - The organization the user owns
   * @returns {Promise<void>}
   */
  assignCompanyOwner(userId: string, organizationId: string): Promise<void> {
    return this.accessControlDomainService.assignCompanyOwner(
      userId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to build a fresh default employee
   * workflow (with new step ids) for a newly created organization
   *
   * @returns {EmployeeWorkflowSettings}
   */
  buildDefaultEmployeeWorkflow(): EmployeeWorkflowSettings {
    return this.organisationDomainService.buildDefaultEmployeeWorkflow();
  }

  /**
   * @Responsibility: Module-level facade to seed a newly created organization's
   * departments and job titles
   */
  seedDepartmentsAndJobTitles(organizationId: string): Promise<void> {
    return this.organisationDomainService.seedDepartmentsAndJobTitles(
      organizationId,
    );
  }

  getUserRoleDetails(userId: string, organizationId: string) {
    return this.accessControlDomainService.getUserRoleDetails(
      userId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to resolve a user's system roles within an organization
   *
   * @param userId - The user to resolve roles for
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<SystemRole[]>}
   */
  getUserSystemRoles(
    userId: string,
    organizationId: string,
  ): Promise<SystemRole[]> {
    return this.accessControlDomainService.getUserSystemRoles(
      userId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve all roles (system + custom) for an
   * organization, each carrying the users assigned to it
   *
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<RoleWithUsers[]>}
   */
  getRolesByOrganization(organizationId: string): Promise<RoleWithUsers[]> {
    return this.accessControlDomainService.getRolesByOrganization(
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve a single role by its id
   *
   * @param roleId - The role id to look up
   * @returns {Promise<RoleDocument>}
   */
  getRoleById(organizationId: string, roleId: string): Promise<RoleDocument> {
    return this.accessControlDomainService.getRoleById(organizationId, roleId);
  }

  /**
   * @Responsibility: Module-level facade to create a custom role within an organization
   *
   * @param organizationId - The organization the role belongs to
   * @param dto - The role creation payload
   * @returns {Promise<RoleDocument>}
   */
  createCustomRole(
    organizationId: string,
    dto: CreateRoleDto,
    createdById?: string,
  ): Promise<RoleDocument> {
    return this.accessControlDomainService.createCustomRole(
      organizationId,
      dto,
      createdById,
    );
  }

  /**
   * @Responsibility: Module-level facade to update a custom role within an organization
   *
   * @param roleId - The role id to update
   * @param dto - The partial role update payload
   * @returns {Promise<RoleDocument>}
   */
  updateCustomRole(
    organizationId: string,
    roleId: string,
    dto: Partial<CreateRoleDto>,
  ): Promise<string> {
    return this.accessControlDomainService.updateCustomRole(
      organizationId,
      roleId,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to delete a custom role within an organization
   *
   * @param roleId - The role id to delete
   * @returns {Promise<void>}
   */
  deleteCustomRole(organizationId: string, roleId: string): Promise<void> {
    return this.accessControlDomainService.deleteCustomRole(
      organizationId,
      roleId,
    );
  }

  /**
   * @Responsibility: Module-level facade to assign a role to a user within an organization
   *
   * @param userId - The user to assign the role to
   * @param roleId - The role to assign
   * @param organizationId - The organization to scope the assignment to
   * @returns {Promise<void>}
   */
  assignRole(
    userId: string,
    roleId: string,
    organizationId: string,
  ): Promise<void> {
    return this.accessControlDomainService.assignRole(
      userId,
      roleId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to remove a role from a user within an organization
   *
   * @param userId - The user to remove the role from
   * @param roleId - The role to remove
   * @param organizationId - The organization to scope the removal to
   * @returns {Promise<void>}
   */
  moveAdminsToRole(
    organizationId: string,
    actorId: string,
    roleId: string,
    userIds: string[],
    replacedHeads?: ReplacedHead[],
    newLineManagers?: NewLineManager[],
  ): Promise<CompanyAdminRow[]> {
    return this.accessControlDomainService.moveAdminsToRole(
      organizationId,
      actorId,
      roleId,
      userIds,
      replacedHeads,
      newLineManagers,
    );
  }

  removeRole(
    userId: string,
    roleId: string,
    organizationId: string,
  ): Promise<void> {
    return this.accessControlDomainService.removeRole(
      userId,
      roleId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve all roles assigned to a specific user in an organization
   *
   * @param userId - The user to resolve roles for
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<RoleDocument[]>}
   */
  getUserRoles(
    userId: string,
    organizationId: string,
  ): Promise<RoleDocument[]> {
    return this.accessControlDomainService.getUserRoles(userId, organizationId);
  }

  /**
   * @Responsibility: Module-level facade to retrieve all users assigned to a specific role in an organization
   *
   * @param roleId - The role to resolve users for
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<string[]>}
   */
  getUsersByRole(roleId: string, organizationId: string): Promise<string[]> {
    return this.accessControlDomainService.getUsersByRole(
      roleId,
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to resolve the organization a user belongs to via their role assignments
   *
   * @param userId - The user to resolve the organization for
   * @returns {Promise<string | null>}
   */
  findOrganizationForUser(userId: string): Promise<string | null> {
    return this.accessControlDomainService.findOrganizationForUser(userId);
  }

  /**
   * @Responsibility: Module-level facade to add a new company admin to an organization
   *
   * @param organizationId - The organization the admin is added to
   * @param addedById - The user id of the actor creating the assignment
   * @param dto - The company admin creation payload
   * @returns {Promise<CompanyAdminRow>}
   */
  addCompanyAdmin(
    organizationId: string,
    addedById: string,
    addCompanyAdminDto: AddCompanyAdminDto,
  ): Promise<CompanyAdminRow> {
    return this.accessControlDomainService.addCompanyAdmin(
      organizationId,
      addedById,
      addCompanyAdminDto,
    );
  }

  /**
   * @Responsibility: Module-level facade to list the company admins of an organization
   * with search, filtering, sorting and pagination
   *
   * @param organizationId - The organization to scope the listing to
   * @param query - The search, filter, sort and pagination criteria
   * @returns {Promise<PaginatedResult<CompanyAdminRow>>}
   */
  listCompanyAdmins(
    organizationId: string,
    query: ListCompanyAdminQuery,
  ): Promise<PaginatedResult<CompanyAdminRow>> {
    return this.accessControlDomainService.listCompanyAdmins(
      organizationId,
      query,
    );
  }

  /**
   * @Responsibility: Module-level facade to change the role held by a company admin
   *
   * @param organizationId - The organization that owns the assignment
   * @param id - The company admin assignment id
   * @param dto - The new role id
   * @returns {Promise<CompanyAdminRow>}
   */
  updateCompanyAdminRole(
    organizationId: string,
    roleId: string,
    updateCompanyAdminRoleDto: UpdateCompanyAdminRoleDto,
  ): Promise<string> {
    return this.accessControlDomainService.updateCompanyAdminRole(
      organizationId,
      roleId,
      updateCompanyAdminRoleDto,
    );
  }

  /**
   * @Responsibility: Module-level facade to activate a user role assignment
   *
   * @param flag - The flag
   * @param roleId - The user role assignment id
   * @returns {Promise<void>}
   */
  activateUserRole(
    organizationId: string,
    actorId: string,
    roleId: string,
    flag: UserRoleFlag,
  ): Promise<any> {
    return this.accessControlDomainService.activateUserRole(
      organizationId,
      actorId,
      roleId,
      flag,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's general information settings
   *
   * @param organizationId - The organization to retrieve settings for
   * @returns {Promise<OrganizationDocument>}
   */
  getOrgGeneralInfo(organizationId: string): Promise<OrganizationDocument> {
    return this.organisationDomainService.getGeneralInfo(organizationId);
  }

  /**
   * @Responsibility: Module-level facade to update an organization's general information settings
   *
   * @param organizationId - The organization to update settings for
   * @param dto - The partial general information payload
   * @returns {Promise<OrganizationDocument>}
   */
  updateOrgGeneralInfo(
    organizationId: string,
    dto: UpdateGeneralInfoDto,
  ): Promise<OrganizationDocument> {
    return this.organisationDomainService.updateGeneralInfo(
      organizationId,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's business details settings
   *
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<BusinessDetails | null>}
   */
  getOrgBusinessDetails(
    organizationId: string,
  ): Promise<BusinessDetails | null> {
    return this.organisationDomainService.getBusinessDetails(organizationId);
  }

  /**
   * @Responsibility: Module-level facade to update an organization's business details settings
   *
   * @param organizationId - The organization to scope the query to
   * @param dto - The section payload
   * @returns {Promise<BusinessDetails | null>}
   */
  updateOrgBusinessDetails(
    organizationId: string,
    dto: UpdateBusinessDetailsDto,
  ): Promise<BusinessDetails | null> {
    return this.organisationDomainService.updateBusinessDetails(
      organizationId,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's locations settings
   *
   * @param organizationId - The organization to scope the query to
   * @param search - Optional location search term
   * @returns {Promise<Location[]>}
   */
  getOrgLocations(
    organizationId: string,
    search?: string,
  ): Promise<Location[]> {
    return this.organisationDomainService.getLocations(organizationId, search);
  }

  /**
   * @Responsibility: Module-level facade to replace an organization's locations settings
   *
   * @param organizationId - The organization to scope the query to
   * @param dto - The full locations list payload
   * @returns {Promise<Location[]>}
   */
  updateOrgLocations(
    organizationId: string,
    dto: UpdateLocationsDto,
  ): Promise<Location[]> {
    return this.organisationDomainService.updateLocations(organizationId, dto);
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's organisation hierarchy settings
   *
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<any[]>}
   */
  getOrgOrganisationHierarchy(organizationId: string): Promise<any[]> {
    return this.organisationDomainService.getOrganisationHierarchy(
      organizationId,
    );
  }

  /**
   * @Responsibility: Module-level facade to update an organization's organisation hierarchy settings
   *
   * @param organizationId - The organization to scope the query to
   * @param dto - The employee reassignment payload
   * @returns {Promise<any[]>}
   */
  updateOrgOrganisationHierarchy(
    organizationId: string,
    dto: UpdateHierarchyDto[],
  ): Promise<any[]> {
    return this.organisationDomainService.updateOrganisationHierarchy(
      organizationId,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's policy management settings
   *
   * @param organizationId - The organization to scope the query to
   * @param search - Optional document name search term
   * @returns {Promise<OrganizationPolicy[]>}
   */
  getOrgPolicyManagement(
    organizationId: string,
    search?: string,
  ): Promise<OrganizationPolicy[]> {
    return this.organisationDomainService.getPolicyManagement(
      organizationId,
      search,
    );
  }

  /**
   * @Responsibility: Module-level facade to register an uploaded policy document
   *
   * @param organizationId - The organization to scope the creation to
   * @param dto - The uploaded document metadata
   * @param actor - The authenticated user that performed the upload
   * @returns {Promise<OrganizationPolicy>}
   */
  addOrgPolicy(
    organizationId: string,
    dto: AddPolicyDto,
    actor?: { userId?: string; email?: string },
  ): Promise<OrganizationPolicy> {
    return this.organisationDomainService.addPolicy(organizationId, dto, actor);
  }

  /**
   * @Responsibility: Module-level facade to update an organization's policy document
   *
   * @param organizationId - The organization to scope the update to
   * @param code - The unique policy document code to match
   * @param dto - The partial policy payload
   * @returns {Promise<OrganizationPolicy>}
   */
  updateOrgPolicyManagement(
    organizationId: string,
    code: string,
    dto: UpdatePolicyDto,
  ): Promise<OrganizationPolicy> {
    return this.organisationDomainService.updatePolicy(
      organizationId,
      code,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to delete an organization's policy document
   *
   * @param organizationId - The organization to scope the deletion to
   * @param code - The unique policy document code to match
   * @returns {Promise<string>}
   */
  deleteOrgPolicyManagement(
    organizationId: string,
    code: string,
  ): Promise<string> {
    return this.organisationDomainService.deletePolicy(organizationId, code);
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's branding settings
   *
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<Branding | null>}
   */
  getOrgBranding(organizationId: string): Promise<Branding | null> {
    return this.organisationDomainService.getBranding(organizationId);
  }

  /**
   * @Responsibility: Module-level facade to update an organization's branding settings
   *
   * @param organizationId - The organization to scope the query to
   * @param dto - The partial branding payload
   * @returns {Promise<Branding | null>}
   */
  updateOrgBranding(
    organizationId: string,
    dto: UpdateBrandingDto,
  ): Promise<Branding | null> {
    return this.organisationDomainService.updateBranding(organizationId, dto);
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's departments settings
   *
   * @param organizationId - The organization to scope the query to
   * @param search - Optional department name search term
   * @returns {Promise<DepartmentView[]>}
   */
  getOrgDepartments(
    organizationId: string,
    search?: string,
  ): Promise<DepartmentView[]> {
    return this.organisationDomainService.getDepartments(
      organizationId,
      search,
    );
  }

  /**
   * @Responsibility: Module-level facade to update a single department matched
   * by its unique code
   *
   * @param organizationId - The organization to scope the query to
   * @param code - The unique department code to match
   * @param dto - Partial department payload
   * @returns {Promise<OrganizationDepartment>}
   */
  updateOrgDepartments(
    organizationId: string,
    code: string,
    dto: UpdateDepartmentDto,
  ): Promise<string> {
    return this.organisationDomainService.updateDepartments(
      organizationId,
      code,
      dto,
    );
  }

  /**
   * @Responsibility: Module-level facade to add new department(s) additively
   *
   * @param organizationId - The organization to scope the creation to
   * @param dto - Bulk add payload
   * @returns {Promise<OrganizationDepartment[]>}
   */
  addOrgDepartments(
    organizationId: string,
    dto: AddDepartmentsDto,
  ): Promise<OrganizationDepartment[]> {
    return this.organisationDomainService.addDepartments(organizationId, dto);
  }

  /**
   * @Responsibility: Module-level facade to add a single department additively
   *
   * @param organizationId - The organization to scope the creation to
   * @param dto - Single department payload
   * @returns {Promise<OrganizationDepartment>}
   */
  addOrgDepartment(
    organizationId: string,
    dto: AddDepartmentDto | AddSingleDepartmentDto,
  ): Promise<OrganizationDepartment> {
    return this.organisationDomainService.addDepartment(organizationId, dto);
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's billing settings
   *
   * @param organizationId - The organization to scope the query to
   * @returns {Promise<Billing | null>}
   */
  getOrgBilling(organizationId: string): Promise<Billing | null> {
    return this.organisationDomainService.getBilling(organizationId);
  }

  /**
   * @Responsibility: Module-level facade to update an organization's billing settings
   *
   * @param organizationId - The organization to scope the query to
   * @param dto - The partial billing payload
   * @returns {Promise<Billing | null>}
   */
  updateOrgBilling(
    organizationId: string,
    dto: UpdateBillingDto,
  ): Promise<Billing | null> {
    return this.organisationDomainService.updateBilling(organizationId, dto);
  }

  /**
   * @Responsibility: Module-level facade to retrieve an organization's invoice history
   *
   * @param organizationId - The organization to scope the query to
   * @param search - Optional invoice search term
   * @returns {Promise<Invoice[]>}
   */
  getOrgInvoices(organizationId: string, search?: string): Promise<Invoice[]> {
    return this.organisationDomainService.getInvoices(organizationId, search);
  }
}
