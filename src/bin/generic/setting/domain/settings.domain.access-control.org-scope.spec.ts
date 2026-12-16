import { SettingsDomainAccessControlService } from './settings.domain.access-control.service';

describe('access control organization scoping', () => {
  const OWN = '64f1b2c3d4e5f67890000001';
  const OTHER = '64f1b2c3d4e5f67890000002';
  const ID = '64f1b2c3d4e5f67890000003';

  let roleRepository: Record<string, jest.Mock>;
  let userRoleRepository: Record<string, jest.Mock>;
  let service: any;

  beforeEach(() => {
    roleRepository = {
      findById: jest.fn().mockResolvedValue({
        _id: ID,
        organizationId: OWN,
        isSystemRole: false,
      }),
      updateRole: jest.fn().mockResolvedValue({}),
      delete: jest.fn(),
    };
    userRoleRepository = {
      findByIdAndOrganization: jest.fn(async (_id, organizationId) =>
        organizationId === OWN ? { _id: ID } : null,
      ),
      updateUserRole: jest.fn(),
    };
    service = Object.assign(
      Object.create(SettingsDomainAccessControlService.prototype),
      { roleRepository, userRoleRepository, logger: { log: jest.fn() } },
    );
  });

  it('reads a role only within its organization', async () => {
    await expect(service.getRoleById(OWN, ID)).resolves.toMatchObject({ _id: ID });
    await expect(service.getRoleById(OTHER, ID)).rejects.toMatchObject({ status: 404 });
  });

  it('updates a role only within its organization', async () => {
    await expect(
      service.updateCustomRole(OTHER, ID, { name: 'x' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(roleRepository.updateRole).not.toHaveBeenCalled();

    await service.updateCustomRole(OWN, ID, { name: 'x' });
    expect(roleRepository.updateRole).toHaveBeenCalledWith(
      { _id: ID, organizationId: OWN },
      { name: 'x' },
    );
  });

  it('deletes a role only within its organization', async () => {
    await expect(service.deleteCustomRole(OTHER, ID)).rejects.toMatchObject({ status: 404 });
    expect(roleRepository.delete).not.toHaveBeenCalled();

    await service.deleteCustomRole(OWN, ID);
    expect(roleRepository.delete).toHaveBeenCalledWith(OWN, ID);
  });

  it('updates a company admin only within its organization', async () => {
    await expect(
      service.updateCompanyAdminRole(OTHER, ID, { status: 'suspended' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(userRoleRepository.updateUserRole).not.toHaveBeenCalled();
  });

  describe('owner-level roles', () => {
    const owner = { parentSystemRole: 'company_owner' };
    const denied = { status: 403 };

    it('cannot be created', async () => {
      await expect(
        service.createCustomRole(OWN, { name: 'x', ...owner }),
      ).rejects.toMatchObject(denied);
    });

    it('cannot be reached by updating a role', async () => {
      await expect(
        service.updateCustomRole(OWN, ID, owner),
      ).rejects.toMatchObject(denied);
      expect(roleRepository.updateRole).not.toHaveBeenCalled();
    });

    it('cannot be assigned', async () => {
      roleRepository.findById!.mockResolvedValue({
        _id: ID,
        organizationId: OWN,
        ...owner,
      });
      userRoleRepository.assign = jest.fn();
      await expect(service.assignRole('u1', ID, OWN)).rejects.toMatchObject(denied);
      expect(userRoleRepository.assign).not.toHaveBeenCalled();
    });

    it('cannot be granted by adding a company admin', async () => {
      service.resolveAdminTierRole = jest.fn().mockResolvedValue(owner);
      userRoleRepository.assign = jest.fn();
      await expect(
        service.addCompanyAdmin(OWN, 'u1', {
          firstName: 'a',
          lastName: 'b',
          email: 'a@b.co',
          adminRole: 'Owner',
        }),
      ).rejects.toMatchObject(denied);
      expect(userRoleRepository.assign).not.toHaveBeenCalled();
    });
  });

  it('drops body fields that are not part of the update DTO', async () => {
    await service.updateCompanyAdminRole(OWN, ID, {
      status: 'active',
      organizationId: OTHER,
      userId: 'someone-else',
      roleId: 'owner-role',
    });

    const [where, data] = userRoleRepository.updateUserRole!.mock.calls[0];
    expect(where).toEqual({ _id: ID, organizationId: OWN });
    expect(data.status).toBe('active');
    expect(data).not.toHaveProperty('organizationId');
    expect(data).not.toHaveProperty('userId');
    expect(data).not.toHaveProperty('roleId');
  });
});
