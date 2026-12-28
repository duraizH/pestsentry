'use strict';
const env = require('./config/env');
const logger = require('./lib/logger');
const db = require('./lib/db');
const { createApp } = require('./app');

async function main() {
  await db.connect(env.MONGO_URI);
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, storage: env.STORAGE_DRIVER, ai: env.AI_PROVIDER, mail: env.MAIL_DRIVER }, 'PestSentry API listening');
  });
  const stopWorker = env.WORKER_ENABLED ? require('./services/worker').start() : () => {};
  // Keep-alive longer than typical load balancer idle timeouts (60s).
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  // Graceful shutdown: stop accepting connections, finish in-flight requests,
  // then close the database. Containers get SIGTERM on every deploy.
  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'shutting down');
    const idle = Promise.resolve(stopWorker()); // lets an email that is being sent finish
    server.close(async () => {
      await idle;
      await db.disconnect().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start');
  process.exit(1);
});
