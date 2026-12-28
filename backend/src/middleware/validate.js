'use strict';
const { badRequest } = require('../lib/errors');

/** "taxCents" -> "Tax cents": only needed in front of zod's generic messages, which do not say what they are about. */
function describe({ path, message }) {
  if (!/^(Invalid|Too|Expected|Unrecognized)/.test(message)) return message;
  const field = path.split('.').filter((p) => !/^\d+$/.test(p)).pop() || 'input';
  const words = field.replace(/([A-Z])/g, ' $1').toLowerCase();
  return `${words[0].toUpperCase()}${words.slice(1)}: ${message}`;
}

/** Parse req[source] with a zod schema and replace it with the parsed value. */
const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw badRequest(details[0] ? describe(details[0]) : 'Invalid input', details);
  }
  if (source === 'query') req.validQuery = result.data; // req.query is read-only in Express 5
  else req[source] = result.data;
  next();
};

module.exports = validate;
