const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** The organization's own welcome message, as plain text in the standard shell. */
export function onboardingWelcomeTemplate(
  title: string,
  message: string,
): string {
  const safeTitle = escapeHtml(title);
  const body = escapeHtml(message).replace(/\r?\n/g, '<br />');

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${safeTitle}</title>
      </head>
      <body style="margin: 0; padding: 0; background-color: #f4f6f8; font-family: Arial, Helvetica, sans-serif;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f6f8; padding: 32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 560px; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);">
                <tr>
                  <td style="background-color: #1e88e5; padding: 28px 32px;">
                    <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700;">Foundation HR</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 32px;">
                    <h2 style="margin: 0 0 12px; color: #212121; font-size: 20px;">${safeTitle}</h2>
                    <p style="margin: 0 0 24px; color: #475569; font-size: 15px; line-height: 1.6;">${body}</p>
                    <p style="margin: 0; color: #94a3b8; font-size: 12px; line-height: 1.6;">
                      © 2026 Foundation HR. All rights reserved.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
