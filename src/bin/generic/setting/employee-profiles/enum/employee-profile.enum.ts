export enum DocumentFormat {
  PDF = 'pdf',
  DOCX = 'docx',
  DOC = 'doc',
  TXT = 'txt',
  XLSX = 'xlsx',
  XLS = 'xls',
  CSV = 'csv',
  ODS = 'ods',
  PPTX = 'pptx',
  PPT = 'ppt',
  ODP = 'odp',
  JPG = 'jpg',
  JPEG = 'jpeg',
  PNG = 'png',
  TIFF = 'tiff',
  TIF = 'tif',
  GIF = 'gif',
  MP3 = 'mp3',
  WAV = 'wav',
  MOV = 'mov',
  MP4 = 'mp4',
  AVI = 'avi',
}

export enum EmploymentType {
  FULL_TIME = 'full_time',
  PART_TIME = 'part_time',
  INTERN = 'intern',
  CONTRACT = 'contract',
}

export enum WorkflowType {
  ONBOARDING = 'onboarding',
  LEAVE = 'leave',
  OFFBOARDING = 'offboarding',
}

export enum CompletionRequirement {
  MARKED_AS_COMPLETE = 'marked_as_complete',
  APPROVED_BY_MANAGER = 'approved_by_manager',
  AUTOMATIC_COMPLETION = 'automatic_completion',
}

export interface CompletionRequirementTask {
  step: string;
  isCompleted: boolean;
}

// export enum ResponsibleParty {
//   ADMIN = 'admin',
//   ONBOARDING_MANAGER = 'onboarding_manager',
//   HEAD_OF_DEPARTMENT = 'head_of_department',
//   LINE_MANAGER = 'line_manager',
//   NEW_HIRE = 'new_hire',
//   EMPLOYEE = 'employee',
// }

export enum TaskType {
  UPLOAD_DOCUMENTS = 'upload_documents',
  COMPLETE_FORM = 'complete_form',
  ATTEND_ORIENTATION = 'attend_orientation',
  OTHER = 'other',
}

export enum DueDate {
  ONE_DAY_AFTER_JOINING = '1_day_after_joining',
  TWO_DAYS_AFTER_JOINING = '2_days_after_joining',
  THREE_DAYS_AFTER_JOINING = '3_days_after_joining',
  FOUR_DAYS_AFTER_JOINING = '4_days_after_joining',
  ON_EXIT_INITIATION = 'on_exit_initiation',
  SEVEN_DAYS_BEFORE_LAST_DAY = '7_days_before_last_day',
  THREE_DAYS_BEFORE_LAST_DAY = '3_days_before_last_day',
  ONE_DAY_BEFORE_LAST_DAY = '1_day_before_last_day',
  ON_LAST_DAY = 'on_last_day',
  ONE_DAY_AFTER_LAST_DAY = '1_day_after_last_day',
}

/** Due dates relative to the new hire's joining date. */
export const ONBOARDING_DUE_DATES: DueDate[] = [
  DueDate.ONE_DAY_AFTER_JOINING,
  DueDate.TWO_DAYS_AFTER_JOINING,
  DueDate.THREE_DAYS_AFTER_JOINING,
  DueDate.FOUR_DAYS_AFTER_JOINING,
];

/**
 * Due dates for off-boarding steps. `on_exit_initiation` is relative to the
 * date the exit was started; the rest are relative to the last working day.
 */
export const OFFBOARDING_DUE_DATES: DueDate[] = [
  DueDate.ON_EXIT_INITIATION,
  DueDate.SEVEN_DAYS_BEFORE_LAST_DAY,
  DueDate.THREE_DAYS_BEFORE_LAST_DAY,
  DueDate.ONE_DAY_BEFORE_LAST_DAY,
  DueDate.ON_LAST_DAY,
  DueDate.ONE_DAY_AFTER_LAST_DAY,
];

/** Day offset from the last working day for each last-day-relative due date. */
export const OFFBOARDING_DUE_DATE_OFFSETS: Partial<Record<DueDate, number>> = {
  [DueDate.SEVEN_DAYS_BEFORE_LAST_DAY]: -7,
  [DueDate.THREE_DAYS_BEFORE_LAST_DAY]: -3,
  [DueDate.ONE_DAY_BEFORE_LAST_DAY]: -1,
  [DueDate.ON_LAST_DAY]: 0,
  [DueDate.ONE_DAY_AFTER_LAST_DAY]: 1,
};

/** Who started an exit. */
export enum ExitInitiatedBy {
  ADMIN = 'admin',
  EMPLOYEE = 'employee',
}
