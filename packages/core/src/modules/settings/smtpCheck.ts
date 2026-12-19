import nodemailer from 'nodemailer';
import { AppError } from '@core/errors';
import type { SmtpCredentials } from '@core/modules/settings/service';

/** Logs in to the SMTP server with the saved credentials (no email is sent). */
export async function verifySmtp(creds: SmtpCredentials): Promise<void> {
  const transport = nodemailer.createTransport({
    host: creds.host,
    port: creds.port,
    secure: creds.secure,
    auth: { user: creds.user, pass: creds.password },
    connectionTimeout: 15_000,
  });
  try {
    await transport.verify();
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    const hint = /535|auth|credentials|username|password/i.test(msg)
      ? 'Login failed. Check the email address and App Password (Gmail: turn on 2-Step Verification, then create an App Password).'
      : `Could not reach ${creds.host}:${creds.port}.`;
    throw new AppError('SMTP_FAILED', hint, 422, { reason: msg.slice(0, 200) });
  } finally {
    transport.close();
  }
}
