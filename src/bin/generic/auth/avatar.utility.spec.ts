import { avatarsByUserId } from './avatar.utility';

const ID_A = '64f1b2c3d4e5f678901234a1';
const ID_B = '64f1b2c3d4e5f678901234a2';
const ID_C = '64f1b2c3d4e5f678901234a3';

describe('avatarsByUserId', () => {
  it('uses the admin avatar, then the employee avatar with the same email, else null', async () => {
    const users = {
      findMany: jest.fn().mockResolvedValue([
        { _id: ID_A, email: 'a@x.com', avatarUrl: 'admin-a' },
        { _id: ID_B, email: 'b@x.com', avatarUrl: null },
        { _id: ID_C, email: 'c@x.com', avatarUrl: null },
      ]),
    };
    const employees = {
      findMany: jest.fn().mockResolvedValue([
        { email: 'a@x.com', avatarUrl: 'employee-a' },
        { email: 'b@x.com', avatarUrl: 'employee-b' },
      ]),
    };

    const result = await avatarsByUserId(users, employees, [
      ID_A,
      ID_B,
      ID_C,
      ID_A,
      null,
      'not-an-id',
    ]);

    expect(result.get(ID_A)).toBe('admin-a');
    expect(result.get(ID_B)).toBe('employee-b');
    expect(result.get(ID_C)).toBeNull();
    expect(employees.findMany).toHaveBeenCalledWith(
      { email: { $in: ['b@x.com', 'c@x.com'] } },
      'email avatarUrl',
    );
  });

  it('reads nothing when there are no valid ids', async () => {
    const users = { findMany: jest.fn() };
    const employees = { findMany: jest.fn() };
    const result = await avatarsByUserId(users, employees, [null, 'x']);
    expect(result.size).toBe(0);
    expect(users.findMany).not.toHaveBeenCalled();
  });
});
