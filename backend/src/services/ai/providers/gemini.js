'use strict';
const { GoogleGenAI } = require('@google/genai');
const env = require('../../../config/env');
const { SYSTEM_INSTRUCTION, RESPONSE_SCHEMA, MAX_OUTPUT_TOKENS } = require('../prompt');

let client;

async function generate(facts) {
  if (!client) client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
  try {
    const res = await client.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: JSON.stringify(facts),
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseJsonSchema: RESPONSE_SCHEMA, // standard JSON Schema (responseSchema expects the OpenAPI Type enum)
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.3,
        abortSignal: controller.signal,
      },
    });
    const usage = res.usageMetadata || {};
    if (!res.text) throw new Error('Empty response from Gemini (blocked or truncated)');
    return {
      output: JSON.parse(res.text),
      model: env.GEMINI_MODEL,
      inputTokens: usage.promptTokenCount || 0,
      outputTokens: usage.candidatesTokenCount || 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { name: 'gemini', generate };
