'use strict';
const pino = require('pino');
const env = require('../config/env');

// Structured JSON logs (one line per event) so any log platform can index them.
// Secrets and personal data in requests are redacted.
const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.token',
      '*.refreshToken',
    ],
    censor: '[redacted]',
  },
  base: { service: 'pestsentry-api' },
});

module.exports = logger;
