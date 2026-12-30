import { EMAIL_CATALOGUE, EMAIL_GROUPS } from './email-catalogue';
import type { EmailFields, EmailId } from './email-catalogue';
import { renderHtml, renderText } from './email-layout';
import type { EmailContent } from './email-layout';
import type {
  BuiltEmail,
  EmailBlock,
  EmailGroup,
  EmailOptions,
  FieldValue,
} from './email.types';

/** A field, with the counted word after it: "1 day left", not "1 days left". */
const FIELD =
  /\{([a-z0-9_]+)\|[^}]*\}(?:( (?:working |leave |open )?)(days|steps|reviews|lessons|goals|requests|items|rows|documents|things|years|answers|places|people)\b)?/g;
/** A space after a sentence, but not one inside a {field|Example.}. */
const SENTENCE = /(?<=[.!?]\}?)\s+(?![^{}]*\})/;
/** These are sent by Foundation HR itself, not on behalf of a company. */
const OWN_GROUPS: EmailGroup[] = ['AC', 'BL', 'MK'];

type Values = Record<string, FieldValue | null | undefined>;

/** "4 January 2027". Dates without a time are stored as midnight UTC. */
export const longDate = (value: Date): string => writeDate(value, true);

const writeDate = (value: Date, year: boolean): string =>
  value.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

/** "4 January 2027, 14:30 (Lagos)", in the company's own timezone. */
export function dateAndTime(value: Date, timeZone?: string | null): string {
  const format = (zone: string) =>
    value.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: zone,
    });
  const tidy = (text: string) => text.replace(' at ', ', ');
  try {
    if (timeZone) {
      const place = timeZone.split('/').pop()!.replace(/_/g, ' ');
      return `${tidy(format(timeZone))} (${place})`;
    }
  } catch {
    // Not a timezone this system knows, so UTC is used.
  }
  return `${tidy(format('UTC'))} (UTC)`;
}

/** "30 minutes", "1 hour" or "7 days". */
export function duration(minutes: number): string {
  const [count, unit] =
    minutes >= 2880 && minutes % 1440 === 0
      ? [minutes / 1440, 'day']
      : minutes >= 60 && minutes % 60 === 0
        ? [minutes / 60, 'hour']
        : [minutes, 'minute'];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

/** "Money back" to "money back", but "ID card" stays as it is. */
export const lowerFirst = (text: string): string =>
  /^.\p{Lu}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);

function valueOf(values: Values, name: string): string | null {
  const given = values[name];
  if (given instanceof Date) return writeDate(given, true);
  if (given !== undefined && given !== null && String(given).trim())
    return String(given).trim();

  const [, base, form] = name.match(/^(.+)_(short|brief|lower)$/) ?? [];
  if (!base) return null;
  const full = values[base];
  if (full instanceof Date) return writeDate(full, false);
  const text = valueOf(values, base);
  return text && form === 'lower' ? lowerFirst(text) : text;
}

/** Fills in the fields; null when one of them has no value. */
function fill(text: string, values: Values): string | null {
  let missing = false;
  const filled = text.replace(
    FIELD,
    (_match, name: string, gap: string = '', noun: string = '') => {
      const value = valueOf(values, name);
      if (value === null) missing = true;
      const one = noun === 'people' ? 'person' : noun.slice(0, -1);
      return `${value}${gap}${value === '1' ? one : noun}`;
    },
  );
  return missing ? null : filled;
}

/** Keeps the sentences whose values are known. */
const fillSentences = (text: string, values: Values): string =>
  text
    .split(SENTENCE)
    .map((sentence) => fill(sentence, values))
    .filter(Boolean)
    .join(' ');

function fillBlock(block: EmailBlock, values: Values): EmailBlock | null {
  if (typeof block === 'string') return fillSentences(block, values) || null;
  if ('note' in block) {
    const note = fillSentences(block.note, values);
    return note ? { note } : null;
  }
  if ('facts' in block) {
    const facts = block.facts.flatMap(([label, value]) => {
      // "28 January, 10:00" is still worth saying without the time.
      const known = value.replace(
        /(?<=\}), \{([a-z0-9_]+)\|[^}]*\}$/,
        (rest, name: string) => (valueOf(values, name) === null ? '' : rest),
      );
      const row = [fill(label, values), fill(known, values)] as const;
      return row[0] && row[1] ? [[row[0], row[1]] as const] : [];
    });
    return facts.length ? { facts } : null;
  }
  if ('steps' in block) {
    const steps = block.steps.flatMap((step) => fill(step, values) ?? []);
    return steps.length ? { steps } : null;
  }
  if ('quote' in block) {
    const quote = fill(block.quote, values);
    const by = block.by ? fill(block.by, values) : null;
    return quote ? { quote, ...(by ? { by } : {}) } : null;
  }
  const code = fill(block.code, values);
  return code ? { code } : null;
}

const mentionsName = (template: { heading: string; blocks: EmailBlock[] }) =>
  template.heading.includes('{first_name') ||
  JSON.stringify(template.blocks).includes('{first_name');

/** Builds one of the emails in the catalogue. */
export function buildEmail<Id extends EmailId>(
  id: Id,
  fields: EmailFields[Id],
  options: EmailOptions = {},
): BuiltEmail {
  const template = EMAIL_CATALOGUE[id];
  const firstName = options.firstName?.trim() || 'there';
  const company = options.company?.trim() || null;
  const values: Values = {
    first_name: firstName,
    company: company ?? 'your company',
    ...(fields as Values),
  };
  const must = (text: string): string =>
    fill(text, values) ??
    (() => {
      throw new Error(`Email ${id} is missing a value for "${text}"`);
    })();

  const blocks = template.blocks.flatMap((block): EmailBlock[] => {
    if (options.steps && typeof block !== 'string' && 'steps' in block)
      return options.steps.length ? [{ steps: options.steps }] : [];
    const filled = fillBlock(block, values);
    return filled ? [filled] : [];
  });

  return finish(
    {
      group: template.group,
      kind:
        options.canTurnOff && template.kind === 'always'
          ? 'choice'
          : template.kind,
      look: template.look,
      subject: options.subject ?? must(template.subject),
      preview: fillSentences(template.preview, values),
      heading: options.heading ?? must(template.heading),
      greeting: mentionsName(template) ? null : `Hi ${firstName},`,
      blocks: [...blocks, ...(options.extra ?? [])],
      button: template.button ? must(template.button) : null,
      link: template.link ? must(template.link) : null,
    },
    company,
    options,
  );
}

/** A message with no template of its own, in the same design. */
export function buildMessage(
  message: {
    group: EmailGroup;
    /** For sensitive news: grey, and without decoration. */
    quiet?: boolean;
    subject: string;
    preview?: string;
    heading?: string;
    blocks: EmailBlock[];
    button?: string | null;
  },
  options: EmailOptions = {},
): BuiltEmail {
  return finish(
    {
      group: message.group,
      kind: options.canTurnOff ? 'choice' : 'always',
      look: message.quiet ? 'quiet' : 'std',
      subject: message.subject,
      preview: message.preview ?? '',
      heading: message.heading ?? message.subject,
      greeting: `Hi ${options.firstName?.trim() || 'there'},`,
      blocks: message.blocks,
      button:
        message.button === undefined ? 'Open Foundation HR' : message.button,
      link: null,
    },
    options.company?.trim() || null,
    options,
  );
}

/** People can type meeting links, so one that would run code is refused. */
const safeUrl = (url?: string | null): string | null =>
  url && !/^\s*(javascript|data|vbscript):/i.test(url) ? url : null;

function finish(
  content: Omit<
    EmailContent,
    'own' | 'tone' | 'company' | 'buttonUrl' | 'linkUrl'
  > & { group: EmailGroup },
  company: string | null,
  options: EmailOptions,
): BuiltEmail {
  const { group, ...rest } = content;
  const own = OWN_GROUPS.includes(group) || !company;
  const full: EmailContent = {
    ...rest,
    group,
    own,
    tone: EMAIL_GROUPS[group].tone,
    company,
    buttonUrl: safeUrl(options.buttonUrl) ?? process.env.FRONTEND_URL ?? null,
    linkUrl: safeUrl(options.linkUrl),
  };
  return {
    // A subject is one line, whatever was typed into it.
    subject: full.subject.replace(/\s+/g, ' ').trim(),
    html: renderHtml(full),
    text: renderText(full),
    fromName: own
      ? 'Foundation HR'
      : `${company!.replace(/\s+/g, ' ')} via Foundation HR`,
  };
}
