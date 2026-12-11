import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { LeaveBalanceRepository } from './leave-balance.repository';

describe('LeaveBalanceRepository.upsertDefaults', () => {
  const model = {
    deleteMany: jest.fn<() => Promise<unknown>>(),
    bulkWrite: jest.fn<() => Promise<unknown>>(),
  };
  const repository = new LeaveBalanceRepository(model as any);
  const rows = [
    { employeeId: 'emp', leaveCategoryId: 'annual', entitledDays: 20 },
  ];
  const thisYear = new Date().getFullYear();

  beforeEach(() => jest.clearAllMocks());

  it('does not set up balances for a year that has not started', async () => {
    await repository.upsertDefaults('org', thisYear + 1, rows);

    expect(model.deleteMany).not.toHaveBeenCalled();
    expect(model.bulkWrite).not.toHaveBeenCalled();
  });

  it('drops rows created ahead of the year before setting it up', async () => {
    await repository.upsertDefaults('org', thisYear, rows);

    expect(model.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        year: thisYear,
        createdAt: { $lt: new Date(thisYear, 0, 1) },
      }),
    );
    expect(model.bulkWrite).toHaveBeenCalled();
  });
});
