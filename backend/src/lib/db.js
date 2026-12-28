'use strict';
const mongoose = require('mongoose');
const logger = require('./logger');

mongoose.set('strictQuery', true);

async function connect(uri) {
  await mongoose.connect(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
  });
  logger.info({ host: mongoose.connection.host }, 'connected to MongoDB');
  // Build declared indexes (no-op when they already exist).
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch((err) => {
    logger.warn({ err, model: m.modelName }, 'index sync failed');
  })));
}

function isReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnect() {
  await mongoose.disconnect();
}

module.exports = { connect, disconnect, isReady };
