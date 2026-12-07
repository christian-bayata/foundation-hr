import { JobType, Religion, Sex } from '../../employee/enum/employee.enum';

export enum AnalyticsSection {
  EMPLOYEE = 'employee',
  ONBOARDING = 'onboarding',
  LEAVE = 'leave',
  OFFBOARDING = 'offboarding',
}

export const ANALYTICS_SECTION_LABELS: Record<AnalyticsSection, string> = {
  [AnalyticsSection.EMPLOYEE]: 'Employee analysis',
  [AnalyticsSection.ONBOARDING]: 'Onboarding analysis',
  [AnalyticsSection.LEAVE]: 'Leave analysis',
  [AnalyticsSection.OFFBOARDING]: 'Offboarding analysis',
};

// Key order is the order the chart categories are returned in.
export const GENDER_LABELS: Record<Sex, string> = {
  [Sex.MALE]: 'Male',
  [Sex.FEMALE]: 'Female',
};

export const RELIGION_LABELS: Record<Religion, string> = {
  [Religion.CHRISTIANITY]: 'Christianity',
  [Religion.ISLAM]: 'Islam',
  [Religion.OTHERS]: 'Others',
};

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  [JobType.FULL_TIME]: 'Full-time',
  [JobType.PART_TIME]: 'Part-time',
  [JobType.INTERN]: 'Intern',
};

// Ages are completed years as of today; both bounds are inclusive.
export const AGE_GROUPS = [
  { ageGroup: '16-24', min: 16, max: 24 },
  { ageGroup: '25-34', min: 25, max: 34 },
  { ageGroup: '35-44', min: 35, max: 44 },
  { ageGroup: '45-54', min: 45, max: 54 },
  { ageGroup: '55-64', min: 55, max: 64 },
  { ageGroup: '65+', min: 65, max: Infinity },
];
