import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { config } from './config';
import { formatKes } from './format';
import type { DownloadLink } from './types';

let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;

  if (!config.smtp.host || !config.smtp.user || !config.smtp.from) {
    console.warn('SMTP is not configured: backup download emails will not be sent.');
    transporter = null;
    return null;
  }

  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.password },
  });
  return transporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Returns 'skipped' when SMTP is not set up. Throws if the mail server refuses the message. */
export async function sendDownloadEmail(input: {
  to: string;
  amountKes: number;
  items: DownloadLink[];
}): Promise<'sent' | 'skipped'> {
  const mailer = getTransporter();
  if (!mailer) return 'skipped';

  const { linkValidDays, maxPerLink } = config.downloads;

  const text = [
    'Thank you for your purchase from CodeKids Hub!',
    '',
    `Amount paid: ${formatKes(input.amountKes)}`,
    '',
    'Your downloads:',
    ...input.items.map((item) => `- ${item.title}: ${item.url}`),
    '',
    `Each link works for ${linkValidDays} days and up to ${maxPerLink} downloads.`,
  ].join('\n');

  const listHtml = input.items
    .map(
      (item) =>
        `<li style="margin:8px 0"><a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a></li>`,
    )
    .join('');

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;color:#0f172a">
      <h2>Thank you for your purchase!</h2>
      <p>Amount paid: <strong>${escapeHtml(formatKes(input.amountKes))}</strong></p>
      <p>Your downloads:</p>
      <ul>${listHtml}</ul>
      <p style="color:#475569;font-size:13px">
        Each link works for ${linkValidDays} days and up to ${maxPerLink} downloads.
      </p>
    </div>`;

  await mailer.sendMail({
    from: config.smtp.from,
    to: input.to,
    subject: 'Your CodeKids Hub eBooks',
    text,
    html,
  });
  return 'sent';
}
