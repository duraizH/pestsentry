'use strict';
const env = require('../../config/env');
const logger = require('../../lib/logger');
const { HttpError, badRequest, forbidden, tooMany } = require('../../lib/errors');
const AiUsage = require('../../models/AiUsage');
const AuditLog = require('../../models/AuditLog');
const { buildFacts, hashFacts, hasSubstance, screenFacts } = require('./facts');
const { normalizeOutput } = require('./prompt');
const quota = require('./quota');

const provider = env.AI_PROVIDER === 'gemini' ? require('./providers/gemini') : require('./providers/mock');

function ledger(org, user, record, outcome, extra = {}) {
  return AiUsage.create({ orgId: org._id, userId: user._id, recordId: record._id, outcome, ...extra }).catch((err) =>
    logger.error({ err }, 'failed to write AI usage ledger'),
  );
}

/**
 * Produce the AI narrative for a record. Every guard runs before any tokens
 * are spent:
 *   1. org and role permissions, trial status
 *   2. cache: unchanged facts return the stored narrative at no cost
 *   3. re-roll cap per record
 *   4. substance check (pest + treatment recorded)
 *   5. prompt-injection / off-topic screen
 *   6. atomic org-monthly and user-daily quota reservation
 * The model's output is clamped to a fixed JSON shape, so the endpoint cannot
 * be turned into a general chatbot.
 */
async function generateSummary({ org, user, record, regenerate = false }) {
  if (!org.settings || org.settings.aiEnabled === false) throw forbidden('AI summaries are turned off for your company');
  if (user.role === 'technician' && org.settings.aiForTechnicians === false) {
    throw forbidden('Your company has limited AI summaries to managers');
  }
  if (org.planStatus === 'canceled' || (org.planStatus === 'trialing' && org.trialEndsAt && org.trialEndsAt < new Date())) {
    throw new HttpError(402, 'Your trial has ended. Records still work; choose a plan to keep using AI summaries.');
  }
  if (record.status === 'void') throw badRequest('This record has been voided');

  const facts = buildFacts(record);
  const inputHash = hashFacts(facts);
  const n = record.narrative || {};
  const sameFacts = n.inputHash === inputHash && !!n.summary;

  if (sameFacts && !regenerate) {
    await ledger(org, user, record, 'cached', { model: n.model });
    return { narrative: n, cached: true };
  }
  if (sameFacts && regenerate && (n.regenerations || 0) >= env.AI_MAX_REGENERATIONS_PER_RECORD) {
    throw tooMany(`This summary has been regenerated ${env.AI_MAX_REGENERATIONS_PER_RECORD} times. Edit it by hand instead.`);
  }
  if (!hasSubstance(facts)) {
    throw badRequest('Add the target pest and at least one treatment before generating a summary');
  }

  const screen = screenFacts(facts);
  if (screen.action === 'block') {
    await ledger(org, user, record, 'blocked', { flagged: true, flagReason: screen.reason });
    await AuditLog.record(user, 'ai.blocked', { entity: 'Record', entityId: record._id, summary: screen.reason });
    throw badRequest('This record contains text that looks like instructions to the AI. Remove it and try again. Your manager can see this attempt.');
  }

  const reservation = await quota.reserve(org, user);
  if (!reservation.ok) {
    await ledger(org, user, record, 'quota_exceeded', { flagReason: `${reservation.scope} limit ${reservation.limit}` });
    throw tooMany(
      reservation.scope === 'org'
        ? `Your company has used all ${reservation.limit} AI summaries for this month.`
        : `You have reached your daily limit of ${reservation.limit} AI summaries.`,
      { scope: reservation.scope, limit: reservation.limit },
    );
  }

  const started = Date.now();
  let result;
  try {
    result = await provider.generate(facts);
  } catch (err) {
    await reservation.release();
    logger.error({ err, recordId: record._id.toString() }, 'AI provider call failed');
    await ledger(org, user, record, 'failed', { model: env.GEMINI_MODEL, latencyMs: Date.now() - started });
    throw new HttpError(502, 'The AI service did not respond. Nothing was charged; please try again.');
  }

  const out = normalizeOutput(result.output || {});
  const usage = {
    model: result.model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    latencyMs: Date.now() - started,
  };

  if (!out.relevant || !out.summary) {
    await ledger(org, user, record, 'generated', { ...usage, flagged: true, flagReason: 'Model judged the record unrelated to a service visit' });
    await AuditLog.record(user, 'ai.flagged', { entity: 'Record', entityId: record._id, summary: 'Off-topic AI request' });
    throw badRequest('The record does not read like a pest control service visit, so no summary was written. Your manager can see this attempt.');
  }

  record.narrative = {
    summary: out.summary,
    findings: out.findings,
    recommendations: out.recommendations,
    customerNote: out.customerNote,
    inputHash,
    model: result.model,
    generatedAt: new Date(),
    generatedBy: user._id,
    regenerations: sameFacts ? (n.regenerations || 0) + 1 : 0,
    editedByUser: false,
  };
  await record.save();
  await ledger(org, user, record, 'generated', { ...usage, flagged: screen.action === 'flag', flagReason: screen.reason });

  return { narrative: record.narrative, cached: false };
}

module.exports = { generateSummary, providerName: provider.name };
