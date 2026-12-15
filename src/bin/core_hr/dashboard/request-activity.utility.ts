import { RequestActivityKind } from '../request/enum/request-record.enum';
import { RequestStatus } from '../request/enum/request-record.enum';
import { DashboardActivityType } from './enum/dashboard.enum';
import {
  DashboardActivity,
  DashboardActivityEmployee,
} from './interface/dashboard.interface';

interface RecordLike {
  _id: unknown;
  requestType: string;
  requestTypeLabel?: string | null;
  status: string;
  activity?: Array<{
    type: string;
    actor?: { userId: string; name?: string | null } | null;
    reason?: string | null;
    at: Date | string;
  }> | null;
}

/** "a Probation extension", "an Employee termination". */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label.trim()) ? 'an' : 'a'} ${label}`;
}

const STEP_KINDS = new Set<string>([
  RequestActivityKind.ACCEPTED,
  RequestActivityKind.APPROVED,
  RequestActivityKind.SIGNED,
]);

/**
 * The request events of a record, taken from its own activity log: who sent,
 * approved, queried, declined, withdrew or nudged it, and when.
 */
export function toRequestActivities(
  record: RecordLike,
  employee: DashboardActivityEmployee,
  since: Date,
  until: Date,
  avatarOf: (userId: string) => string | null = () => null,
): DashboardActivity[] {
  const entries = record.activity ?? [];
  const label = record.requestTypeLabel ?? record.requestType;
  const request = `${label} request`;

  // The step that completed the request is the last approval, acceptance or signature.
  let completedAt = -1;
  if (record.status === RequestStatus.COMPLETED) {
    entries.forEach((entry, index) => {
      if (STEP_KINDS.has(entry.type)) completedAt = index;
    });
  }

  const seen = new Map<string, number>();
  const events: DashboardActivity[] = [];

  entries.forEach((entry, index) => {
    const at = new Date(entry.at);
    if (Number.isNaN(at.getTime()) || at < since || at > until) return;

    const who = entry.actor?.name ?? null;
    const subject = who ?? 'Someone';
    let type: DashboardActivityType;
    let action: string;
    let suffix: string;
    let title: string;
    let description: string;

    switch (entry.type) {
      case RequestActivityKind.SENT:
      case RequestActivityKind.RAISED:
      case RequestActivityKind.RESENT:
        type = DashboardActivityType.REQUEST_SUBMITTED;
        action = 'submitted';
        suffix = 'submitted';
        title = 'Request submitted';
        description =
          who && who !== employee.employeeName
            ? `${who} submitted ${withArticle(label)} request for ${employee.employeeName}`
            : `${employee.employeeName} submitted ${withArticle(label)} request`;
        break;
      case RequestActivityKind.ACCEPTED:
      case RequestActivityKind.APPROVED:
      case RequestActivityKind.SIGNED: {
        const verb =
          entry.type === RequestActivityKind.SIGNED
            ? 'signed'
            : entry.type === RequestActivityKind.ACCEPTED
              ? 'accepted'
              : 'approved';
        if (index === completedAt) {
          type = DashboardActivityType.REQUEST_APPROVED;
          action = 'approved';
          suffix = 'approved';
          title = 'Request approved';
          description = `The ${request} for ${employee.employeeName} was approved`;
        } else {
          type = DashboardActivityType.REQUEST_STEP_UPDATED;
          action = 'approved';
          suffix = 'step_updated';
          title = 'Request step approved';
          description = `${subject} ${verb} the ${request}`;
        }
        break;
      }
      case RequestActivityKind.QUERIED:
        type = DashboardActivityType.REQUEST_STEP_UPDATED;
        action = 'queried';
        suffix = 'step_updated';
        title = 'Request queried';
        description = `${subject} queried the ${request}`;
        break;
      case RequestActivityKind.DECLINED:
        type = DashboardActivityType.REQUEST_REJECTED;
        action = 'rejected';
        suffix = 'rejected';
        title = 'Request rejected';
        description = `${subject} declined the ${request}${entry.reason ? `: ${entry.reason}` : ''}`;
        break;
      case RequestActivityKind.WITHDRAWN:
        type = DashboardActivityType.REQUEST_CANCELLED;
        action = 'cancelled';
        suffix = 'cancelled';
        title = 'Request cancelled';
        description = `${subject} withdrew the ${request}`;
        break;
      case RequestActivityKind.NUDGED:
        type = DashboardActivityType.REQUEST_NUDGED;
        action = 'nudged';
        suffix = 'nudged';
        title = 'Request nudged';
        description = `${subject} sent a reminder on the ${request}`;
        break;
      default:
        return;
    }

    const count = (seen.get(suffix) ?? 0) + 1;
    seen.set(suffix, count);
    const base = `request:${String(record._id)}:${suffix}`;

    events.push({
      id: count === 1 ? base : `${base}:${count}`,
      type,
      action,
      title,
      description,
      occurredAt: at.toISOString(),
      actor: entry.actor
        ? {
            userId: entry.actor.userId,
            name: entry.actor.name ?? null,
            avatarUrl: avatarOf(entry.actor.userId),
          }
        : null,
      employee,
      requestType: { id: record.requestType, name: label },
      requestId: String(record._id),
    });
  });

  return events;
}
