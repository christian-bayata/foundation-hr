import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ApprovalChainPreviewDto } from './request-flow.dto';

const check = (direction: string) => {
  const dto = plainToInstance(ApprovalChainPreviewDto, {
    requestType: 'reimbursement',
    direction,
  });
  return { direction: dto.direction, valid: validateSync(dto).length === 0 };
};

describe('ApprovalChainPreviewDto', () => {
  it('accepts to_employee and from_employee as outgoing and incoming', () => {
    expect(check('to_employee')).toEqual({
      direction: 'outgoing',
      valid: true,
    });
    expect(check('from_employee')).toEqual({
      direction: 'incoming',
      valid: true,
    });
  });

  it('still accepts the old values and refuses others', () => {
    expect(check('self_service').valid).toBe(true);
    expect(check('outgoing').valid).toBe(true);
    expect(check('sideways').valid).toBe(false);
  });
});
