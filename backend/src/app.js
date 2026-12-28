'use strict';
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');
const env = require('./config/env');
const logger = require('./lib/logger');
const db = require('./lib/db');
const storage = require('./lib/storage');
const { authenticate } = require('./middleware/auth');
const { apiLimiter } = require('./middleware/rateLimits');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

const hideToken = (url) => String(url).replace(/(\/(?:public\/\w+|i|unsubscribe)\/)[^/?]+/, '$1[redacted]');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY); // correct client IPs behind a load balancer

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.supabase.co'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(compression());
  if (env.corsOrigins.length) app.use('/api', cors({ origin: env.corsOrigins, credentials: true }));
  app.use(pinoHttp({
    logger,
    // Customer links carry their secret in the path; keep it out of the logs.
    serializers: { req: (r) => ({ ...r, url: hideToken(r.url), headers: { ...r.headers, ...(r.headers?.referer && { referer: hideToken(r.headers.referer) }) } }) },
    autoLogging: { ignore: (req) => req.url.startsWith('/healthz') } }));

  // ---- health (no auth, no rate limit) -------------------------------------
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.get('/readyz', (_req, res) => (db.isReady() ? res.json({ ok: true }) : res.status(503).json({ ok: false })));

  app.use('/api', apiLimiter);
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', cookieParser());

  // ---- signed local files (dev storage driver) --------------------------------
  app.get('/api/files/*key', (req, res) => {
    const key = [].concat(req.params.key).join('/');
    const file = storage.verifyLocal(key, req.query.exp, req.query.sig);
    if (!file || !fs.existsSync(file)) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=600');
    return res.sendFile(file);
  });

  // ---- API ---------------------------------------------------------------------
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/records', authenticate, require('./routes/records'));
  app.use('/api/products', authenticate, require('./routes/products'));
  app.use('/api/team', authenticate, require('./routes/team'));
  app.use('/api/org', authenticate, require('./routes/org'));
  app.use('/api/usage', authenticate, require('./routes/usage'));
  app.use('/api/stats', authenticate, require('./routes/stats'));
  app.use('/api/customers', authenticate, require('./routes/customers'));
  app.use('/api/invoices', authenticate, require('./routes/invoices'));
  app.use('/api/finance', authenticate, require('./routes/finance'));
  app.use('/api/messages', authenticate, require('./routes/messages'));
  app.use('/api/marketing', authenticate, require('./routes/marketing'));
  app.use('/api/public', require('./routes/public')); // customer links: token instead of login
  app.use('/api', notFoundHandler);

  // ---- web app (single-container deploys) ---------------------------------------
  const webDir = [path.resolve(__dirname, '../public'), path.resolve(__dirname, '../../frontend/dist')].find((d) =>
    fs.existsSync(path.join(d, 'index.html')),
  );
  if (env.SERVE_WEB && webDir) {
    app.use(
      express.static(webDir, {
        index: false,
        setHeaders(res, filePath) {
          // Vite fingerprints everything under /assets, so it can be cached forever.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.get('/{*spa}', (_req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
