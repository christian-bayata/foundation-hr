import { existsSync } from 'fs';
import { join } from 'path';
import { EmailAssetsController } from './email-assets.controller';
import { buildEmail, buildMessage, dateAndTime, duration } from './email';
import { EMAIL_CATALOGUE } from './email-catalogue';
import type { EmailId } from './email-catalogue';
import { EmailService } from './email.service';

const ids = Object.keys(EMAIL_CATALOGUE) as EmailId[];
const ENV = { ...process.env };

/** The catalogue's own examples, as values. */
function examples(id: EmailId): any {
  const fields: Record<string, string> = {};
  const text = JSON.stringify(EMAIL_CATALOGUE[id]);
  for (const [, name, value] of text.matchAll(/\{([a-z0-9_]+)\|([^}]*)\}/g))
    fields[name!] ??= value!;
  return fields;
}

describe('emails', () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.com';
    process.env.EMAIL_ASSET_URL = 'https://api.example.com/pictures/';
    delete process.env.RENDER_EXTERNAL_URL;
    delete process.env.EMAIL_SETTINGS_URL;
  });
  afterAll(() => {
    process.env = ENV;
  });

  it('has all 152 emails', () => {
    expect(ids).toHaveLength(152);
  });

  it.each(ids)('%s builds with no field left unfilled', (id) => {
    const email = buildEmail(id, examples(id), {
      firstName: 'Tom',
      company: 'Acme',
    });
    for (const part of [email.subject, email.html, email.text]) {
      expect(part).not.toMatch(/\{[a-z0-9_]+\|/);
      expect(part).not.toMatch(/undefined|null|\[object/);
    }
    const pictures = [...email.html.matchAll(/pictures\/([\w-]+\.png)/g)];
    expect(pictures.length).toBeGreaterThan(0);
    for (const [, file] of pictures)
      expect(existsSync(join(__dirname, 'assets', file!))).toBe(true);
  });

  it('leaves out sentences and rows with no value, never the example', () => {
    const { html, text } = buildEmail('AP-03', {
      days_left: 3,
      due_date: new Date('2026-12-12'),
      answers_left: null,
    });
    expect(text).toContain('Your self-assessment closes on 12 December 2026.');
    expect(html).not.toContain('answers');

    const review = buildEmail('AP-07', {
      employee: 'Ada',
      manager: null,
      due_date: null,
    });
    expect(review.text).toContain('Employee: Ada');
    expect(review.text).not.toMatch(/Reviewed by|Answer by|Sarah/);
  });

  it('keeps the date of a meeting that has no time yet', () => {
    const session = {
      session: 'Design',
      session_date: new Date('2027-01-28'),
      people: null,
      facilitator: null,
    };
    expect(
      buildEmail('AP-09', { ...session, session_time: null }).text,
    ).toContain('When: 28 January 2027\n');
    expect(
      buildEmail('AP-09', { ...session, session_time: '10:00' }).text,
    ).toContain('When: 28 January 2027, 10:00\n');
  });

  it('refuses to send a heading with a hole in it', () => {
    expect(() =>
      buildEmail('AC-03', {
        inviter: '',
        role: null,
        email: null,
        invite_life: null,
      }),
    ).toThrow('AC-03');
  });

  it('writes dates out, with a short form for subjects', () => {
    const { subject, text } = buildEmail('PD-06', {
      document: 'Work permit',
      end_date: new Date('2027-07-31'),
    });
    expect(subject).toBe('Your work permit runs out on 31 July 2027');
    expect(text).toContain('Runs out: 31 July 2027');
    const leave = buildEmail('EX-03', {
      last_day: new Date('2026-11-30'),
      steps: 1,
      manager: 'Ada',
    });
    expect(leave.subject).toBe('Your last day is 30 November');
    expect(leave.html).toContain('1 step before then.');
  });

  it('escapes what people type and keeps their line breaks', () => {
    const { html, subject } = buildMessage({
      group: 'CO',
      subject: 'Hi\r\nBcc: x@y.z <b>',
      blocks: ['<script>alert(1)</script>\nSecond line'],
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;<br>Second');
    expect(subject).toBe('Hi Bcc: x@y.z <b>');
  });

  it('never links to code', () => {
    const { html } = buildMessage(
      { group: 'CO', subject: 'Meeting', blocks: [] },
      { buttonUrl: ' javascript:alert(1)' },
    );
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://app.example.com"');
  });

  it('leaves out a second link that has nowhere to go', () => {
    const fields = {
      sign_by: new Date('2026-12-18'),
      hr_name: 'Dolapo',
    };
    expect(buildEmail('JN-02', fields).html).not.toContain('Ask HR a question');
    expect(
      buildEmail('JN-02', fields, { linkUrl: 'https://x.example' }).html,
    ).toContain('Ask HR a question');
  });

  it('says an email can be turned off only when it can', () => {
    const fields = { decider: 'David' };
    expect(buildEmail('AP-17', fields).html).toContain(
      'This email always reaches you',
    );
    const optional = buildEmail('AP-17', fields, { canTurnOff: true }).html;
    expect(optional).toContain('You can choose which of these emails you get.');
    expect(optional).not.toContain('This email always reaches you');
  });

  it('names the company as the sender, except for account emails', () => {
    const to = { company: 'Acme' };
    expect(buildEmail('AP-17', { decider: 'D' }, to).fromName).toBe(
      'Acme via Foundation HR',
    );
    expect(
      buildEmail('AC-06', { email: null, link_life: null }, to).fromName,
    ).toBe('Foundation HR');
  });

  it('shows no broken pictures when their address is not known', () => {
    delete process.env.EMAIL_ASSET_URL;
    expect(buildEmail('JN-08', { welcome_message: 'Hi' }).html).not.toContain(
      '<img',
    );
    process.env.RENDER_EXTERNAL_URL = 'https://hr.onrender.com';
    expect(buildEmail('JN-08', { welcome_message: 'Hi' }).html).toContain(
      'https://hr.onrender.com/api/v1/email-assets/big-team.png',
    );
  });

  it('writes times and lengths of time in words', () => {
    const at = new Date('2026-12-29T13:05:00Z');
    expect(dateAndTime(at, 'Africa/Lagos')).toBe(
      '29 December 2026, 14:05 (Lagos)',
    );
    expect(dateAndTime(at, 'Nowhere')).toBe('29 December 2026, 13:05 (UTC)');
    expect([30, 60, 1440, 10080].map(duration)).toEqual([
      '30 minutes',
      '1 hour',
      '24 hours',
      '7 days',
    ]);
  });

  it('serves the pictures and nothing else', () => {
    const controller = new EmailAssetsController();
    controller.picture('logo.png').getStream().destroy();
    expect(() => controller.picture('../email.service.ts')).toThrow(
      'Picture not found',
    );
  });

  it('sends the sender name and a plain text version', async () => {
    const post = jest.fn<any, any[]>(() => ({
      subscribe: (o: any) => (o.next({}), o.complete()),
      pipe: () => undefined,
    }));
    const config = { get: (key: string) => key };
    const service = new EmailService(config as any, { post } as any);
    await service.brevoEmailDispatcher({
      to: 'a@example.com',
      from: 'x',
      ...buildEmail('AP-17', { decider: 'D' }, { company: 'Acme' }),
    });
    expect(post.mock.calls[0]![1]).toMatchObject({
      sender: { name: 'Acme via Foundation HR', email: 'EMAIL_FROM_EMAIL' },
      textContent: expect.stringContaining('Your appeal has been decided'),
    });
  });
});
