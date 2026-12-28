'use strict';
const nodemailer = require('nodemailer');
const env = require('../config/env');

// Two drivers: `smtp` delivers through any provider (Postmark, SES, SendGrid,
// Resend, Google Workspace); `log` delivers nothing and is the default until
// SMTP is configured, so development can never email a real customer.
let transport;
const smtp = () => (transport ||= nodemailer.createTransport(env.SMTP_URL, { connectionTimeout: 15000, socketTimeout: 30000 }));

async function send(mail) {
  if (env.MAIL_DRIVER === 'log') return { simulated: true };
  const info = await smtp().sendMail(mail);
  return { simulated: false, providerId: info.messageId };
}

module.exports = {
  driver: env.MAIL_DRIVER,
  live: env.MAIL_DRIVER === 'smtp',
  /** Simulated sending is fine in development, never in production. */
  usable: env.MAIL_DRIVER === 'smtp' || !env.isProd,
  send,
};
