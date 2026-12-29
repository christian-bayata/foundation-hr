import type { EMAIL_GROUPS } from './email-catalogue';

export type EmailGroup = keyof typeof EMAIL_GROUPS;

/** A Date is written out as "4 January 2027". */
export type FieldValue = string | number | Date;

/** Short forms, e.g. due_date_short, follow from the full value when left out. */
export type Fields<
  Required extends string,
  Optional extends string,
  Variant extends string,
> = Record<Required, FieldValue> &
  Record<Optional, FieldValue | null | undefined> &
  Partial<Record<Variant, FieldValue | null>>;

export type EmailBlock =
  | string
  | { facts: (readonly [string, string])[] }
  | { steps: string[] }
  | { quote: string; by?: string }
  | { note: string }
  | { code: string };

export interface EmailTemplate {
  name: string;
  sentTo: string;
  sentWhen: string;
  group: EmailGroup;
  /** always: about someone's account or work. choice: can be turned off. */
  kind: 'always' | 'choice' | 'marketing';
  /** std, quiet for sensitive news, or the picture shown at the top. */
  look: EmailLook;
  subject: string;
  preview: string;
  heading: string;
  blocks: EmailBlock[];
  button?: string;
  link?: string;
}

export type EmailPicture =
  'hr-lead' | 'team-chat' | 'founders' | 'standup' | 'big-team';
export type EmailLook = 'std' | 'quiet' | EmailPicture;

/** Who an email goes to, and what is particular to this one. */
export interface EmailOptions {
  firstName?: string | null;
  company?: string | null;
  /** Where the button goes. Without it, the button opens Foundation HR. */
  buttonUrl?: string | null;
  /** The second link is left out when it has nowhere to go. */
  linkUrl?: string | null;
  /** The person can switch this email off, so the footer has to say so. */
  canTurnOff?: boolean;
  subject?: string;
  heading?: string;
  /** Replaces the example list of steps with the person's own. */
  steps?: string[];
  /** Added after the template's own text. */
  extra?: EmailBlock[];
}

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
  /** The sender name people see, e.g. "Acme via Foundation HR". */
  fromName: string;
}
