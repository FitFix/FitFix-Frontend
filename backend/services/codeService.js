const crypto = require('crypto');
const EmailCode = require('../models/EmailCode');
const emailService = require('./emailService');
const { getJwtSecret, safeEqual } = require('../config/security');

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_WAIT_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

const hashCode = (email, purpose, code) =>
  crypto.createHmac('sha256', getJwtSecret()).update(`${purpose}:${email}:${code}`).digest('hex');

/** Emails a fresh code. Within a minute of the last one it does nothing: that code still works. */
async function issue(email, purpose) {
  const now = new Date();
  const recent = await EmailCode.exists({ email, purpose, sentAt: { $gt: new Date(now - RESEND_WAIT_MS) } });
  if (recent) return;

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await EmailCode.findOneAndUpdate(
    { email, purpose },
    { codeHash: hashCode(email, purpose, code), attempts: 0, sentAt: now, expiresAt: new Date(now.getTime() + CODE_LIFETIME_MS) },
    { upsert: true }
  );
  try {
    await emailService.sendCode(email, code, purpose);
  } catch (err) {
    await EmailCode.deleteOne({ email, purpose }); // let them try again straight away
    throw err;
  }
}

/** True once for the right code. Every try is counted before comparing, so guesses can't race. */
async function consume(email, purpose, code) {
  const entry = await EmailCode.findOneAndUpdate(
    { email, purpose, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  );
  if (!entry || !safeEqual(entry.codeHash, hashCode(email, purpose, String(code).trim()))) return false;
  const { deletedCount } = await EmailCode.deleteOne({ _id: entry._id, codeHash: entry.codeHash });
  return deletedCount === 1;
}

module.exports = { issue, consume };
