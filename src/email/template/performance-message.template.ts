const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Messages can carry text a person typed, so everything is escaped. */
export function performanceMessageTemplate(
  name: string,
  title: string,
  message: string,
): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${escapeHtml(title)}</title>
      </head>
      <body style="margin: 0; padding: 32px 16px; background-color: #f4f6f8; font-family: Arial, Helvetica, sans-serif;">
        <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width: 560px; background-color: #ffffff; border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="background-color: #1e88e5; padding: 28px 32px;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px;">Foundation HR</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <h2 style="margin: 0 0 12px; color: #212121; font-size: 20px;">${escapeHtml(title)}</h2>
              <p style="margin: 0 0 12px; color: #475569; font-size: 15px; line-height: 1.6;">Hello ${escapeHtml(name)},</p>
              <p style="margin: 0; color: #475569; font-size: 15px; line-height: 1.6; white-space: pre-line;">${escapeHtml(message)}</p>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
