'use strict';
const { z } = require('zod');

// All configuration is read and validated once at boot. A missing or malformed
// value fails fast with a readable message instead of failing on first request.
const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
  APP_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.coerce.number().int().nonnegative().default(1),
  SERVE_WEB: bool.default(true),
  LOG_LEVEL: z.string().default('info'),

  // Storage: Supabase in production, local disk as a dev fallback.
  STORAGE_DRIVER: z.enum(['supabase', 'local']).optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_BUCKET: z.string().default('pest-sentry'),
  LOCAL_UPLOAD_DIR: z.string().default('.uploads'),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(3600),

  // Email. Without SMTP_URL nothing is delivered: messages are saved as "simulated".
  MAIL_DRIVER: z.enum(['smtp', 'log']).optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('no-reply@localhost'),
  MAIL_ORG_DAILY_LIMIT: z.coerce.number().int().positive().default(500),
  WORKER_ENABLED: bool.default(true),

  // AI
  AI_PROVIDER: z.enum(['gemini', 'mock']).optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash-lite'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  AI_USER_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(25),
  AI_MAX_REGENERATIONS_PER_RECORD: z.coerce.number().int().nonnegative().default(3),
});

function load(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  env.isProd = env.NODE_ENV === 'production';
  env.isTest = env.NODE_ENV === 'test';
  env.STORAGE_DRIVER =
    env.STORAGE_DRIVER || (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? 'supabase' : 'local');
  env.AI_PROVIDER = env.AI_PROVIDER || (env.GEMINI_API_KEY ? 'gemini' : 'mock');
  env.MAIL_DRIVER = env.MAIL_DRIVER || (env.SMTP_URL ? 'smtp' : 'log');
  if (env.MAIL_DRIVER === 'smtp' && !env.SMTP_URL) throw new Error('MAIL_DRIVER=smtp requires SMTP_URL');
  if (env.MAIL_DRIVER === 'smtp' && !source.MAIL_FROM) throw new Error('MAIL_DRIVER=smtp requires MAIL_FROM (an address on a domain you have verified)');
  // Accept "Name <address>" too. The name customers see is always their pest control company's.
  env.MAIL_FROM = (env.MAIL_FROM.match(/<([^<>]+)>\s*$/)?.[1] || env.MAIL_FROM).trim();
  env.APP_URL = env.APP_URL.replace(/\/+$/, '');
  if (env.MAIL_DRIVER === 'smtp' && !z.email().safeParse(env.MAIL_FROM).success) throw new Error('MAIL_FROM must be an email address, like billing@yourdomain.ca');
  if (env.isProd && env.MAIL_DRIVER === 'smtp' && /^https?:\/\/(localhost|127\.)/.test(env.APP_URL)) {
    throw new Error('Set APP_URL to the public address of the site: it is used for the links in customer emails');
  }
  env.corsOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

  if (env.STORAGE_DRIVER === 'supabase' && !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error('STORAGE_DRIVER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  }
  if (env.AI_PROVIDER === 'gemini' && !env.GEMINI_API_KEY) {
    throw new Error('AI_PROVIDER=gemini requires GEMINI_API_KEY');
  }
  if (env.isProd && env.AI_PROVIDER === 'mock') {
    // Allowed (e.g. a staging box), but loud.
    console.warn('[config] AI_PROVIDER=mock in production: AI summaries will be template text.');
  }
  return env;
}

module.exports = load();
module.exports.load = load;
