import nodemailer from 'nodemailer';

const smtpUrl = process.env.SMTP_URL?.trim();
const from = process.env.SMTP_FROM?.trim();
const transport = smtpUrl && from
  ? nodemailer.createTransport({
      url: smtpUrl,
      requireTLS: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  : null;

export const emailConfigured = transport !== null;

export async function sendSchoolEmail(to: string, subject: string, body: string) {
  if (!transport || !from) throw new Error('School email is not configured.');
  const result = await transport.sendMail({
    from,
    to: { name: '', address: to },
    subject,
    text: body + '\n\nHussain High School · School Portal',
  });
  if (!result.accepted.length) throw new Error('SMTP did not accept the message.');
}
