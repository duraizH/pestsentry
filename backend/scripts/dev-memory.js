'use strict';
/* eslint-disable no-console */
// Zero-setup local run: starts a throwaway in-memory MongoDB, local photo
// storage and the mock AI provider, then boots the API. Data is lost on exit.
//
//   npm run dev:memory
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongo.getUri('pestsentry');
  process.env.JWT_SECRET ||= 'dev-only-secret-dev-only-secret-dev-only';
  process.env.NODE_ENV ||= 'development';
  console.log(`[dev:memory] in-memory MongoDB at ${process.env.MONGO_URI}`);
  const stop = async () => {
    await mongo.stop();
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  require('../src/server');
})();
