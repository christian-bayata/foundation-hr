import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { isDuplicateKey, OrgRepository } from '../repository/org.repository';
import { PerformanceOnce } from './once.schema';

@Injectable()
export class OnceRepository extends OrgRepository<PerformanceOnce> {
  constructor(@InjectModel(PerformanceOnce.name) model: any) {
    super(model);
  }

  /**
   * Claims a key unless it was claimed within `withinMs`. Two servers racing
   * for it cannot both win: the loser's upsert hits the unique index.
   */
  async claim(
    organizationId: string,
    key: string,
    withinMs: number,
    now = new Date(),
  ): Promise<boolean> {
    try {
      const result = await this.model
        .updateOne(
          {
            organizationId,
            key,
            at: { $lte: new Date(now.getTime() - withinMs) },
          },
          { $set: { at: now } },
          { upsert: true },
        )
        .exec();
      return result.modifiedCount > 0 || result.upsertedCount > 0;
    } catch (error) {
      if (isDuplicateKey(error)) return false;
      throw error;
    }
  }
}

const CHECK_INTERVAL_MS = 5 * 60_000;
type Job = (now: Date) => Promise<void>;

/**
 * Runs the performance jobs every five minutes on one server at a time. Turn
 * it off with PERFORMANCE_JOBS_ENABLED=false. Nothing depends on a job running
 * exactly on time: who can see what is worked out from dates on every read.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private readonly jobs = new Map<string, Job>();
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly once: OnceRepository,
    private readonly config: ConfigService,
  ) {}

  register(name: string, job: Job): void {
    this.jobs.set(name, job);
  }

  onModuleInit(): void {
    if (this.config.get<string>('PERFORMANCE_JOBS_ENABLED') === 'false') return;
    this.timer = setInterval(() => void this.run(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const [name, job] of this.jobs) {
        try {
          if (
            await this.once.claim(
              '*',
              `job:${name}`,
              CHECK_INTERVAL_MS - 30_000,
              now,
            )
          )
            await job(now);
        } catch (error) {
          this.logger.error(`Performance job ${name} failed`, error as Error);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
