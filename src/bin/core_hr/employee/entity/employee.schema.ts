import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  ContactType,
  ContractDuration,
  ContractInvoicing,
  ContractOption,
  ContractType,
  Department,
  EducationLevel,
  EmployeeStatus,
  EmployeeType,
  JobType,
  MaritalStatus,
  OnboardingStep,
  Religion,
  Sex,
  VoluntaryContribution,
  WorkMode,
} from '../enum/employee.enum';
import {
  RefreshTokenEntry,
  TwoFactorSettings,
} from '../../../generic/auth/interface/auth.interface';
import { DueDate } from '../../../generic/setting/employee-profiles/enum/employee-profile.enum';

export type EmployeeDocument = Employee & Document;

@Schema({ _id: false })
export class PersonalDetails {
  @Prop({ type: String, trim: true, default: null })
  phone: string | null;

  @Prop({ type: Date, default: null })
  dateOfBirth: Date | null;

  @Prop({ type: String, enum: Object.values(Sex), default: null })
  sex: Sex | null;

  @Prop({ type: String, trim: true, default: null })
  nationality: string | null;

  @Prop({ type: String, trim: true, default: null })
  stateOfOrigin: string | null;

  @Prop({ type: String, trim: true, default: null })
  lga: string | null;

  @Prop({ type: String, enum: Object.values(MaritalStatus), default: null })
  maritalStatus: MaritalStatus | null;

  @Prop({ type: String, enum: Object.values(Religion), default: null })
  religion: Religion | null;
}

export const PersonalDetailsSchema =
  SchemaFactory.createForClass(PersonalDetails);

@Schema({ _id: false })
export class HomeAddress {
  @Prop({ type: String, trim: true, default: null })
  address: string | null;

  @Prop({ type: String, trim: true, default: null })
  country: string | null;

  @Prop({ type: String, trim: true, default: null })
  state: string | null;
}

export const HomeAddressSchema = SchemaFactory.createForClass(HomeAddress);

@Schema({ _id: false })
export class AcademicInfo {
  @Prop({ type: String, enum: Object.values(EducationLevel), default: null })
  educationLevel: EducationLevel | null;

  @Prop({ type: String, trim: true, default: null })
  institution: string | null;

  @Prop({ type: String, trim: true, default: null })
  qualification: string | null;
}

export const AcademicInfoSchema = SchemaFactory.createForClass(AcademicInfo);

@Schema({ _id: false })
export class EmployeeContact {
  @Prop({
    type: String,
    enum: Object.values(ContactType),
    required: true,
  })
  type: ContactType;

  @Prop({ type: String, trim: true, default: null })
  fullName: string | null;

  @Prop({ type: String, trim: true, default: null })
  relationship: string | null;

  @Prop({ type: String, trim: true, default: null })
  phone: string | null;

  @Prop({ type: String, trim: true, default: null })
  email: string | null;

  @Prop({ type: String, trim: true, default: null })
  address: string | null;

  @Prop({ type: String, trim: true, default: null })
  dateOfBirth: string | null;
}

export const EmployeeContactSchema =
  SchemaFactory.createForClass(EmployeeContact);

@Schema({ _id: false })
export class BankDetails {
  @Prop({ type: String, trim: true, default: null })
  bank: string | null;

  @Prop({ type: String, trim: true, default: null })
  accountHolderName: string | null;

  @Prop({ type: String, trim: true, default: null })
  accountNumber: string | null;

  @Prop({ type: String, trim: true, default: null })
  bvn: string | null;

  @Prop({ type: String, trim: true, default: null })
  swiftCode: string | null;
}

export const BankDetailsSchema = SchemaFactory.createForClass(BankDetails);

@Schema({ _id: false })
export class PensionDetails {
  @Prop({ type: String, trim: true, default: null })
  pensionProvider: string | null;

  @Prop({ type: String, trim: true, default: null })
  rsa: string | null;

  @Prop({
    type: String,
    enum: Object.values(VoluntaryContribution),
    default: null,
  })
  voluntaryContribution: VoluntaryContribution | null;

  @Prop({ type: Number, default: null })
  voluntaryContributionAmount: number | null;
}

export const PensionDetailsSchema =
  SchemaFactory.createForClass(PensionDetails);

@Schema({ _id: false })
export class TaxDetails {
  @Prop({ type: String, trim: true, default: null })
  tin: string | null;

  @Prop({ type: String, trim: true, default: null })
  taxJurisdiction: string | null;

  @Prop({ type: String, trim: true, default: null })
  stateOfResidence: string | null;
}

export const TaxDetailsSchema = SchemaFactory.createForClass(TaxDetails);

@Schema({ _id: false })
export class FinanceInformation {
  @Prop({ type: BankDetailsSchema, default: null })
  bankDetails: BankDetails | null;

  @Prop({ type: PensionDetailsSchema, default: null })
  pensionDetails: PensionDetails | null;

  @Prop({ type: TaxDetailsSchema, default: null })
  taxDetails: TaxDetails | null;
}

export const FinanceInformationSchema =
  SchemaFactory.createForClass(FinanceInformation);

@Schema({ _id: false })
export class OnboardingProgress {
  @Prop({ type: Date, default: null })
  startedAt: Date | null;

  @Prop({
    type: [String],
    enum: Object.values(OnboardingStep),
    default: [],
  })
  completedSteps: OnboardingStep[];

  @Prop({ type: Date, default: null })
  completedAt: Date | null;
}

export const OnboardingProgressSchema =
  SchemaFactory.createForClass(OnboardingProgress);

@Schema({ _id: false })
export class EmployeeOnboardingStep {
  @Prop({ type: String, trim: true, required: true })
  stepId: string;

  @Prop({ type: String, trim: true, required: true })
  stepName: string;

  @Prop({ type: String, trim: true, default: null })
  responsibleParty: string | null;

  @Prop({ type: String, trim: true, default: null })
  taskType: string | null;

  @Prop({ type: String, enum: Object.values(DueDate), default: null })
  dueDate: DueDate | null;

  @Prop({ type: String, trim: true, default: null })
  instructions: string | null;

  @Prop({ type: [String], default: [] })
  attachmentUrls: string[];

  @Prop({ type: Boolean, default: false })
  isSystem: boolean;

  @Prop({ type: Boolean, default: false })
  isCompleted: boolean;

  @Prop({ type: Date, default: null })
  startedAt: Date | null;

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  @Prop({
    type: [{ step: String, isCompleted: Boolean, completedAt: Date }],
    default: [],
  })
  completionRequirements: {
    step: string;
    isCompleted: boolean;
    completedAt: Date | null;
  }[];
}

export const EmployeeOnboardingStepSchema = SchemaFactory.createForClass(
  EmployeeOnboardingStep,
);

@Schema({ _id: false })
export class EmployeeUploadedDocument {
  @Prop({ type: String, trim: true, required: true })
  name: string;

  @Prop({ type: String, trim: true, required: true })
  uploadedBy: string;

  @Prop({ type: String, trim: true, required: true })
  type: string;

  @Prop({ type: Date, required: true })
  uploadDate: Date;

  @Prop({ type: String, trim: true, required: true })
  url: string;
}

export const EmployeeUploadedDocumentSchema = SchemaFactory.createForClass(
  EmployeeUploadedDocument,
);

@Schema({ _id: false })
export class ContractFile {
  @Prop({ type: String, trim: true, required: true })
  url: string;

  @Prop({ type: String, trim: true, required: true })
  publicId: string;

  @Prop({ type: String, trim: true, required: true })
  fileName: string;

  @Prop({ type: String, trim: true, default: null })
  format: string | null;

  @Prop({ type: Number, default: null })
  size: number | null;
}

export const ContractFileSchema = SchemaFactory.createForClass(ContractFile);

@Schema({ _id: false })
export class ContractDetails {
  @Prop({ type: String, enum: Object.values(ContractType), required: true })
  contractType: ContractType;

  @Prop({ type: String, trim: true, required: true })
  contractId: string;

  @Prop({ type: Date, required: true })
  contractDate: Date;

  @Prop({
    type: String,
    enum: Object.values(ContractInvoicing),
    required: true,
  })
  invoicing: ContractInvoicing;

  @Prop({ type: String, enum: Object.values(ContractOption), required: true })
  contractOption: ContractOption;

  /** The contract text with {{tokens}} left in, saved as sent. */
  @Prop({ type: String, default: null })
  contractBody: string | null;

  /** The contract of record: uploaded (own) or set when the contractor signs. */
  @Prop({ type: ContractFileSchema, default: null })
  finalContract: ContractFile | null;

  @Prop({ type: String, trim: true, required: true })
  scopeOfWork: string;

  /** Monthly. */
  @Prop({ type: Number, required: true })
  contractFee: number;

  @Prop({ type: String, trim: true, required: true })
  contractFeeCurrency: string;
}

export const ContractDetailsSchema =
  SchemaFactory.createForClass(ContractDetails);

export type ContractDetailsInput = Partial<
  Omit<ContractDetails, 'contractDate' | 'finalContract'>
> & {
  contractDate?: string | Date;
  finalContract?: Partial<ContractFile> | null;
};

@Schema({ timestamps: true })
export class Employee {
  @Prop({
    type: String,
    enum: Object.values(EmployeeType),
    default: null,
  })
  employeeType: EmployeeType | null;

  /** Only set for contractors. */
  @Prop({ type: ContractDetailsSchema, default: null })
  contractDetails: ContractDetails | null;

  @Prop({ type: String, trim: true, default: null })
  firstName: string | null;

  @Prop({ type: String, trim: true, default: null })
  lastName: string | null;

  @Prop({ type: String, trim: true, default: null })
  middleName: string | null;

  @Prop({ type: String, trim: true, default: null })
  employeeId: string | null;

  @Prop({ type: String, trim: true, default: null })
  employeeUniqueId: string | null;

  @Prop({ type: String, required: true, trim: true, lowercase: true })
  email: string;

  @Prop({ type: Date, default: null })
  employmentDate: Date | null;

  @Prop({
    type: String,
    enum: Object.values(ContractDuration),
    default: null,
  })
  contractDuration: ContractDuration | null;

  @Prop({ type: String, enum: Object.values(JobType), default: null })
  jobType: JobType | null;

  @Prop({ type: String, enum: Object.values(WorkMode), default: null })
  workMode: WorkMode | null;

  @Prop({ type: String, default: null })
  probationPeriod: string | null;

  @Prop({ type: String, default: null })
  departmentCode: string | null;

  @Prop({ type: String, default: null })
  jobTitleCode: string | null;

  /** A company admin: the _id of a User. */
  @Prop({ type: String, ref: 'User', default: null })
  supervisorId: string | null;

  /** The _id of another Employee. */
  @Prop({ type: String, ref: 'Employee', default: null })
  lineManagerId: string | null;

  @Prop({ type: String, default: null })
  location: string | null;

  @Prop({ type: Number, default: null })
  salary: number | null;

  @Prop({ type: String, trim: true, default: 'NGN' })
  salaryCurrency: string;

  @Prop({
    type: String,
    enum: Object.values(EmployeeStatus),
    default: EmployeeStatus.DRAFT,
  })
  status: EmployeeStatus;

  @Prop({ type: String, default: null })
  avatarUrl: string | null;

  @Prop({ type: String, default: null })
  organizationId: string | null;

  @Prop({ type: Date, default: null })
  inviteExpiresAt: Date | null;

  @Prop({ type: Boolean, default: false })
  hasJoinedOrg: boolean;

  /** Set when the organization's welcome message went out, so it goes once. */
  @Prop({ type: Date, default: null })
  welcomeMessageSentAt?: Date | null;

  @Prop({ type: String, default: null, select: false })
  password: string | null;

  @Prop({
    type: {
      tokenHash: { type: String },
      expiresAt: { type: Date },
    },
    default: null,
  })
  resetToken?: { tokenHash: string; expiresAt: Date } | null;

  @Prop({
    type: [
      {
        tokenHash: { type: String },
        expiresAt: { type: Date },
        createdAt: { type: Date },
        sessionId: { type: String },
        deviceName: { type: String, default: null },
        location: { type: String, default: null },
        lastActiveAt: { type: Date },
      },
    ],
    default: [],
  })
  refreshTokens: RefreshTokenEntry[];

  /** Shared login: written to the admin and the employee record together. */
  @Prop({ type: Date, default: null })
  passwordChangedAt?: Date | null;

  /** A display setting only; it changes nothing about how sign-in works. */
  @Prop({
    type: {
      enabled: { type: Boolean, default: false },
      enabledAt: { type: Date, default: null },
      phone: { type: String, default: null },
    },
    default: null,
    _id: false,
  })
  twoFactor?: TwoFactorSettings | null;

  /** Per account type; read through NotificationPreferenceService. */
  @Prop({ type: Object, default: undefined })
  notificationPreferences?: Record<string, any>;

  @Prop({ type: PersonalDetailsSchema, default: null })
  personalDetails: PersonalDetails | null;

  /** For records only; everything the app sends goes to `email`. */
  @Prop({ type: String, trim: true, default: null })
  personalEmail: string | null;

  @Prop({ type: HomeAddressSchema, default: null })
  homeAddress: HomeAddress | null;

  @Prop({ type: AcademicInfoSchema, default: null })
  academicInfo: AcademicInfo | null;

  @Prop({ type: [EmployeeContactSchema], default: [] })
  contacts: EmployeeContact[];

  @Prop({ type: [EmployeeUploadedDocumentSchema], default: [] })
  documents: EmployeeUploadedDocument[];

  @Prop({ type: FinanceInformationSchema, default: null })
  financeInformation: FinanceInformation | null;

  @Prop({ type: OnboardingProgressSchema, default: null })
  onboarding: OnboardingProgress | null;

  @Prop({
    type: () => [EmployeeOnboardingStepSchema],
    default: [],
  })
  employeeOnboardingSteps: EmployeeOnboardingStep[];
}

export const EmployeeSchema = SchemaFactory.createForClass(Employee);
EmployeeSchema.index(
  { email: 1 },
  { name: 'employee_email_idx', unique: true },
);
EmployeeSchema.index(
  { employeeId: 1 },
  {
    name: 'employee_employee_id_idx',
    unique: true,
    partialFilterExpression: { employeeId: { $type: 'string' } },
  },
);
EmployeeSchema.index(
  { organizationId: 1 },
  { name: 'employee_organization_idx' },
);
