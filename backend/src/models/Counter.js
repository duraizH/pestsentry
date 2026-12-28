'use strict';
const mongoose = require('mongoose');

// Atomic usage counters (e.g. "org:<id>:2026-12", "user:<id>:2026-12-21").
// Shared through MongoDB, so limits hold across any number of API instances.
const CounterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});

CounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Counter = mongoose.model('Counter', CounterSchema);

/**
 * Take one unit from a counter if it is below `limit`. Returns true when the
 * unit was taken. Safe under concurrency: the conditional update and the
 * unique key mean two requests can never both take the last unit.
 */
Counter.take = async function take(key, limit, expiresAt) {
  if (!(limit > 0)) return false;
  try {
    await Counter.findOneAndUpdate(
      { key, count: { $lt: limit } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true },
    );
    return true;
  } catch (err) {
    if (!err || err.code !== 11000) throw err;
    // Either the counter is at its limit, or two first uses raced to create it. Try once more without creating.
    return !!(await Counter.findOneAndUpdate({ key, count: { $lt: limit } }, { $inc: { count: 1 } }));
  }
};

Counter.giveBack = function giveBack(key) {
  return Counter.updateOne({ key, count: { $gt: 0 } }, { $inc: { count: -1 } });
};

Counter.read = async function read(key) {
  const doc = await Counter.findOne({ key }).lean();
  return doc ? doc.count : 0;
};

module.exports = Counter;
