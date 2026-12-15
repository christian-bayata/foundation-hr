import { toRequestActivities, withArticle } from './request-activity.utility';

const employee = {
  employeeId: 'e1',
  employeeUniqueId: 'EMP-1',
  employeeName: 'Tunji Badmus',
  avatarUrl: null,
  department: 'Legal',
  jobTitle: 'Lawyer',
};
const at = (day: number) =>
  new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`);
const range = [new Date('2026-01-01'), new Date('2027-01-01')] as const;

describe('request activities', () => {
  it('picks a or an', () => {
    expect(withArticle('Employee termination')).toBe('an Employee termination');
    expect(withArticle('Probation extension')).toBe('a Probation extension');
  });

  it('turns a record log into typed events with the request and the employee', () => {
    const events = toRequestActivities(
      {
        _id: 'r1',
        requestType: 'probation-extension',
        requestTypeLabel: 'Probation extension',
        status: 'completed',
        activity: [
          {
            type: 'sent',
            actor: { userId: 'a1', name: 'Temilade' },
            at: at(1),
          },
          {
            type: 'queried',
            actor: { userId: 'e1', name: 'Tunji Badmus' },
            at: at(2),
            reason: null,
          },
          {
            type: 'approved',
            actor: { userId: 'a2', name: 'Funke' },
            at: at(3),
          },
          {
            type: 'approved',
            actor: { userId: 'a1', name: 'Temilade' },
            at: at(4),
          },
          { type: 'auto_marked', actor: null, at: at(4) },
          { type: 'issued', actor: null, at: at(4) },
        ],
      },
      employee,
      ...range,
    );

    expect(events.map((e) => [e.type, e.action])).toEqual([
      ['request_submitted', 'submitted'],
      ['request_step_updated', 'queried'],
      ['request_step_updated', 'approved'],
      ['request_approved', 'approved'],
    ]);
    expect(events[1]).toMatchObject({
      id: 'request:r1:step_updated',
      title: 'Request queried',
      description: 'Tunji Badmus queried the Probation extension request',
      requestType: { id: 'probation-extension', name: 'Probation extension' },
      requestId: 'r1',
      employee,
    });
    expect(events[2].id).toBe('request:r1:step_updated:2');
  });

  it('maps decline, withdrawal and nudge, and skips events outside the window', () => {
    const events = toRequestActivities(
      {
        _id: 'r2',
        requestType: 'employee-termination',
        requestTypeLabel: 'Employee termination',
        status: 'declined',
        activity: [
          {
            type: 'nudged',
            actor: { userId: 'a1', name: 'Temilade' },
            at: at(1),
          },
          {
            type: 'declined',
            actor: { userId: 'a1', name: 'Temilade' },
            at: at(2),
            reason: 'Not eligible',
          },
          {
            type: 'withdrawn',
            actor: { userId: 'a1', name: 'Temilade' },
            at: new Date('2025-01-01'),
          },
        ],
      },
      employee,
      ...range,
    );
    expect(events.map((e) => e.type)).toEqual([
      'request_nudged',
      'request_rejected',
    ]);
    expect(events[1].action).toBe('rejected');
    expect(events[1].description).toBe(
      'Temilade declined the Employee termination request: Not eligible',
    );
  });
});
