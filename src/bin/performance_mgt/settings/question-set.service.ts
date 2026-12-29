import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import type { Actor } from '../shared/access/actor';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
import { OnceRepository } from '../shared/jobs/jobs.service';
import { isDuplicateKey, Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, notFound } from '../shared/util/fail';
import { escapeRegex, meta } from '../shared/util/format';
import type { Paging } from '../shared/util/validation';
import {
  CompetencyRepository,
  QuestionSetRepository,
} from './settings.repository';
import type {
  Question,
  QuestionSet,
  QuestionSetStatus,
} from './settings.schema';

const STARTER: [competency: string, question: string][] = [
  ['Setting direction', 'Makes clear what matters most and why'],
  ['Decision making', 'Makes sound decisions in good time, and explains them'],
  ['Communication', 'Shares the information others need to do their work'],
  [
    'Listening',
    'Listens to other views and changes course when they are right',
  ],
  ['Developing others', 'Helps people grow through feedback and opportunity'],
  ['Accountability', 'Owns results, including the ones that go wrong'],
  ['Collaboration', 'Works well with other teams to get things done'],
  ['Integrity', 'Treats people fairly and does what they say they will'],
];

const newId = () => new Types.ObjectId().toString();

@Injectable()
export class QuestionSetService {
  constructor(
    private readonly sets: QuestionSetRepository,
    private readonly competencies: CompetencyRepository,
    private readonly once: OnceRepository,
    private readonly activity: ActivityService,
  ) {}

  async list(actor: Actor, query: Paging & { status?: QuestionSetStatus }) {
    await this.seed(actor.organizationId);
    const where: Record<string, any> = {};
    if (query.status) where.status = query.status;
    if (query.search) where.name = new RegExp(escapeRegex(query.search), 'i');
    const [items, total] = await Promise.all([
      this.sets.find(actor.organizationId, where, {
        sort: { updatedAt: -1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
      this.sets.count(actor.organizationId, where),
    ]);
    return {
      items: items.map(({ questions, ...set }) => ({
        ...set,
        questionCount: questions.length,
      })),
      meta: meta(total, query.page, query.limit),
    };
  }

  async require(
    organizationId: string,
    id: string,
  ): Promise<Stored<QuestionSet>> {
    return (
      (await this.sets.findById(organizationId, id)) ??
      notFound('Question set not found')
    );
  }

  async add(
    actor: Actor,
    body: {
      name: string;
      description: string | null;
      questions: Omit<Question, 'id'>[];
    },
  ) {
    await this.checkCompetencies(actor.organizationId, body.questions);
    const set = await this.sets.create(actor.organizationId, {
      name: body.name,
      description: body.description,
      questions: body.questions.map((question) => ({
        ...question,
        id: newId(),
      })),
      createdById: actor.id,
    });
    await this.log(actor, set, 'question_set_added', 'Question set created');
    return set;
  }

  async update(
    actor: Actor,
    id: string,
    body: { name?: string; description?: string | null },
  ) {
    const set = await this.sets.update(
      actor.organizationId,
      { _id: id, status: { $ne: 'archived' } },
      body,
    );
    return set ?? this.gone(actor, id);
  }

  async remove(actor: Actor, id: string) {
    const set = await this.require(actor.organizationId, id);
    if (set.status !== 'draft')
      return conflict(
        'Only a draft can be deleted. Archive this question set instead.',
      );
    await this.sets.remove(actor.organizationId, { _id: id, status: 'draft' });
    await this.log(actor, set, 'question_set_removed', 'Question set deleted');
    return { removed: true };
  }

  async duplicate(actor: Actor, id: string) {
    const set = await this.require(actor.organizationId, id);
    return this.add(actor, {
      name: `${set.name} (copy)`,
      description: set.description,
      questions: set.questions,
    });
  }

  async publish(actor: Actor, id: string) {
    const set = await this.require(actor.organizationId, id);
    if (!set.questions.some((question) => question.type === 'rating')) {
      return badRequest('Add at least one rated question before publishing');
    }
    return this.move(actor, set, ['draft', 'archived'], 'published');
  }

  async archive(actor: Actor, id: string) {
    return this.move(
      actor,
      await this.require(actor.organizationId, id),
      ['draft', 'published'],
      'archived',
    );
  }

  async addQuestion(actor: Actor, id: string, question: Omit<Question, 'id'>) {
    await this.checkCompetencies(actor.organizationId, [question]);
    const set = await this.sets.update(
      actor.organizationId,
      {
        _id: id,
        status: { $ne: 'archived' },
        'questions.49': { $exists: false },
      },
      { $push: { questions: { ...question, id: newId() } } },
    );
    return (
      set ?? this.gone(actor, id, 'A question set holds at most 50 questions')
    );
  }

  async updateQuestion(
    actor: Actor,
    id: string,
    questionId: string,
    { position, ...change }: Partial<Question> & { position?: number },
  ) {
    const set = await this.require(actor.organizationId, id);
    await this.checkCompetencies(actor.organizationId, [change]);
    const questions = [...set.questions];
    const from = questions.findIndex((question) => question.id === questionId);
    if (from < 0) return notFound('Question not found');
    const [question] = questions.splice(from, 1);
    questions.splice(position ?? from, 0, { ...question!, ...change });
    return this.saveQuestions(actor, set, questions);
  }

  async removeQuestion(actor: Actor, id: string, questionId: string) {
    const set = await this.require(actor.organizationId, id);
    const questions = set.questions.filter(
      (question) => question.id !== questionId,
    );
    if (questions.length === set.questions.length)
      return notFound('Question not found');
    if (
      set.status === 'published' &&
      !questions.some((question) => question.type === 'rating')
    ) {
      return badRequest(
        'A published question set needs at least one rated question',
      );
    }
    return this.saveQuestions(actor, set, questions);
  }

  async listCompetencies(actor: Actor) {
    await this.seed(actor.organizationId);
    return this.competencies.find(
      actor.organizationId,
      {},
      { sort: { name: 1 } },
    );
  }

  async addCompetency(
    actor: Actor,
    body: { name: string; description: string | null },
  ) {
    try {
      return await this.competencies.create(actor.organizationId, body);
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('There is already a competency with this name');
      throw error;
    }
  }

  private async saveQuestions(
    actor: Actor,
    set: Stored<QuestionSet>,
    questions: Question[],
  ) {
    const saved = await this.sets.update(
      actor.organizationId,
      { _id: set._id, updatedAt: set.updatedAt, status: { $ne: 'archived' } },
      { questions },
    );
    return saved ?? this.gone(actor, String(set._id));
  }

  private async move(
    actor: Actor,
    set: Stored<QuestionSet>,
    from: QuestionSetStatus[],
    to: QuestionSetStatus,
  ) {
    const saved = await this.sets.update(
      actor.organizationId,
      { _id: set._id, status: { $in: from } },
      { status: to },
    );
    if (!saved) return conflict(`This question set is already ${set.status}`);
    await this.log(actor, set, `question_set_${to}`, `Question set ${to}`);
    return saved;
  }

  private async gone(
    actor: Actor,
    id: string,
    reason = 'This question set is archived or has just been changed',
  ) {
    await this.require(actor.organizationId, id);
    return conflict(reason);
  }

  private async checkCompetencies(
    organizationId: string,
    questions: Partial<Question>[],
  ) {
    const ids = [
      ...new Set(
        questions.map((question) => question.competencyId).filter(Boolean),
      ),
    ];
    if (
      ids.length &&
      (await this.competencies.count(organizationId, { _id: { $in: ids } })) !==
        ids.length
    ) {
      badRequest('Choose a competency from the list');
    }
  }

  private log(
    actor: Actor,
    set: Stored<QuestionSet>,
    event: string,
    title: string,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.SETTINGS,
      entityId: set._id,
      event,
      title,
      detail: set.name,
    });
  }

  /** Gives a new organization the starter set the design shows. */
  private async seed(organizationId: string): Promise<void> {
    if (await this.sets.count(organizationId)) return;
    if (!(await this.once.claim(organizationId, 'seed:question-sets', 60_000)))
      return;
    const existing = await this.competencies.find(organizationId);
    const missing = STARTER.filter(
      ([name]) => !existing.some((item) => item.name === name),
    );
    const all = [
      ...existing,
      ...(await this.competencies.createMany(
        organizationId,
        missing.map(([name]) => ({ name })),
      )),
    ];
    await this.sets.create(organizationId, {
      name: 'Leadership behaviours',
      status: 'published',
      questions: [
        ...STARTER.map(([name, text]) => ({
          id: newId(),
          text,
          type: 'rating' as const,
          competencyId: String(all.find((item) => item.name === name)!._id),
          required: true,
        })),
        ...[
          'What should this person keep doing?',
          'What one change would help them most?',
        ].map((text) => ({
          id: newId(),
          text,
          type: 'written' as const,
          competencyId: null,
          required: false,
        })),
      ],
    });
  }
}
