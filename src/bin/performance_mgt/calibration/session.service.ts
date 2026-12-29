import { Injectable, OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { buildEmail } from '../../../email/email';
import { AppraisalRepository } from '../appraisals/appraisal.repository';
import type { Appraisal } from '../appraisals/appraisal.schema';
import { hasOpened, stageOf } from '../cycles/cycle.rules';
import { Cycle, STAGE } from '../cycles/cycle.schema';
import { CycleService } from '../cycles/cycle.service';
import type { Settings } from '../settings/settings.defaults';
import { Actor, canReadAll } from '../shared/access/actor';
import { AccessService } from '../shared/access/access.service';
import { ExportRequest, ExportService } from '../shared/access/export.service';
import { ActivityEntity } from '../shared/activity/activity.schema';
import {
  ActivityInput,
  ActivityQuery,
  ActivityService,
} from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { NotifyService } from '../shared/notify/notify.service';
import type { Message } from '../shared/notify/notify.service';
import {
  Directory,
  PeopleService,
  personRef,
} from '../shared/people/people.service';
import { isDuplicateKey, Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import {
  addDays,
  endOfDay,
  matches,
  paginate,
  round,
  toCsv,
} from '../shared/util/format';
import { bandShift } from '../shared/util/scoring';
import type { Paging } from '../shared/util/validation';
import {
  discussReasons,
  distribution,
  groupedDistribution,
  needsChair,
  panelMisfits,
  signersFor,
  tenureGroup,
  voteProblem,
} from './calibration.rules';
import {
  BandMoveRepository,
  DiscussionRepository,
  SessionRepository,
} from './session.repository';
import {
  BandMove,
  CalibrationSession,
  Discussion,
  OPEN_SESSION,
  PanelMember,
} from './session.schema';

type StoredSession = Stored<CalibrationSession>;
type StoredAppraisal = Stored<Appraisal>;
type StoredMove = Stored<BandMove>;
interface Loaded {
  session: StoredSession;
  cycle: Stored<Cycle>;
  settings: Settings;
  /** A second reviewer, who reads only about the people they reviewed. */
  limited: boolean;
  /** Notes and justifications stay with the panel and admins. */
  seesNotes: boolean;
}

const WORKING = ['in_progress', 'returned'];

@Injectable()
export class SessionService implements OnModuleInit {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly discussions: DiscussionRepository,
    private readonly moves: BandMoveRepository,
    private readonly appraisals: AppraisalRepository,
    private readonly cycles: CycleService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
    private readonly access: AccessService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('calibration-lists', (now) => this.sendLists(now));
  }

  // ---- Reading ----

  async load(actor: Actor, id: string): Promise<Loaded> {
    const session =
      (await this.sessions.findById(actor.organizationId, id)) ??
      notFound('Calibration session not found');
    const cycle = await this.cycles.require(
      actor.organizationId,
      session.cycleId,
    );
    const settings = await this.cycles.settingsOf(cycle);
    const committee = ['with_committee', 'signed_off'].includes(session.status)
      ? (await this.committee(actor.organizationId)).ids
      : [];
    const limited =
      !canReadAll(actor) &&
      !this.isPanel(actor, session) &&
      !committee.includes(actor.id);
    if (
      limited &&
      (settings.visibility.secondReviewerSees !== 'appraisal_and_session' ||
        !(await this.appraisals.count(actor.organizationId, {
          sessionId: id,
          secondReviewerId: actor.id,
          status: { $ne: 'exempt' },
        })))
    ) {
      return forbidden('You are not on the panel of this session');
    }
    const seesNotes =
      actor.isAdmin ||
      this.isPanel(actor, session) ||
      (settings.visibility.calibrationNotes === 'admin_panel_and_hr_lead' &&
        actor.isHrLead);
    return {
      session: limited ? this.withoutPanelNotes(session) : session,
      cycle,
      settings,
      limited,
      seesNotes,
    };
  }

  async list(
    actor: Actor,
    query: Paging & { cycleId: string; status?: string },
    now = new Date(),
  ) {
    const cycle = await this.cycles.require(
      actor.organizationId,
      query.cycleId,
    );
    const [sessions, appraisals] = await Promise.all([
      this.sessions.find(
        actor.organizationId,
        { cycleId: query.cycleId },
        { sort: { scheduledFor: 1 } },
      ),
      this.appraisals.find(
        actor.organizationId,
        { cycleId: query.cycleId },
        { select: 'sessionId status person secondReviewerId' },
      ),
    ]);
    const settings = await this.cycles.settingsOf(cycle);
    const reviewed = new Set(
      settings.visibility.secondReviewerSees === 'appraisal_and_session'
        ? appraisals
            .filter(
              (item) =>
                item.secondReviewerId === actor.id && item.status !== 'exempt',
            )
            .map((item) => item.sessionId)
        : [],
    );
    const visible = sessions.flatMap((session) =>
      canReadAll(actor) || this.isPanel(actor, session)
        ? [session]
        : reviewed.has(String(session._id))
          ? [this.withoutPanelNotes(session)]
          : [],
    );
    const rows = visible
      .map((session) => {
        const members = appraisals.filter(
          (item) =>
            item.sessionId === String(session._id) && item.status !== 'exempt',
        );
        const late = members.filter(
          (item) =>
            !['calibration', 'final_sign_off', 'signed_off'].includes(
              item.status,
            ),
        ).length;
        return {
          ...session,
          people: members.length,
          reviewsWaiting: late,
          state: this.state(session, late, now),
        };
      })
      .filter(
        (row) =>
          matches(query.search, row.name) &&
          (!query.status ||
            row.state === query.status ||
            row.status === query.status),
      );
    const unassigned = canReadAll(actor)
      ? appraisals.filter((item) => !item.sessionId && item.status !== 'exempt')
          .length
      : null;
    return {
      ...paginate(rows, query.page, query.limit),
      unassigned,
      cycle: { id: query.cycleId, name: cycle.name },
    };
  }

  async retrieve(actor: Actor, id: string) {
    const { session, cycle, settings } = await this.load(actor, id);
    const [members, discussions, moves] = await Promise.all([
      this.members(session),
      this.discussions.find(
        actor.organizationId,
        { sessionId: id },
        { select: 'status' },
      ),
      this.moves.find(actor.organizationId, { sessionId: id }),
    ]);
    const bands = this.currentBands(members, moves);
    const { ids, chairId } = await this.committee(actor.organizationId);
    return {
      ...session,
      people: members.length,
      reviewsWaiting: members.filter(
        (item) => item.status !== 'calibration' && !item.finalBand,
      ).length,
      toDiscuss: discussions.filter((item) => item.status !== 'discussed')
        .length,
      discussed: discussions.filter((item) => item.status === 'discussed')
        .length,
      movesWaiting: moves.filter((move) => move.status === 'proposed').length,
      movesConfirmed: moves.filter((move) => move.status === 'confirmed')
        .length,
      distribution: this.shape(members, bands, cycle, settings),
      signOff: ['with_committee', 'signed_off'].includes(session.status)
        ? { ...signersFor(ids, members), chairId }
        : null,
    };
  }

  async listDiscussion(
    actor: Actor,
    query: Paging & { sessionId: string; reason?: string; status?: string },
  ) {
    const { session, cycle, settings, limited, seesNotes } = await this.load(
      actor,
      query.sessionId,
    );
    if (session.status === 'not_started')
      await this.refreshList(session, cycle, settings);
    const [items, members, moves] = await Promise.all([
      this.discussions.find(
        actor.organizationId,
        { sessionId: query.sessionId },
        { sort: { 'person.name': 1 } },
      ),
      this.members(session),
      this.moves.find(
        actor.organizationId,
        { sessionId: query.sessionId },
        { sort: { createdAt: 1 } },
      ),
    ]);
    const bands = this.currentBands(members, moves);
    const rows = items
      .filter(
        (item) =>
          !query.reason ||
          item.reasons.includes(query.reason as Discussion['reasons'][number]),
      )
      .filter(
        (item) =>
          (!query.status || item.status === query.status) &&
          matches(query.search, item.person.name),
      )
      .flatMap((item) => {
        const appraisal = members.find(
          (other) => String(other._id) === item.appraisalId,
        );
        if (!appraisal || (limited && appraisal.secondReviewerId !== actor.id))
          return [];
        return [
          {
            ...item,
            ...(seesNotes
              ? {}
              : {
                  notes: [],
                  raised: item.raised && { ...item.raised, note: null },
                }),
            ...this.personRow(appraisal, bands),
            moves: moves
              .filter((move) => move.appraisalId === item.appraisalId)
              .map((move) =>
                seesNotes
                  ? move
                  : { ...move, justification: null, declineReason: null },
              ),
            canVote: voteProblem(actor.id, session, appraisal) === null,
          },
        ];
      });
    return { ...paginate(rows, query.page, query.limit), seesNotes };
  }

  async board(actor: Actor, id: string) {
    const { session, cycle, settings, limited } = await this.load(actor, id);
    const [members, moves] = await Promise.all([
      this.members(session),
      this.moves.find(actor.organizationId, { sessionId: id }),
    ]);
    const bands = this.currentBands(members, moves);
    const shown = this.shown(actor, members, limited);
    const shares = this.shape(members, bands, cycle, settings);
    return {
      bands: shares.map((band) => ({
        ...band,
        members: shown
          .filter((item) => bands.get(String(item._id)) === band.key)
          .map((item) => this.personRow(item, bands)),
      })),
      notRated: shown
        .filter((item) => !bands.get(String(item._id)))
        .map((item) => this.personRow(item, bands)),
    };
  }

  async participants(
    actor: Actor,
    query: Paging & { sessionId: string; band?: string; managerId?: string },
  ) {
    const { session, limited } = await this.load(actor, query.sessionId);
    const [members, moves] = await Promise.all([
      this.members(session),
      this.moves.find(actor.organizationId, { sessionId: query.sessionId }),
    ]);
    const bands = this.currentBands(members, moves);
    const rows = this.shown(actor, members, limited)
      .map((item) => this.personRow(item, bands))
      .filter(
        (row) =>
          matches(
            query.search,
            row.person.name,
            row.managerName,
            row.person.department,
          ) &&
          (!query.band || row.currentBand === query.band) &&
          (!query.managerId || row.managerId === query.managerId),
      );
    return paginate(rows, query.page, query.limit);
  }

  async distribution(
    actor: Actor,
    id: string,
    by: 'band' | 'department' | 'manager' | 'fairness',
  ) {
    const { session, cycle, settings } = await this.load(actor, id);
    const [members, moves] = await Promise.all([
      this.members(session),
      this.moves.find(actor.organizationId, { sessionId: id }),
    ]);
    const bands = this.currentBands(members, moves);
    const group = (
      groupOf: (item: StoredAppraisal) => string | null,
      minimum?: number,
    ) =>
      groupedDistribution(
        members,
        groupOf,
        (item) => bands.get(String(item._id)) ?? null,
        cycle.bands,
        settings.calibration,
        minimum,
      );

    if (by === 'band')
      return { by, bands: this.shape(members, bands, cycle, settings) };
    if (by === 'department')
      return { by, groups: group((item) => item.person.department) };
    if (by === 'manager')
      return {
        by,
        groups: group(
          (item) => item.managerName,
          settings.calibration.compareManagersFrom,
        ),
      };
    if (!actor.isAdmin)
      return forbidden(
        'Only a performance admin or HR lead can see the fairness view',
      );
    const directory = await this.people.directory(actor.organizationId);
    return {
      by,
      gender: group((item) => directory.get(item.person.id)?.sex ?? null),
      employmentType: group(
        (item) => directory.get(item.person.id)?.jobType ?? null,
      ),
      tenure: group((item) =>
        tenureGroup(directory.get(item.person.id)?.employmentDate ?? null),
      ),
    };
  }

  async listActivity(
    actor: Actor,
    query: ActivityQuery & { sessionId: string },
  ) {
    const { limited } = await this.load(actor, query.sessionId);
    if (limited)
      return forbidden('Only the panel can see the activity of a session');
    return this.activity.list(
      actor,
      { entity: ActivityEntity.CALIBRATION, entityId: query.sessionId },
      query,
    );
  }

  async export(actor: Actor, id: string, request: ExportRequest) {
    const { session, cycle, settings, limited, seesNotes } = await this.load(
      actor,
      id,
    );
    if (limited || (request.includeRestricted && !seesNotes))
      return forbidden(
        limited
          ? 'Only the panel can export a session'
          : 'Justifications stay with the panel and performance admins',
      );
    await this.exports.allow(actor, settings, request, {
      entity: ActivityEntity.CALIBRATION,
      entityId: id,
      cycleId: session.cycleId,
      what: 'Calibration session',
    });
    const [members, moves] = await Promise.all([
      this.members(session),
      this.moves.find(
        actor.organizationId,
        { sessionId: id, status: 'confirmed' },
        { sort: { decidedAt: 1 } },
      ),
    ]);
    const bands = this.currentBands(members, moves);
    const name = (key?: string | null) =>
      cycle.bands.find((band) => band.key === key)?.name ?? null;
    const columns = [
      'employee',
      'department',
      'manager',
      'score',
      'band_before',
      'band_after',
      'moved',
    ];
    if (request.includeRestricted)
      columns.push(
        'justification',
        'employee_reason',
        'proposed_by',
        'confirmed_by',
      );
    return toCsv(
      session.name,
      members.map((item) => {
        const row = this.personRow(item, bands);
        const move = moves
          .filter((other) => other.appraisalId === row.appraisalId)
          .at(-1);
        return {
          employee: item.person.name,
          department: item.person.department,
          manager: item.managerName,
          score: row.score,
          band_before: name(row.band),
          band_after: name(row.currentBand),
          moved: move ? 'yes' : 'no',
          justification: move?.justification,
          employee_reason: move?.employeeReason,
          proposed_by: move?.proposedByName,
          confirmed_by: move?.decidedByName,
        };
      }),
      columns,
    );
  }

  // ---- Setting up ----

  async add(actor: Actor, body: any) {
    const cycle = await this.cycles.requireOpen(
      actor.organizationId,
      body.cycleId,
    );
    const stage =
      stageOf(cycle, STAGE.CALIBRATION) ??
      badRequest('This cycle has no calibration stage');
    const settings = await this.cycles.settingsOf(cycle);
    const directory = await this.people.directory(actor.organizationId);
    await this.checkDepartments(
      actor.organizationId,
      body.cycleId,
      body.departmentIds,
      directory,
    );
    const dueBy =
      body.dueBy ??
      (stage.endDate > body.scheduledFor ? stage.endDate : body.scheduledFor);
    const signOff = stageOf(cycle, STAGE.SIGN_OFF);
    if (signOff && dueBy > endOfDay(signOff.endDate))
      return badRequest('The session must finish before final sign-off ends');

    const panel = this.buildPanel(directory, body.panelIds, body.chairId);
    await this.checkPanel(actor.organizationId, directory, panel, settings);
    await this.checkMembers(
      actor.organizationId,
      body.cycleId,
      body.departmentIds,
      panel,
      settings,
    );
    const session = await this.sessions.create(actor.organizationId, {
      cycleId: body.cycleId,
      name: body.name,
      departmentIds: body.departmentIds,
      panel,
      scheduledFor: body.scheduledFor,
      dueBy,
      createdById: actor.id,
    });
    const people = await this.gather(session);
    await this.log(actor, session, {
      event: 'session_created',
      title: 'Session created',
      detail: `${people} people`,
    });
    if (settings.notifications.calibrationScheduled)
      await this.invite(actor, session, directory);
    return { ...session, people };
  }

  async update(actor: Actor, id: string, body: any) {
    const { session, settings } = await this.load(actor, id);
    if (!OPEN_SESSION.includes(session.status))
      return conflict('Reopen the session before changing it');
    if (body.departmentIds && session.status !== 'not_started')
      return conflict('Departments are fixed once a session starts');
    const scheduledFor = body.scheduledFor ?? session.scheduledFor;
    if ((body.dueBy ?? session.dueBy) < scheduledFor)
      return badRequest('The session cannot be due before it meets');

    const directory = await this.people.directory(actor.organizationId);
    const departmentIds = body.departmentIds ?? session.departmentIds;
    if (body.departmentIds)
      await this.checkDepartments(
        actor.organizationId,
        session.cycleId,
        departmentIds,
        directory,
        id,
      );
    const { panelIds, chairId, ...change } = body;
    if (panelIds || chairId) {
      const ids = panelIds ?? session.panel.map((member) => member.id);
      change.panel = this.buildPanel(
        directory,
        ids,
        chairId ?? session.panel.find((member) => member.chair)!.id,
      );
      if (panelIds)
        await this.checkPanel(
          actor.organizationId,
          directory,
          change.panel,
          settings,
        );
      const pending = await this.moves.find(actor.organizationId, {
        sessionId: id,
        status: 'proposed',
      });
      if (
        pending.some(
          (move) =>
            !change.panel.some(
              (member: PanelMember) => member.id === move.proposedById,
            ),
        )
      ) {
        return conflict(
          'A panel member with an open proposal cannot leave the panel',
        );
      }
    }
    await this.checkMembers(
      actor.organizationId,
      session.cycleId,
      departmentIds,
      change.panel ?? session.panel,
      settings,
    );
    const saved = await this.save(session, [session.status], change);
    if (body.departmentIds) {
      await this.appraisals.updateMany(
        actor.organizationId,
        { sessionId: id, 'person.departmentId': { $nin: departmentIds } },
        { $set: { sessionId: null } },
      );
      await this.gather(saved);
      await this.discussions.remove(actor.organizationId, { sessionId: id });
    }
    await this.log(actor, saved, {
      event: 'session_updated',
      title: 'Session changed',
      detail: Object.keys(body).join(', '),
    });
    return saved;
  }

  async start(actor: Actor, id: string) {
    const { session, cycle, settings } = await this.loadToRun(actor, id);
    if (session.status !== 'not_started')
      return conflict('This session has already started');
    if (!hasOpened(cycle, STAGE.CALIBRATION))
      return conflict('Calibration has not opened yet');
    await this.gather(session);
    const members = await this.members(session);
    if (!members.length) return badRequest('There is no one in this session');
    const waiting = members.filter((item) => item.status !== 'calibration');
    if (waiting.length) {
      return conflict(
        `${waiting.length} reviews are not finished: ${waiting
          .slice(0, 10)
          .map((item) => item.person.name)
          .join(', ')}${waiting.length > 10 ? ' and others' : ''}`,
      );
    }
    await this.checkMembers(
      actor.organizationId,
      session.cycleId,
      session.departmentIds,
      session.panel,
      settings,
    );
    await this.refreshList(session, cycle, settings);
    const saved = await this.save(session, ['not_started'], {
      status: 'in_progress',
      startedAt: new Date(),
    });
    await this.log(actor, saved, {
      event: 'session_opened',
      title: 'Session opened',
    });
    return saved;
  }

  // ---- Discussion ----

  async raise(
    actor: Actor,
    id: string,
    body: { appraisalId: string; reason: string; note: string | null },
  ) {
    const { session, cycle, settings } = await this.load(actor, id);
    if (!this.isPanel(actor, session) && !actor.isAdmin)
      return forbidden('Only the panel can raise someone');
    if (!OPEN_SESSION.includes(session.status))
      return conflict('This session is closed');
    const appraisal = await this.member(session, body.appraisalId);
    if (session.status === 'not_started')
      await this.refreshList(session, cycle, settings);
    const raised = {
      byId: actor.id,
      byName: actor.name,
      reason: body.reason,
      note: body.note,
      at: new Date(),
    };
    const change = { raised, status: 'to_discuss' as const, outcome: null };
    const where = { sessionId: id, appraisalId: body.appraisalId };
    let saved = await this.discussions.update(actor.organizationId, where, {
      $set: change,
      $addToSet: { reasons: 'raised' },
    });
    if (!saved) {
      try {
        saved = await this.discussions.create(actor.organizationId, {
          ...where,
          person: appraisal.person,
          reasons: ['raised'],
          ...change,
        });
      } catch (error) {
        if (isDuplicateKey(error))
          return conflict('Someone has just raised this person');
        throw error;
      }
    }
    await this.log(actor, session, {
      event: 'person_raised',
      title: 'Raised for discussion',
      detail: body.reason.replace(/_/g, ' '),
      ...this.affected(appraisal),
      restricted: true,
    });
    return saved;
  }

  async addNote(actor: Actor, id: string, appraisalId: string, text: string) {
    const { session } = await this.loadWorking(actor, id);
    const entry = {
      id: new Types.ObjectId().toString(),
      text,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
    };
    return this.changeDiscussion(session, appraisalId, {
      $push: { notes: entry },
    });
  }

  /** Records that the panel talked about someone and left the rating alone. */
  async keep(
    actor: Actor,
    id: string,
    appraisalId: string,
    text: string | null,
  ) {
    const { session } = await this.loadWorking(actor, id);
    const appraisal = await this.member(session, appraisalId);
    const problem = voteProblem(actor.id, session, appraisal);
    if (problem) return forbidden(problem);
    if (
      await this.moves.count(actor.organizationId, {
        sessionId: id,
        appraisalId,
        status: 'proposed',
      })
    ) {
      return conflict(
        'A move for this person is still waiting for a second yes',
      );
    }
    const notes = text
      ? {
          $push: {
            notes: {
              id: new Types.ObjectId().toString(),
              text,
              byId: actor.id,
              byName: actor.name,
              at: new Date(),
            },
          },
        }
      : {};
    const saved = await this.changeDiscussion(session, appraisalId, {
      $set: { status: 'discussed', outcome: 'kept' },
      ...notes,
    });
    await this.log(actor, session, {
      event: 'rating_kept',
      title: 'Rating kept',
      ...this.affected(appraisal),
      restricted: true,
    });
    return saved;
  }

  async defer(actor: Actor, id: string, appraisalId: string) {
    const { session } = await this.loadWorking(actor, id);
    return this.changeDiscussion(session, appraisalId, {
      $set: { status: 'waiting', outcome: null },
    });
  }

  // ---- Moving ratings ----

  async propose(
    actor: Actor,
    id: string,
    body: {
      appraisalId: string;
      toBand: string;
      reason: string;
      justification: string;
      employeeReason: string;
    },
  ) {
    const { session, cycle } = await this.loadWorking(actor, id);
    const appraisal = await this.member(session, body.appraisalId);
    const problem = voteProblem(actor.id, session, appraisal);
    if (problem) return forbidden(problem);
    if (!cycle.bands.some((band) => band.key === body.toBand))
      return badRequest('Choose one of the bands of this cycle');
    const moves = await this.moves.find(actor.organizationId, {
      sessionId: id,
    });
    const from =
      this.currentBands([appraisal], moves).get(body.appraisalId) ??
      badRequest('This person has no rating yet');
    if (from === body.toBand)
      return badRequest('This person is already in that band');
    try {
      const move = await this.moves.create(actor.organizationId, {
        sessionId: id,
        appraisalId: body.appraisalId,
        person: appraisal.person,
        from,
        to: body.toBand,
        reason: body.reason,
        justification: body.justification,
        employeeReason: body.employeeReason,
        proposedById: actor.id,
        proposedByName: actor.name,
      });
      const { matched } = await this.markDiscussion(session, appraisal, {
        status: 'waiting',
        outcome: null,
      });
      if (!matched)
        await this.discussions.create(actor.organizationId, {
          sessionId: id,
          appraisalId: body.appraisalId,
          person: appraisal.person,
          reasons: ['raised'],
          status: 'waiting',
        });
      await this.logMove(
        actor,
        session,
        move,
        'move_proposed',
        'Rating move proposed',
        body.justification,
      );
      const directory = await this.people.directory(actor.organizationId);
      const others = session.panel.filter(
        (member) =>
          voteProblem(member.id, session, appraisal) === null &&
          member.id !== actor.id,
      );
      await this.notify.send(
        actor,
        others.map((member) => directory.get(member.id)),
        {
          title: `A rating move needs a second yes`,
          message: `${actor.name} proposed a move in ${session.name}. Please confirm or decline it.`,
          entityId: id,
          email: false,
        },
      );
      return {
        ...move,
        needsChair: needsChair(
          session,
          bandShift(from, body.toBand, cycle.bands),
          [actor.id],
        ),
      };
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('There is already an open proposal for this person');
      throw error;
    }
  }

  async confirm(actor: Actor, id: string, moveId: string) {
    const { session, cycle } = await this.loadWorking(actor, id);
    const { move, appraisal } = await this.openMove(session, moveId);
    if (move.proposedById === actor.id)
      return forbidden(
        'Someone else on the panel has to confirm your proposal',
      );
    const problem = voteProblem(actor.id, session, appraisal);
    if (problem) return forbidden(problem);
    if (
      needsChair(session, bandShift(move.from, move.to, cycle.bands), [
        move.proposedById,
        actor.id,
      ])
    ) {
      return forbidden(
        'A move of two bands needs the chair to propose or confirm it',
      );
    }
    const saved = await this.decide(actor, move, 'confirmed');
    await this.markDiscussion(session, appraisal, {
      status: 'discussed',
      outcome: 'moved',
    });
    await this.logMove(actor, session, saved, 'rating_moved', 'Rating moved');
    return saved;
  }

  async decline(actor: Actor, id: string, moveId: string, reason: string) {
    const { session } = await this.loadWorking(actor, id);
    const { move, appraisal } = await this.openMove(session, moveId);
    if (move.proposedById === actor.id)
      return forbidden('Withdraw your own proposal instead');
    const problem = voteProblem(actor.id, session, appraisal);
    if (problem) return forbidden(problem);
    const saved = await this.decide(actor, move, 'declined', reason);
    await this.markDiscussion(session, appraisal, {
      status: 'to_discuss',
      outcome: null,
    });
    await this.logMove(
      actor,
      session,
      saved,
      'move_declined',
      'Rating move declined',
      reason,
    );
    return saved;
  }

  async withdraw(actor: Actor, id: string, moveId: string) {
    const { session } = await this.loadWorking(actor, id);
    const { move, appraisal } = await this.openMove(session, moveId);
    if (move.proposedById !== actor.id)
      return forbidden('Only the person who proposed a move can withdraw it');
    const saved = await this.decide(actor, move, 'withdrawn');
    await this.markDiscussion(session, appraisal, {
      status: 'to_discuss',
      outcome: null,
    });
    await this.logMove(
      actor,
      session,
      saved,
      'move_withdrawn',
      'Rating move withdrawn',
    );
    return saved;
  }

  // ---- Closing ----

  async finalise(actor: Actor, id: string, guideNote: string | null) {
    const { session, cycle, settings } = await this.loadToRun(actor, id);
    if (!WORKING.includes(session.status))
      return conflict('Only a session in progress can be finalised');
    const [members, moves, discussions] = await Promise.all([
      this.members(session),
      this.moves.find(
        actor.organizationId,
        { sessionId: id },
        { sort: { decidedAt: 1 } },
      ),
      this.discussions.find(actor.organizationId, { sessionId: id }),
    ]);
    const notReady = members.filter((item) => item.status !== 'calibration');
    if (notReady.length)
      return conflict(
        `${notReady.map((item) => item.person.name).join(', ')} still have a review to finish`,
      );
    const waiting = moves.filter((move) => move.status === 'proposed').length;
    if (waiting)
      return conflict(`${waiting} moves are waiting for a second yes`);
    const open = discussions.filter((item) => item.status !== 'discussed');
    if (open.length)
      return conflict(`${open.length} people still have to be discussed`);

    const bands = this.currentBands(members, moves);
    const outside = this.shape(members, bands, cycle, settings).filter(
      (band) => band.withinGuide === false,
    );
    if (outside.length && settings.calibration.noteOutsideGuide && !guideNote) {
      return badRequest(
        `${outside.map((band) => band.name).join(', ')} sit outside the guide. Add a note to say why.`,
      );
    }

    // Claim the session first, so no move can slip in while bands are written.
    const saved = await this.save(
      session,
      WORKING as StoredSession['status'][],
      {
        status: 'finalised',
        finalisedAt: new Date(),
        guideNote,
        returnReason: null,
      },
    );
    const settled = await this.moves.find(actor.organizationId, {
      sessionId: id,
    });
    if (
      settled.length !== moves.length ||
      settled.some(
        (move) =>
          !moves.some(
            (old) =>
              String(old._id) === String(move._id) &&
              old.status === move.status,
          ),
      )
    ) {
      await this.save(saved, ['finalised'], {
        status: session.status,
        finalisedAt: null,
        guideNote: session.guideNote,
      });
      return conflict(
        'A rating move came in while you were finalising. Check it and try again.',
      );
    }
    const direct =
      settings.workflow.approvalChain === 'manager_hod' ||
      !stageOf(cycle, STAGE.SIGN_OFF);
    for (const item of members) {
      const move = moves
        .filter(
          (other) =>
            other.appraisalId === String(item._id) &&
            other.status === 'confirmed',
        )
        .at(-1);
      const finalBand = bands.get(String(item._id))!;
      await this.appraisals.update(
        actor.organizationId,
        { _id: item._id, status: 'calibration', sessionId: id },
        {
          finalBand,
          finalReason:
            finalBand !== item.band ? (move?.employeeReason ?? null) : null,
          ...(direct ? { status: 'signed_off' } : {}),
        },
      );
    }
    await this.log(actor, saved, {
      event: 'session_finalised',
      title: 'Session finalised',
      detail: guideNote,
    });
    return direct
      ? this.save(saved, ['finalised'], { status: 'signed_off' })
      : saved;
  }

  async sendForSignOff(actor: Actor, id: string) {
    const { session } = await this.loadToRun(actor, id);
    if (session.status !== 'finalised')
      return conflict('Finalise the session before sending it');
    const members = await this.members(session);
    const { ids } = await this.committee(actor.organizationId);
    const { signers } = signersFor(ids, members);
    if (!signers.length)
      return badRequest(
        'No committee member is free to sign. Add someone who did not review these people.',
      );
    const saved = await this.save(session, ['finalised'], {
      status: 'with_committee',
      signatures: [],
    });
    await this.appraisals.updateMany(
      actor.organizationId,
      { sessionId: id, status: 'calibration' },
      { $set: { status: 'final_sign_off' } },
    );
    const directory = await this.people.directory(actor.organizationId);
    await this.notify.send(
      actor,
      signers.map((memberId) => directory.get(memberId)),
      {
        title: `${session.name} is ready to sign`,
        message: `The ratings of ${members.length} people are waiting for your signature.`,
        entityId: id,
        design: (options) =>
          buildEmail(
            'AP-10',
            {
              session: session.name,
              signed: `0 of ${signers.length}`,
              due_date: null,
            },
            options,
          ),
      },
    );
    await this.log(actor, saved, {
      event: 'sent_for_sign_off',
      title: 'Sent for sign-off',
    });
    return saved;
  }

  async reopen(actor: Actor, id: string, reason: string) {
    const { session, cycle, settings } = await this.load(actor, id);
    if (!settings.calibration.allowReopen)
      return forbidden('Reopening sessions is turned off in settings');
    if (cycle.release)
      return conflict(
        'Results are scheduled. Cancel the release before reopening a session.',
      );
    await this.cycles.requireOpen(actor.organizationId, session.cycleId);
    const saved = await this.save(
      session,
      ['finalised', 'with_committee', 'signed_off'],
      {
        status: 'in_progress',
        finalisedAt: null,
        signatures: [],
      },
    );
    await this.backToCalibration(saved);
    await this.log(actor, saved, {
      event: 'session_reopened',
      title: 'Session reopened',
      detail: reason,
    });
    return saved;
  }

  async setDepartmentNote(actor: Actor, id: string, text: string) {
    const { session } = await this.loadToRun(actor, id);
    if (session.status === 'not_started')
      return conflict('Add the note once the session has met');
    const saved = await this.save(session, [session.status], {
      departmentNote: text,
    });
    const directory = await this.people.directory(actor.organizationId);
    const heads = session.departmentIds.map((departmentId) =>
      directory.get(directory.department(departmentId)?.headId),
    );
    await this.notify.send(actor, heads, {
      title: `A note on ${session.name}`,
      message: text,
      entityId: id,
    });
    await this.log(actor, saved, {
      event: 'department_note_added',
      title: 'Note sent to the department',
      restricted: true,
    });
    return { departmentNote: saved.departmentNote };
  }

  // ---- Final sign-off ----

  async listSignOff(actor: Actor, cycleId: string) {
    const [{ ids, chairId }, sessions, directory] = await Promise.all([
      this.committee(actor.organizationId),
      this.sessions.find(
        actor.organizationId,
        { cycleId },
        { sort: { name: 1 } },
      ),
      this.people.directory(actor.organizationId),
    ]);
    if (!canReadAll(actor) && !ids.includes(actor.id))
      return forbidden('You are not on the review committee');
    const cycle = await this.cycles.require(actor.organizationId, cycleId);
    const settings = await this.cycles.settingsOf(cycle);
    const nameOf = (memberId: string) => ({
      id: memberId,
      name: directory.get(memberId)?.name ?? 'Former member',
    });
    const rows = await Promise.all(
      sessions
        .filter(
          (session) =>
            canReadAll(actor) ||
            ['with_committee', 'signed_off'].includes(session.status),
        )
        .map(async (session) => {
          const [members, moves] = await Promise.all([
            this.members(session),
            this.moves.find(actor.organizationId, {
              sessionId: String(session._id),
              status: 'confirmed',
            }),
          ]);
          const { signers, sittingOut } = signersFor(ids, members);
          return {
            id: String(session._id),
            name: session.name,
            status: session.status,
            people: members.length,
            moved: moves.length,
            guideNote: session.guideNote,
            returnReason: session.returnReason,
            distribution: this.shape(
              members,
              this.currentBands(members, moves),
              cycle,
              settings,
            ),
            signatures: session.signatures,
            waitingFor:
              session.status === 'with_committee'
                ? signers
                    .filter(
                      (memberId) =>
                        !session.signatures.some(
                          (item) => item.memberId === memberId,
                        ),
                    )
                    .map(nameOf)
                : [],
            sittingOut: sittingOut.map(nameOf),
            canSign:
              session.status === 'with_committee' &&
              signers.includes(actor.id) &&
              !session.signatures.some((item) => item.memberId === actor.id),
          };
        }),
    );
    return {
      committee: ids.map((memberId) => ({
        ...nameOf(memberId),
        chair: memberId === chairId,
      })),
      sessions: rows,
    };
  }

  async sign(actor: Actor, id: string) {
    const { session, signers } = await this.loadToSign(actor, id);
    const signed = await this.sessions.update(
      actor.organizationId,
      {
        _id: id,
        status: 'with_committee',
        'signatures.memberId': { $ne: actor.id },
      },
      {
        $push: {
          signatures: { memberId: actor.id, name: actor.name, at: new Date() },
        },
      },
    );
    if (!signed)
      return conflict(
        'You have already signed, or the session has just been returned',
      );
    await this.log(actor, session, {
      event: 'signed',
      title: 'Ratings signed',
    });
    if (
      !signers.every((memberId) =>
        signed.signatures.some((item) => item.memberId === memberId),
      )
    )
      return signed;

    const done = await this.sessions.update(
      actor.organizationId,
      { _id: id, status: 'with_committee' },
      { status: 'signed_off' },
    );
    if (!done) return signed;
    await this.appraisals.updateMany(
      actor.organizationId,
      { sessionId: id, status: 'final_sign_off' },
      { $set: { status: 'signed_off' } },
    );
    await this.log(actor, done, {
      event: 'session_signed_off',
      title: 'Session signed off',
    });
    return done;
  }

  /** Sends ratings back to the panel. Everyone has to sign again afterwards. */
  async returnToPanel(actor: Actor, id: string, reason: string) {
    const { session } = await this.loadToSign(actor, id);
    const saved = await this.save(session, ['with_committee'], {
      status: 'returned',
      returnReason: reason,
      signatures: [],
      finalisedAt: null,
    });
    await this.backToCalibration(saved);
    const directory = await this.people.directory(actor.organizationId);
    await this.notify.send(
      actor,
      session.panel.map((member) => directory.get(member.id)),
      {
        title: `${session.name} was returned`,
        message: `${actor.name} returned the ratings: ${reason}`,
        entityId: id,
      },
    );
    await this.log(actor, saved, {
      event: 'session_returned',
      title: 'Returned to the panel',
      detail: reason,
    });
    return saved;
  }

  // ---- Job ----

  /** Sends each panel its list a few days before it meets. */
  async sendLists(now: Date): Promise<void> {
    const soon = await this.sessions.findAcrossOrganizations({
      status: 'not_started',
      scheduledFor: { $gt: now, $lte: addDays(now, 30) },
    });
    for (const session of soon) {
      const cycle = await this.cycles.require(
        session.organizationId,
        session.cycleId,
      );
      if (cycle.status !== 'active') continue;
      const settings = await this.cycles.settingsOf(cycle);
      if (
        session.scheduledFor >
        addDays(now, settings.calibration.discuss.listDaysBefore)
      )
        continue;
      const count = await this.refreshList(session, cycle, settings);
      const directory = await this.people.directory(
        session.organizationId,
        now,
      );
      await this.notify.remind(
        session.organizationId,
        `list:${String(session._id)}`,
        session.panel.flatMap((member) => directory.get(member.id) ?? []),
        {
          title: `${session.name} meets on ${session.scheduledFor.toDateString()}`,
          message: `${count} people are on the list to discuss. Please read their reviews first.`,
          entityId: session._id,
          design: this.panelEmail(session, count),
        },
        60 * 86_400_000,
        now,
      );
    }
  }

  // ---- Inside ----

  private async committee(
    organizationId: string,
  ): Promise<{ ids: string[]; chairId: string | null }> {
    // Committee members are set once for every cycle, so read the live setting.
    const { committeeIds, committeeChairId } = (
      await this.cycles.liveSettings(organizationId)
    ).workflow;
    return { ids: committeeIds, chairId: committeeChairId };
  }

  private isPanel(actor: Actor, session: CalibrationSession): boolean {
    return session.panel.some((member) => member.id === actor.id);
  }

  /** The panel's own words, left out of what a second reviewer reads. */
  private withoutPanelNotes(session: StoredSession): StoredSession {
    return {
      ...session,
      guideNote: null,
      returnReason: null,
      departmentNote: null,
    };
  }

  private shown(
    actor: Actor,
    members: StoredAppraisal[],
    limited: boolean,
  ): StoredAppraisal[] {
    return limited
      ? members.filter((item) => item.secondReviewerId === actor.id)
      : members;
  }

  private state(session: StoredSession, late: number, now: Date): string {
    if (
      ['finalised', 'with_committee', 'signed_off', 'returned'].includes(
        session.status,
      )
    )
      return session.status;
    if (endOfDay(session.dueBy) < now) return 'overdue';
    if (session.status === 'not_started')
      return late ? 'reviews_late' : 'ready';
    return session.status;
  }

  private members(session: StoredSession): Promise<StoredAppraisal[]> {
    return this.appraisals.find(
      session.organizationId,
      { sessionId: String(session._id), status: { $ne: 'exempt' } },
      { sort: { 'person.name': 1 } },
    );
  }

  private async member(
    session: StoredSession,
    appraisalId: string,
  ): Promise<StoredAppraisal> {
    return (
      (await this.appraisals.findOne(session.organizationId, {
        _id: appraisalId,
        sessionId: String(session._id),
        status: { $ne: 'exempt' },
      })) ?? notFound('This person is not in the session')
    );
  }

  /** Each person's band with the confirmed moves applied. */
  private currentBands(
    members: StoredAppraisal[],
    moves: StoredMove[],
  ): Map<string, string | null> {
    const confirmed = moves
      .filter((move) => move.status === 'confirmed')
      .sort((a, b) => a.decidedAt!.getTime() - b.decidedAt!.getTime());
    return new Map(
      members.map((item) => {
        const last = confirmed
          .filter((move) => move.appraisalId === String(item._id))
          .at(-1);
        return [String(item._id), last?.to ?? item.band];
      }),
    );
  }

  private shape(
    members: StoredAppraisal[],
    bands: Map<string, string | null>,
    cycle: Cycle,
    settings: Settings,
  ) {
    return distribution(
      members.map((item) => bands.get(String(item._id)) ?? null),
      cycle.bands,
      settings.calibration.tolerance,
      settings.calibration.smallestSessionToCompare,
    );
  }

  private personRow(item: StoredAppraisal, bands: Map<string, string | null>) {
    const score = (value?: number | null) =>
      value === null || value === undefined ? null : round(value);
    return {
      appraisalId: String(item._id),
      person: item.person,
      managerId: item.managerId,
      managerName: item.managerName,
      score: score(item.scores?.overall),
      selfScore: score(item.selfScores?.overall),
      band: item.band,
      currentBand: bands.get(String(item._id)) ?? null,
      previousBand: item.previousBand,
    };
  }

  private async loadToRun(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    const chair =
      loaded.session.panel.find((member) => member.chair)?.id === actor.id;
    if (!actor.isAdmin && !chair)
      return forbidden('Only the chair or a performance admin can do this');
    await this.cycles.requireOpen(actor.organizationId, loaded.session.cycleId);
    return loaded;
  }

  private async loadWorking(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    if (!this.isPanel(actor, loaded.session) && !actor.isAdmin)
      return forbidden('Only the panel can do this');
    if (!WORKING.includes(loaded.session.status))
      return conflict('This session is not in progress');
    await this.cycles.requireOpen(actor.organizationId, loaded.session.cycleId);
    return loaded;
  }

  private async loadToSign(actor: Actor, id: string) {
    const session =
      (await this.sessions.findById(actor.organizationId, id)) ??
      notFound('Calibration session not found');
    const { ids } = await this.committee(actor.organizationId);
    if (!ids.includes(actor.id))
      return forbidden('Only the review committee can do this');
    if (session.status !== 'with_committee')
      return conflict('This session is not waiting for signatures');
    await this.cycles.requireOpen(actor.organizationId, session.cycleId);
    const { signers } = signersFor(ids, await this.members(session));
    if (!signers.includes(actor.id))
      return forbidden(
        'You reviewed or are part of this group, so you sit this one out',
      );
    return { session, signers };
  }

  private buildPanel(
    directory: Directory,
    panelIds: string[],
    chairId: string,
  ): PanelMember[] {
    const members = panelIds.map((id) => directory.require(id, 'panel member'));
    const chair = directory.get(chairId)?.id;
    if (!members.some((member) => member.id === chair))
      return badRequest('The chair must be on the panel');
    if (new Set(members.map((member) => member.id)).size !== members.length)
      return badRequest('Someone is on the panel twice');
    return members.map((member) => ({
      ...personRef(member),
      chair: member.id === chair,
    }));
  }

  private async checkPanel(
    organizationId: string,
    directory: Directory,
    panel: PanelMember[],
    settings: Settings,
  ): Promise<void> {
    const { panelComposition } = settings.calibration;
    const { admins, hrLeads } = await this.access.managers(organizationId);
    const people = (ids: string[]) =>
      new Set(ids.flatMap((id) => directory.get(id)?.id ?? []));
    const misfits = panelMisfits(panel, panelComposition, {
      head: (id) => directory.isHead(id),
      admin: people(admins),
      hrLead: people(hrLeads),
    });
    if (misfits.length) {
      const allowed = {
        hod_and_admin: 'heads of department and performance admins',
        hod_only: 'heads of department',
        hod_and_hr_lead: 'heads of department and HR leads',
      }[panelComposition];
      badRequest(
        `${misfits.map((member) => member.name).join(', ')} cannot sit on this panel. It is made up of ${allowed}.`,
      );
    }
  }

  private async checkDepartments(
    organizationId: string,
    cycleId: string,
    ids: string[],
    directory: Directory,
    except?: string,
  ) {
    if (ids.some((id) => !directory.department(id)))
      return badRequest('Choose departments from the list');
    const others = await this.sessions.find(organizationId, {
      cycleId,
      departmentIds: { $in: ids },
    });
    const taken = others.filter((session) => String(session._id) !== except);
    if (taken.length)
      return conflict(
        `${taken.map((session) => session.name).join(', ')} already covers one of these departments`,
      );
  }

  private async checkMembers(
    organizationId: string,
    cycleId: string,
    departmentIds: string[],
    panel: PanelMember[],
    settings: Settings,
  ) {
    const people = await this.appraisals.find(
      organizationId,
      {
        cycleId,
        'person.departmentId': { $in: departmentIds },
        status: { $ne: 'exempt' },
      },
      { select: 'person' },
    );
    const { maxSessionSize } = settings.calibration;
    if (maxSessionSize && people.length > maxSessionSize) {
      return badRequest(
        `A session holds at most ${maxSessionSize} people. This one would have ${people.length}.`,
      );
    }
    const own = panel.filter((member) =>
      people.some((item) => item.person.id === member.id),
    );
    if (own.length) {
      return badRequest(
        `${own.map((member) => member.name).join(', ')} cannot sit on the panel that rates them`,
      );
    }
  }

  /** Brings in everyone from the session's departments who is not in one yet. */
  private gather(session: StoredSession): Promise<number> {
    return this.appraisals.updateMany(
      session.organizationId,
      {
        cycleId: session.cycleId,
        sessionId: null,
        status: { $ne: 'exempt' },
        'person.departmentId': { $in: session.departmentIds },
      },
      { $set: { sessionId: String(session._id) } },
    );
  }

  private async refreshList(
    session: StoredSession,
    cycle: Stored<Cycle>,
    settings: Settings,
  ): Promise<number> {
    const sessionId = String(session._id);
    const [members, known] = await Promise.all([
      this.members(session),
      this.discussions.find(session.organizationId, { sessionId }),
    ]);
    for (const item of members.filter(
      (member) => member.status === 'calibration',
    )) {
      const reasons = discussReasons(
        item,
        cycle.bands,
        settings.calibration.discuss,
      );
      const existing = known.find(
        (other) => other.appraisalId === String(item._id),
      );
      if (existing) {
        const next = [
          ...reasons,
          ...(existing.raised ? (['raised'] as const) : []),
        ];
        await this.discussions.update(
          session.organizationId,
          { _id: existing._id },
          { reasons: next, ...(next.length ? {} : { status: 'discussed' }) },
        );
      } else if (reasons.length) {
        try {
          await this.discussions.create(session.organizationId, {
            sessionId,
            appraisalId: String(item._id),
            person: item.person,
            reasons,
          });
        } catch (error) {
          if (!isDuplicateKey(error)) throw error;
        }
      }
    }
    return this.discussions.count(session.organizationId, {
      sessionId,
      status: { $ne: 'discussed' },
    });
  }

  private async changeDiscussion(
    session: StoredSession,
    appraisalId: string,
    change: Record<string, unknown>,
  ) {
    const saved = await this.discussions.update(
      session.organizationId,
      { sessionId: String(session._id), appraisalId },
      change,
    );
    return saved ?? notFound('Raise this person for discussion first');
  }

  private async markDiscussion(
    session: StoredSession,
    appraisal: StoredAppraisal,
    change: Partial<Discussion>,
  ) {
    const saved = await this.discussions.update(
      session.organizationId,
      { sessionId: String(session._id), appraisalId: String(appraisal._id) },
      change,
    );
    return { matched: Boolean(saved) };
  }

  private async openMove(session: StoredSession, moveId: string) {
    const move = await this.moves.findOne(session.organizationId, {
      _id: moveId,
      sessionId: String(session._id),
    });
    if (!move) return notFound('Move not found');
    if (move.status !== 'proposed')
      return conflict(`This move was already ${move.status}`);
    return { move, appraisal: await this.member(session, move.appraisalId) };
  }

  private async decide(
    actor: Actor,
    move: StoredMove,
    status: 'confirmed' | 'declined' | 'withdrawn',
    reason: string | null = null,
  ) {
    const saved = await this.moves.update(
      actor.organizationId,
      { _id: move._id, status: 'proposed' },
      {
        status,
        decidedById: actor.id,
        decidedByName: actor.name,
        decidedAt: new Date(),
        declineReason: reason,
      },
    );
    return saved ?? conflict('Someone has just decided this move');
  }

  private async save(
    session: StoredSession,
    from: StoredSession['status'][],
    change: Record<string, unknown>,
  ): Promise<StoredSession> {
    const saved = await this.sessions.update(
      session.organizationId,
      { _id: session._id, status: { $in: from } },
      change,
    );
    return (
      saved ?? conflict(`This session is ${session.status.replace(/_/g, ' ')}`)
    );
  }

  private backToCalibration(session: StoredSession): Promise<number> {
    return this.appraisals.updateMany(
      session.organizationId,
      {
        sessionId: String(session._id),
        status: { $in: ['calibration', 'final_sign_off', 'signed_off'] },
      },
      { $set: { status: 'calibration', finalBand: null, finalReason: null } },
    );
  }

  private panelEmail(
    session: StoredSession,
    people: number | null,
  ): Message['design'] {
    return (options) =>
      buildEmail(
        'AP-09',
        {
          session: session.name,
          session_date: session.scheduledFor,
          session_time: null,
          people,
          facilitator: session.panel.find((member) => member.chair)?.name,
        },
        options,
      );
  }

  private invite(actor: Actor, session: StoredSession, directory: Directory) {
    return this.notify.send(
      actor,
      session.panel.map((member) => directory.get(member.id)),
      {
        title: `You are on the panel for ${session.name}`,
        message: `The panel meets on ${session.scheduledFor.toDateString()}.`,
        entityId: session._id,
        design: this.panelEmail(session, null),
      },
    );
  }

  private affected(appraisal: StoredAppraisal) {
    return {
      affectedId: appraisal.person.id,
      affectedName: appraisal.person.name,
    };
  }

  private log(
    actor: Actor,
    session: StoredSession,
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.CALIBRATION,
      entityId: session._id,
      cycleId: session.cycleId,
      ...entry,
    });
  }

  private logMove(
    actor: Actor,
    session: StoredSession,
    move: StoredMove,
    event: string,
    title: string,
    why: string | null = null,
  ) {
    return this.log(actor, session, {
      event,
      title,
      detail: [`${move.from} to ${move.to}`, why].filter(Boolean).join('. '),
      affectedId: move.person.id,
      affectedName: move.person.name,
      restricted: true,
    });
  }
}
