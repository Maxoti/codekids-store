"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendDownloadEmail = sendDownloadEmail;
const nodemailer_1 = __importDefault(require("nodemailer"));
const config_1 = require("./config");
const format_1 = require("./format");
let transporter;
function getTransporter() {
    if (transporter !== undefined)
        return transporter;
    if (!config_1.config.smtp.host || !config_1.config.smtp.user || !config_1.config.smtp.from) {
        console.warn('SMTP is not configured: backup download emails will not be sent.');
        transporter = null;
        return null;
    }
    transporter = nodemailer_1.default.createTransport({
        host: config_1.config.smtp.host,
        port: config_1.config.smtp.port,
        secure: config_1.config.smtp.secure,
        auth: { user: config_1.config.smtp.user, pass: config_1.config.smtp.password },
    });
    return transporter;
}
function escapeHtml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
/** Returns 'skipped' when SMTP is not set up. Throws if the mail server refuses the message. */
async function sendDownloadEmail(input) {
    const mailer = getTransporter();
    if (!mailer)
        return 'skipped';
    const { linkValidDays, maxPerLink } = config_1.config.downloads;
    const text = [
        'Thank you for your purchase from CodeKids Hub!',
        '',
        `Amount paid: ${(0, format_1.formatKes)(input.amountKes)}`,
        '',
        'Your downloads:',
        ...input.items.map((item) => `- ${item.title}: ${item.url}`),
        '',
        `Each link works for ${linkValidDays} days and up to ${maxPerLink} downloads.`,
    ].join('\n');
    const listHtml = input.items
        .map((item) => `<li style="margin:8px 0"><a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a></li>`)
        .join('');
    const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;color:#0f172a">
      <h2>Thank you for your purchase!</h2>
      <p>Amount paid: <strong>${escapeHtml((0, format_1.formatKes)(input.amountKes))}</strong></p>
      <p>Your downloads:</p>
      <ul>${listHtml}</ul>
      <p style="color:#475569;font-size:13px">
        Each link works for ${linkValidDays} days and up to ${maxPerLink} downloads.
      </p>
    </div>`;
    await mailer.sendMail({
        from: config_1.config.smtp.from,
        to: input.to,
        subject: 'Your CodeKids Hub eBooks',
        text,
        html,
    });
    return 'sent';
}
