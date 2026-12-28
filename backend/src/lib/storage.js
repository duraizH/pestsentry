'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const env = require('../config/env');
const { badRequest } = require('./errors');

// Photos are private. The database stores the object path only; readers get a
// short-lived signed URL. Two drivers share one interface:
//   supabase: Supabase Storage (production)
//   local: files on disk, served by /api/files with an HMAC signature (dev)

const IMAGE_SIGNATURES = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', test: (b) => b.slice(0, 4).toString('hex') === '89504e47' },
  { ext: 'webp', mime: 'image/webp', test: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' },
  { ext: 'heic', mime: 'image/heic', test: (b) => b.slice(4, 8).toString() === 'ftyp' && /hei|mif|avi/.test(b.slice(8, 12).toString()) },
];

/** Identify an image by its bytes rather than trusting the client's mimetype. */
function sniffImage(buffer) {
  const hit = IMAGE_SIGNATURES.find((s) => buffer.length > 12 && s.test(buffer));
  if (!hit) throw badRequest('Only JPEG, PNG, WebP or HEIC photos are accepted');
  return hit;
}

function objectPath(orgId, ext) {
  const d = new Date();
  return `orgs/${orgId}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${ext}`;
}

// ---- local driver ---------------------------------------------------------
const localRoot = path.resolve(env.LOCAL_UPLOAD_DIR);

function sign(p, exp) {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`${p}:${exp}`).digest('base64url');
}

const local = {
  async put(p, buffer) {
    const full = path.join(localRoot, p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
  },
  async remove(paths) {
    await Promise.all(paths.map((p) => fs.rm(path.join(localRoot, p), { force: true })));
  },
  async signedUrls(paths) {
    const exp = Math.floor(Date.now() / 1000) + env.SIGNED_URL_TTL_SECONDS;
    return paths.map((p) => `/api/files/${p}?exp=${exp}&sig=${sign(p, exp)}`);
  },
  /** Resolve a signed request to a file path on disk, or null if invalid. */
  verify(p, exp, sig) {
    if (!p || !exp || !sig) return null;
    if (Number(exp) < Date.now() / 1000) return null;
    const expected = Buffer.from(sign(p, exp));
    const given = Buffer.from(String(sig));
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    const full = path.resolve(localRoot, p);
    if (!full.startsWith(localRoot + path.sep)) return null;
    return full;
  },
};

// ---- supabase driver ------------------------------------------------------
let supabaseClient;
function sb() {
  if (!supabaseClient) {
    const { createClient } = require('@supabase/supabase-js');
    supabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
  }
  return supabaseClient.storage.from(env.SUPABASE_BUCKET);
}

const supabase = {
  async put(p, buffer, mime) {
    const { error } = await sb().upload(p, buffer, { contentType: mime, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
  },
  async remove(paths) {
    if (!paths.length) return;
    const { error } = await sb().remove(paths);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  },
  async signedUrls(paths) {
    if (!paths.length) return [];
    const { data, error } = await sb().createSignedUrls(paths, env.SIGNED_URL_TTL_SECONDS);
    if (error) throw new Error(`Signing URLs failed: ${error.message}`);
    return data.map((d) => d.signedUrl);
  },
};

const driver = env.STORAGE_DRIVER === 'supabase' ? supabase : local;

// Records from v1 stored full public URLs; pass those through untouched.
const isLegacyUrl = (p) => /^https?:\/\//.test(p);

module.exports = {
  driver: env.STORAGE_DRIVER,
  sniffImage,

  async savePhoto(orgId, file) {
    const kind = sniffImage(file.buffer);
    const p = objectPath(orgId, kind.ext);
    await driver.put(p, file.buffer, kind.mime);
    return p;
  },

  async removeObjects(paths) {
    const own = paths.filter((p) => p && !isLegacyUrl(p));
    if (own.length) await driver.remove(own);
  },

  async signedUrls(paths) {
    const own = paths.filter((p) => !isLegacyUrl(p));
    const signed = await driver.signedUrls(own);
    const map = new Map(own.map((p, i) => [p, signed[i]]));
    return paths.map((p) => (isLegacyUrl(p) ? p : map.get(p)));
  },

  verifyLocal: local.verify,
};
