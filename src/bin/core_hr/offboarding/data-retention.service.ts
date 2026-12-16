import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { FileUploadService } from '../../../file-upload/file-upload.service';
import { FileExtensionType } from '../../../file-upload/enum/file-upload.enum';
import {
  User,
  UserDocument,
} from '../../generic/auth/entity/user.schema';
import { DataRetentionPeriod } from '../../generic/setting/offboarding/enum/offboarding.enum';
import {
  Employee,
  EmployeeDocument,
} from '../employee/entity/employee.schema';
import { EmployeeStatus } from '../employee/enum/employee.enum';
import {
  Organization,
  OrganizationDocument,
} from '../organization/entity/organization.schema';
import {
  EmployeeRequest,
  EmployeeRequestDocument,
} from '../request/entity/request.schema';
import { EmployeeRequestStatus } from '../request/enum/request.enum';
import {
  ExitTracking,
  ExitTrackingDocument,
} from './entity/exit-tracking.schema';

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const RETENTION_MONTHS: Record<DataRetentionPeriod, number> = {
  [DataRetentionPeriod.SIX_MONTHS]: 6,
  [DataRetentionPeriod.ONE_YEAR]: 12,
  [DataRetentionPeriod.TWO_YEARS]: 24,
  [DataRetentionPeriod.THREE_YEARS]: 36,
};

/** An exit completed at or before this moment is past its retention period. */
export function retentionCutoff(period: DataRetentionPeriod, now: Date): Date {
  const cutoff = new Date(now);
  const day = cutoff.getDate();
  cutoff.setDate(1);
  cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS[period]);
  // 31 August minus 6 months is the last day of February, not early March.
  const lastDay = new Date(
    cutoff.getFullYear(),
    cutoff.getMonth() + 1,
    0,
  ).getDate();
  cutoff.setDate(Math.min(day, lastDay));
  return cutoff;
}

const anonymisedEmail = (id: string) => `anonymised-${id}@removed.invalid`;
const ANONYMISED_NAME = 'Former employee';

/**
 * Anonymises the records of employees whose off-boarding was completed longer
 * ago than their organization's data retention period, and deletes their
 * files. Touches only the off-boarding request, its exit tracking and the
 * employee's profile and documents.
 *
 * Irreversible, so it only runs when DATA_RETENTION_JOB_ENABLED is "true".
 */
@Injectable()
export class DataRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DataRetentionService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectModel(Organization.name)
    private readonly organizationModel: Model<OrganizationDocument>,
    @InjectModel(Employee.name)
    private readonly employeeModel: Model<EmployeeDocument>,
    @InjectModel(ExitTracking.name)
    private readonly exitModel: Model<ExitTrackingDocument>,
    @InjectModel(EmployeeRequest.name)
    private readonly requestModel: Model<EmployeeRequestDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @Inject(FileUploadService)
    private readonly fileUploadService: FileUploadService,
    @Inject(ConfigService)
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.configService.get<string>('DATA_RETENTION_JOB_ENABLED') !== 'true') {
      this.logger.log('Data retention job is off (DATA_RETENTION_JOB_ENABLED)');
      return;
    }
    this.timer = setInterval(() => void this.run(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** @returns the number of completed exits that were anonymised */
  async run(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let count = 0;

    try {
      // Read on every run, so a changed period applies to what is already stored.
      const organizations = await this.organizationModel
        .find({
          'offboardingDocuments.dataRetentionPeriod': {
            $in: Object.values(DataRetentionPeriod),
          },
        })
        .select('offboardingDocuments.dataRetentionPeriod')
        .lean();

      for (const organization of organizations) {
        const organizationId = String(organization._id);
        const cutoff = retentionCutoff(
          organization.offboardingDocuments!.dataRetentionPeriod!,
          now,
        );
        const due = await this.exitModel
          .find({
            organizationId,
            completedAt: { $ne: null, $lte: cutoff },
            anonymisedAt: null,
          })
          .lean();

        for (const exit of due) {
          try {
            if (await this.anonymise(exit, cutoff, now)) count += 1;
          } catch (error: unknown) {
            this.logger.error(
              `Failed to anonymise exit ${String(exit._id)} in org ${organizationId}`,
              error as Error,
            );
          }
        }
      }

      if (count > 0) this.logger.log(`Anonymised ${count} completed exit(s)`);
    } catch (error: unknown) {
      this.logger.error('Data retention run failed', error as Error);
    } finally {
      this.running = false;
    }

    return count;
  }

  private async anonymise(
    exit: ExitTracking & { _id: Types.ObjectId },
    cutoff: Date,
    now: Date,
  ): Promise<boolean> {
    const { organizationId, employeeId } = exit;
    if (!isValidObjectId(employeeId) || !isValidObjectId(exit.requestId)) {
      return false;
    }

    const [employee, request] = await Promise.all([
      this.employeeModel.findOne({ _id: employeeId, organizationId }).lean(),
      this.requestModel
        .findOne({ _id: exit.requestId, organizationId })
        .lean(),
    ]);

    // Reactivated or rehired people are active employees again.
    if (employee && employee.status !== EmployeeStatus.TERMINATED) return false;
    if (request?.status === EmployeeRequestStatus.CANCELLED) return false;

    // A later exit that is still open, or not yet past the period, keeps the profile.
    const otherExits = await this.exitModel
      .find({
        organizationId,
        employeeId,
        _id: { $ne: exit._id },
        anonymisedAt: null,
        $or: [{ completedAt: null }, { completedAt: { $gt: cutoff } }],
      })
      .select('requestId completedAt')
      .lean();
    for (const other of otherExits) {
      if (other.completedAt) return false;
      const open = await this.requestModel.exists({
        _id: other.requestId,
        organizationId,
        status: {
          $nin: [EmployeeRequestStatus.CANCELLED, EmployeeRequestStatus.REJECTED],
        },
      });
      if (open) return false;
    }

    // employerDocuments[].url is the organization's own template: not theirs to lose.
    const urls = [
      ...(employee?.documents ?? []).map((document) => document.url),
      employee?.avatarUrl,
      employee?.contractDetails?.finalContract?.url,
      ...(exit.employerDocuments ?? []).map(
        (document) => document.attachmentUrl,
      ),
      ...(request?.attachmentUrls ?? []),
      ...(request?.attachments ?? []).map((attachment) => attachment.url),
    ];
    for (const url of new Set(urls)) {
      if (url) await this.deleteFile(url, employeeId);
    }

    const email = anonymisedEmail(employeeId);

    if (employee) {
      await this.employeeModel.updateOne(
        { _id: employeeId, organizationId, status: EmployeeStatus.TERMINATED },
        {
          $set: {
            firstName: 'Former',
            middleName: null,
            lastName: 'employee',
            email,
            personalEmail: null,
            avatarUrl: null,
            personalDetails: null,
            homeAddress: null,
            academicInfo: null,
            contacts: [],
            documents: [],
            financeInformation: null,
            contractDetails: null,
            salary: null,
            password: null,
            resetToken: null,
            refreshTokens: [],
            twoFactor: null,
          },
        },
      );
    }

    if (request) {
      const set: Record<string, unknown> = {
        reason: null,
        details: {},
        attachmentUrls: [],
        attachments: [],
        tokens: null,
        issuedLetter: null,
      };
      if (request.employee) {
        set['employee.employeeName'] = ANONYMISED_NAME;
        set['employee.email'] = email;
        set['employee.avatarUrl'] = null;
      }
      const isTheirs = (address?: string | null) =>
        !!address && address.toLowerCase() === employee?.email;
      for (const key of ['createdBy', 'raisedBy', 'sentTo'] as const) {
        if (isTheirs(request[key]?.email)) {
          set[`${key}.name`] = ANONYMISED_NAME;
          set[`${key}.email`] = email;
        }
      }
      if (request.steps?.length) {
        set['steps.$[].comment'] = null;
        set['steps.$[].decisionMessage'] = null;
      }
      await this.requestModel.updateOne(
        { _id: exit.requestId, organizationId },
        { $set: set },
      );
    }

    const exitSet: Record<string, unknown> = { anonymisedAt: now };
    if (exit.employerDocuments?.length) {
      exitSet['employerDocuments.$[].attachmentUrl'] = null;
    }
    if (exit.complianceChecklist?.length) {
      exitSet['complianceChecklist.$[].completedByName'] = null;
    }
    if (exit.initiator && exit.initiator.id === employeeId) {
      exitSet['initiator.name'] = ANONYMISED_NAME;
    }
    // Last, so a run that fails part way is picked up again.
    await this.exitModel.updateOne(
      { _id: exit._id, organizationId },
      { $set: exitSet },
    );

    return true;
  }

  /**
   * Deletes an uploaded file, unless someone else still points at it: file
   * urls come from the client, so one is not proof that the file is theirs.
   */
  private async deleteFile(url: string, employeeId: string): Promise<void> {
    const folder = this.configService.get<string>('CLOUDINARY_FOLDER');
    if (!folder || !url.includes(`/${folder}/`)) return;

    const [otherEmployee, user] = await Promise.all([
      this.employeeModel.exists({
        _id: { $ne: employeeId },
        $or: [
          { 'documents.url': url },
          { avatarUrl: url },
          { 'contractDetails.finalContract.url': url },
        ],
      }),
      this.userModel.exists({ avatarUrl: url }),
    ]);
    if (otherEmployee || user) return;

    await this.fileUploadService.deleteAsset(
      this.fileUploadService.derivePublicId(url),
      url.includes('/image/upload/')
        ? FileExtensionType.IMAGES
        : FileExtensionType.DOCUMENTS,
    );
  }
}
