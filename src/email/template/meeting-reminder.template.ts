const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function meetingReminderTemplate(input: {
  firstName: string;
  title: string;
  when: string;
  location?: string | null;
  meetingLink?: string | null;
}): string {
  const paragraph =
    'margin: 0 0 12px; color: #475569; font-size: 15px; line-height: 1.6;';
  const where = input.location
    ? `<p style="${paragraph}">Location: <strong>${escapeHtml(input.location)}</strong></p>`
    : '';
  const join = input.meetingLink
    ? `<p style="${paragraph}"><a href="${escapeHtml(input.meetingLink)}">Join the meeting</a></p>`
    : '';

  return `
    <!DOCTYPE html>
    <html lang="en">
      <body style="margin: 0; padding: 32px 16px; background-color: #f4f6f8; font-family: Arial, Helvetica, sans-serif;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="background-color: #1e88e5; padding: 28px 32px;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px;">Foundation HR</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <h2 style="margin: 0 0 12px; color: #212121; font-size: 20px;">${escapeHtml(input.title)}</h2>
              <p style="${paragraph}">Hello ${escapeHtml(input.firstName)}, your meeting starts at <strong>${input.when}</strong>.</p>
              ${where}
              ${join}
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
