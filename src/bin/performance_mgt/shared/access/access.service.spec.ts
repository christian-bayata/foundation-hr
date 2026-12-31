import { InfoAccess } from '../../../generic/auth/enum/info-access.enum';
import { PermissionModule } from '../../../generic/auth/enum/module.enum';
import { SystemRole } from '../../../generic/auth/enum/role.enum';
import { AdminStatus } from '../../../generic/setting/access-control/enum/admin-status.enum';
import { AccessService } from './access.service';

const employee = { _id: 'employee', firstName: 'Ada', lastName: 'Obi' };
const service = (over: Record<string, unknown> = {}) =>
  new AccessService({
    findEmployeeFor: async () => employee,
    isOwner: async () => false,
    findAssignments: async () => [],
    findUser: async () => ({ name: 'Ada Obi' }),
    ...over,
  } as any);
const admin: any = {
  userId: 'admin',
  adminUserId: 'admin',
  employeeId: 'employee',
  email: 'ada@test.co',
  organizationId: 'org',
};
const role = (permission: object, over = {}) => ({
  findAssignments: async () => [
    {
      status: AdminStatus.ACTIVE,
      roleId: {
        infoAccess: InfoAccess.EVERYONE,
        modulePermissions: {
          [PermissionModule.PERFORMANCE_MANAGEMENT]: permission,
        },
        ...over,
      },
    },
  ],
});

it('gives the owner and HR admins full rights', async () => {
  expect(
    await service({ isOwner: async () => true }).resolve(admin),
  ).toMatchObject({ id: 'employee', isAdmin: true, isHrLead: true });
  expect(
    await service(role({}, { parentSystemRole: SystemRole.HR_ADMIN })).resolve(
      admin,
    ),
  ).toMatchObject({ isAdmin: true, isHrLead: true });
});

it('follows the module rights of other roles', async () => {
  expect(
    await service(role({ view: true, edit: true })).resolve(admin),
  ).toMatchObject({ isAdmin: true, isHrLead: false });
  expect(await service(role({ view: true })).resolve(admin)).toMatchObject({
    isAdmin: false,
    isViewer: true,
  });
  expect(await service(role({})).resolve(admin)).toMatchObject({
    isAdmin: false,
    isViewer: false,
  });
});

it('never gives a direct-reports role the whole organization', async () => {
  expect(
    await service(
      role(
        { view: true, edit: true },
        { infoAccess: InfoAccess.DIRECT_REPORTS_ONLY },
      ),
    ).resolve(admin),
  ).toMatchObject({ isAdmin: false, isViewer: false });
});

it('gives no admin rights to someone acting as an employee', async () => {
  const asEmployee = { ...admin, userId: 'employee', adminUserId: undefined };
  expect(
    await service({ isOwner: async () => true }).resolve(asEmployee),
  ).toMatchObject({ isAdmin: false, isEmployee: true });
});

it('refuses someone with neither an employee record nor a role', async () => {
  expect(
    await service({ findEmployeeFor: async () => null }).resolve(admin),
  ).toBeNull();
  expect(
    await service().resolve({ ...admin, organizationId: undefined }),
  ).toBeNull();
});

it('lists who manages performance, leaving out viewers and team leads', async () => {
  const of = (userId: string, roleId: object) => ({
    userId,
    status: AdminStatus.ACTIVE,
    roleId,
  });
  const module = (permission: object) => ({
    [PermissionModule.PERFORMANCE_MANAGEMENT]: permission,
  });
  const everyone = { infoAccess: InfoAccess.EVERYONE };
  const result = await service({
    ownerId: async () => 'owner',
    allAssignments: async () => [
      of('hr', { parentSystemRole: SystemRole.HR_ADMIN }),
      of('editor', { ...everyone, modulePermissions: module({ edit: true }) }),
      of('viewer', { ...everyone, modulePermissions: module({ view: true }) }),
      of('lead', {
        infoAccess: InfoAccess.DIRECT_REPORTS_ONLY,
        modulePermissions: module({ edit: true }),
      }),
    ],
  }).managers('org');
  expect(result.admins.sort()).toEqual(['editor', 'hr', 'owner']);
  expect(result.hrLeads.sort()).toEqual(['hr', 'owner']);
});

it('lets an HOD read their department and nothing wider', async () => {
  const hod = role(
    { view: true, edit: true },
    { infoAccess: InfoAccess.DEPARTMENT },
  );
  const colleagueIds = async () => ['colleague'];
  expect(await service({ ...hod, colleagueIds }).resolve(admin)).toMatchObject({
    isAdmin: false,
    isViewer: false,
    departmentPeople: ['colleague'],
  });
  const hidden = role({ view: false }, { infoAccess: InfoAccess.DEPARTMENT });
  expect(
    (await service({ ...hidden, colleagueIds }).resolve(admin))
      ?.departmentPeople,
  ).toBeUndefined();
});
