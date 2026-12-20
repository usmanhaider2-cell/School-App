import nodemailer from 'nodemailer';
import { normalizeEmail } from './src/server/accountEmail.ts';

export function createSchoolMailer(env: NodeJS.ProcessEnv, request = fetch) {
  const apiKey = env.BREVO_API_KEY?.trim();
  const smtpUrl = env.SMTP_URL?.trim();
  const from = env.SMTP_FROM?.trim();
  if (!from || (!apiKey && !smtpUrl)) return null;

  // HTTPS works on hosts that restrict outbound SMTP. Never retry through
  // another provider after an ambiguous delivery result.
  if (apiKey) {
    const sender = normalizeEmail(from);
    if (!sender) return null;
    return async (to: string, subject: string, text: string) => {
      const response = await request('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
        body: JSON.stringify({
          sender: { email: sender, name: 'Hussain High School' },
          to: [{ email: to }], subject, textContent: text,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error('Email provider rejected delivery.');
    };
  }
  if (!/^smtps?:\/\//i.test(smtpUrl!)) return null;
  const transport = nodemailer.createTransport({
    url: smtpUrl,
    requireTLS: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async (to: string, subject: string, text: string) => {
    const result = await transport.sendMail({ from, to: { name: '', address: to }, subject, text });
    if (!result.accepted.length) throw new Error('SMTP did not accept the message.');
  };
}

const deliver = createSchoolMailer(process.env);
export const emailConfigured = deliver !== null;

export async function sendSchoolEmail(to: string, subject: string, body: string) {
  if (!deliver || !normalizeEmail(to)) throw new Error('School email is unavailable.');
  await deliver(to, subject, body + '\n\nHussain High School · School Portal');
}
