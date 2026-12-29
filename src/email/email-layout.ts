import type {
  EmailBlock,
  EmailGroup,
  EmailLook,
  EmailPicture,
} from './email.types';

/** An email with every value filled in. Text here is plain, never HTML. */
export interface EmailContent {
  group: EmailGroup;
  kind: 'always' | 'choice' | 'marketing';
  look: EmailLook;
  tone: 'blue' | 'teal' | 'orange' | 'red';
  /** Sent by Foundation HR itself, not on behalf of a company. */
  own: boolean;
  company: string | null;
  subject: string;
  preview: string;
  heading: string;
  greeting: string | null;
  blocks: EmailBlock[];
  button: string | null;
  buttonUrl: string | null;
  link: string | null;
  linkUrl: string | null;
}

const FONT =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TONES = {
  blue: { bg: '#E3F2FD', mid: '#BBDEFB' },
  teal: { bg: '#E0F2F1', mid: '#B2DFDB' },
  orange: { bg: '#FFF3E0', mid: '#FFE0B2' },
  red: { bg: '#FFEBEE', mid: '#FFCDD2' },
  quiet: { bg: '#F5F5F5', mid: '#EEEEEE' },
};
const PICTURES: Record<EmailPicture, string> = {
  'hr-lead': 'A person in a yellow jacket smiling at a desk',
  'team-chat': 'Three colleagues laughing around a table',
  founders: 'Two colleagues giving each other a high five',
  standup: 'Four colleagues talking together',
  'big-team': 'Ten colleagues standing together',
};
const SAFE_GROUPS: EmailGroup[] = ['AC', 'PY', 'PD', 'BL'];
const TABLE =
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Where the pictures are served from; without an address they are left out. */
function assetBase(): string | null {
  const { EMAIL_ASSET_URL, RENDER_EXTERNAL_URL } = process.env;
  const base =
    EMAIL_ASSET_URL ||
    (RENDER_EXTERNAL_URL && `${RENDER_EXTERNAL_URL}/api/v1/email-assets`);
  return base ? base.replace(/\/+$/, '') : null;
}

/** The small print: why this arrived, who sent it, and how to stop it. */
function footer(email: EmailContent) {
  const { kind, own, group } = email;
  const about =
    group === 'MK' ? 'something you asked for or use' : 'your account';
  const postal = process.env.COMPANY_POSTAL_ADDRESS;
  return {
    safe: SAFE_GROUPS.includes(group)
      ? 'We never ask for your password, a code or your bank details by email.'
      : null,
    why:
      kind === 'marketing'
        ? 'You get this because you asked us to keep in touch.'
        : kind === 'choice'
          ? 'You can choose which of these emails you get.'
          : `This email always reaches you, because it is about ${own ? about : 'your work'}.`,
    link:
      kind === 'marketing'
        ? 'Stop these emails'
        : kind === 'choice'
          ? 'Email settings'
          : null,
    url:
      (kind === 'marketing'
        ? process.env.EMAIL_UNSUBSCRIBE_URL
        : process.env.EMAIL_SETTINGS_URL) ||
      process.env.FRONTEND_URL ||
      null,
    sent: own
      ? `Foundation HR${postal ? `, ${postal}` : ''}`
      : `Sent by Foundation HR for ${email.company}`,
  };
}

const row = (inner: string, padding: string): string =>
  `<tr><td class="px" style="padding:${padding};font-family:${FONT};">${inner}</td></tr>`;

/** Escaped, with the line breaks someone typed kept. */
const text = (value: string): string =>
  escapeHtml(value).replace(/\r?\n/g, '<br>');

function renderBlock(block: EmailBlock, tone: { bg: string; mid: string }) {
  if (typeof block === 'string')
    return row(
      `<p class="tx" style="margin:0;font-size:16px;line-height:24px;color:#424242;">${text(block)}</p>`,
      '0 32px 16px',
    );
  if ('facts' in block) {
    const rows = block.facts.map(([label, value], i) => {
      const line = i ? 'border-top:1px solid #EEEEEE;' : '';
      return `<tr><td class="ln sub" width="42%" valign="top" style="padding:12px 12px 12px 0;${line}font-family:${FONT};font-size:14px;line-height:20px;color:#616161;">${text(label)}</td><td class="ln hd" valign="top" style="padding:12px 0;${line}font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:#212121;overflow-wrap:anywhere;word-break:break-word;">${text(value)}</td></tr>`;
    });
    return row(
      `${TABLE} class="box" style="background-color:#FAFAFA;border-radius:16px;"><tr><td style="padding:4px 20px;">${TABLE}>${rows.join('')}</table></td></tr></table>`,
      '4px 32px 20px',
    );
  }
  if ('steps' in block) {
    const rows = block.steps.map(
      (step, i) =>
        `<tr><td width="40" valign="top" style="padding:6px 12px 6px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="num" width="28" height="28" align="center" style="width:28px;height:28px;border-radius:14px;background-color:${tone.mid};font-family:${FONT};font-size:14px;line-height:28px;font-weight:600;color:#212121;">${i + 1}</td></tr></table></td><td class="hd" valign="top" style="padding:8px 0;font-family:${FONT};font-size:16px;line-height:24px;color:#212121;">${text(step)}</td></tr>`,
    );
    return row(`${TABLE}>${rows.join('')}</table>`, '0 32px 16px');
  }
  if ('quote' in block) {
    const by = block.by
      ? `<p class="sub" style="margin:6px 0 0;font-size:14px;line-height:20px;color:#616161;">${text(block.by)}</p>`
      : '';
    return row(
      `${TABLE} class="box2" style="background-color:${tone.bg};border-radius:20px;"><tr><td style="padding:16px 20px;font-family:${FONT};"><p class="hd" style="margin:0;font-size:16px;line-height:24px;color:#212121;">“${text(block.quote)}”</p>${by}</td></tr></table>`,
      '4px 32px 20px',
    );
  }
  if ('note' in block)
    return row(
      `<p class="sub" style="margin:0;font-size:14px;line-height:20px;color:#616161;">${text(block.note)}</p>`,
      '0 32px 20px',
    );
  return row(
    `${TABLE} class="box2" style="background-color:${tone.bg};border-radius:20px;"><tr><td align="center" class="hd" style="padding:24px 12px;font-family:${FONT};font-size:36px;line-height:44px;font-weight:600;color:#212121;">${text(block.code)}</td></tr></table>`,
    '4px 32px 20px',
  );
}

function renderButton(label: string, url: string, last: boolean): string {
  const href = escapeHtml(url);
  // Outlook on Windows cannot round a link, so it gets a drawn button.
  const width = Math.round(label.length * 8.6 + 64);
  return `<tr><td class="px" style="padding:8px 32px ${last ? '36px' : '8px'};"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:48px;v-text-anchor:middle;width:${width}px;" arcsize="50%" stroke="f" fillcolor="#1976D2"><w:anchorlock/><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${escapeHtml(label)}</center></v:roundrect><![endif]--><!--[if !mso]><!--><a href="${href}" class="btn" style="display:inline-block;background-color:#1976D2;border-radius:24px;padding:12px 28px;font-family:${FONT};font-size:16px;line-height:24px;font-weight:500;color:#FFFFFF;text-decoration:none;text-align:center;">${escapeHtml(label)}</a><!--<![endif]--></td></tr>`;
}

export function renderHtml(email: EmailContent): string {
  const quiet = email.look === 'quiet';
  const assets = assetBase();
  const picture =
    assets && email.look !== 'std' && email.look !== 'quiet'
      ? email.look
      : null;
  const tone = TONES[quiet ? 'quiet' : email.tone];
  const foot = footer(email);
  const asset = (name: string) => escapeHtml(`${assets}/${name}.png`);
  const hasButton = Boolean(email.button && email.buttonUrl);
  const hasLink = Boolean(email.link && email.linkUrl);

  const logo = assets
    ? `<td style="padding-right:10px;"><img src="${asset('logo')}" width="34" height="24" alt="" style="display:block;width:34px;height:24px;"></td>`
    : '';
  const decoration =
    quiet || !assets
      ? '<td>&nbsp;</td>'
      : `<td align="right" valign="bottom" style="font-size:0;line-height:0;"><img src="${asset(`blocks-${email.tone}`)}" width="152" height="52" alt="" class="bk" style="display:block;width:152px;height:52px;margin-left:auto;"></td>`;
  const button = hasButton
    ? renderButton(email.button!, email.buttonUrl!, !hasLink)
    : '<tr><td style="font-size:0;line-height:0;height:16px;">&nbsp;</td></tr>';
  const link = hasLink
    ? `<tr><td class="px" style="padding:8px 32px 32px;font-family:${FONT};font-size:16px;line-height:24px;"><a href="${escapeHtml(email.linkUrl!)}" class="lk" style="color:#1565C0;text-decoration:underline;font-weight:500;">${escapeHtml(email.link!)}</a></td></tr>`
    : '';
  const settings =
    foot.link && foot.url
      ? ` <a href="${escapeHtml(foot.url)}" class="lk" style="color:#1565C0;text-decoration:underline;">${foot.link}</a>`
      : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<title>${escapeHtml(email.subject)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><style>td,p,a{font-family:Arial,sans-serif !important;}</style><![endif]-->
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark;}
body{margin:0;padding:0;-webkit-text-size-adjust:100%;} table{border-collapse:separate;} img{border:0;display:block;}
@media (max-width:620px){.bk{width:105px !important;height:36px !important;} .hr{padding-left:16px !important;padding-right:20px !important;} .px{padding-left:20px !important;padding-right:20px !important;} .btn{display:block !important;} .out{padding-left:8px !important;padding-right:8px !important;}}
@media (prefers-color-scheme:dark){.bg{background-color:#121417 !important;} .card{background-color:#1D2126 !important;} .h1,.hd{color:#F5F5F5 !important;} .tx{color:#E0E0E0 !important;} .sub{color:#BDBDBD !important;} .box,.box2{background-color:#2A3037 !important;} .ln{border-color:#3A414A !important;} .lk{color:#90CAF9 !important;}}
</style>
</head>
<body class="bg" style="margin:0;padding:0;background-color:${tone.bg};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${tone.bg};">${escapeHtml(email.preview)}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>
${TABLE} class="bg" bgcolor="${tone.bg}" style="background-color:${tone.bg};"><tr><td align="center" class="out" style="padding:28px 16px 40px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
${TABLE} style="max-width:600px;margin:0 auto;">
<tr><td class="hr" style="padding:0 32px 0 24px;">${TABLE}><tr>
<td valign="middle" height="52" style="height:52px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo}<td class="hd" style="font-family:${FONT};font-size:16px;line-height:24px;font-weight:600;color:#212121;white-space:nowrap;">Foundation HR</td></tr></table></td>
${decoration}
</tr></table></td></tr>
${quiet ? '<tr><td height="12" style="font-size:0;line-height:0;height:12px;">&nbsp;</td></tr>' : ''}<tr><td>${TABLE} class="card" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:24px;">
${picture ? `<tr><td class="px" align="center" style="padding:32px 32px 0;"><img src="${asset(picture)}" width="400" alt="${PICTURES[picture]}" style="display:block;width:100%;max-width:400px;height:auto;margin:0 auto;"></td></tr>` : ''}
<tr><td class="px" style="padding:${picture ? 28 : 36}px 32px 16px;font-family:${FONT};"><h1 class="h1" style="margin:0;font-size:24px;line-height:32px;font-weight:600;color:#212121;">${escapeHtml(email.heading)}</h1></td></tr>
${email.greeting ? renderBlock(email.greeting, tone) : ''}
${email.blocks.map((block) => renderBlock(block, tone)).join('\n')}
${button}
${link}
</table></td></tr>
<tr><td class="px" style="padding:24px 32px 0;font-family:${FONT};"><p class="sub" style="margin:0;font-size:14px;line-height:20px;color:#616161;">${foot.safe ? `${foot.safe} ` : ''}${foot.why}${settings}</p><p class="sub" style="margin:8px 0 0;font-size:14px;line-height:20px;color:#616161;">${escapeHtml(foot.sent)}</p></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`.replace(/\n{2,}/g, '\n');
}

function blockText(block: EmailBlock): string {
  if (typeof block === 'string') return block;
  if ('facts' in block)
    return block.facts.map(([label, value]) => `${label}: ${value}`).join('\n');
  if ('steps' in block)
    return block.steps.map((step, i) => `${i + 1}. ${step}`).join('\n');
  if ('quote' in block)
    return `"${block.quote}"${block.by ? `\n${block.by}` : ''}`;
  return 'note' in block ? block.note : block.code;
}

/** The same email for people and programs that do not show HTML. */
export function renderText(email: EmailContent): string {
  const foot = footer(email);
  const actions = [
    email.button && email.buttonUrl && `${email.button}: ${email.buttonUrl}`,
    email.link && email.linkUrl && `${email.link}: ${email.linkUrl}`,
  ].filter(Boolean);
  return [
    email.heading,
    email.greeting,
    ...email.blocks.map(blockText),
    actions.join('\n'),
    [
      '--',
      foot.safe,
      foot.why + (foot.link && foot.url ? ` ${foot.link}: ${foot.url}` : ''),
      foot.sent,
    ]
      .filter(Boolean)
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}
