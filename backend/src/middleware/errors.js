'use strict';
const logger = require('../lib/logger');

function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Unknown endpoint' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.expose ? err.message : 'Something went wrong';
  let details = err.details;

  if (err.name === 'CastError') {
    status = 400;
    message = 'Malformed id';
  } else if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors || {}).map((e) => e.message).join('; ') || 'Invalid data';
  } else if (err.name === 'VersionError') {
    status = 409;
    message = 'Someone else just changed this. Reload and try again.';
  } else if (err.code === 11000) {
    status = 409;
    message = 'That value is already in use';
  } else if (err.name === 'MulterError') {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be 8 MB or smaller' : `Upload error: ${err.message}`;
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request too large';
  }

  if (status >= 500) (req.log || logger).error({ err }, 'request failed');
  res.status(status).json({ error: message, ...(details ? { details } : {}) });
}

module.exports = { notFoundHandler, errorHandler };
