const crypto = require('crypto');

const API = 'https://api.razorpay.com/v1';

const isConfigured = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

async function call(path, options = {}) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(15000)
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error?.description || `Razorpay answered ${res.status}`);
  return body;
}

const createLink = (link) => call('/payment_links', { method: 'POST', body: JSON.stringify(link) });
const fetchLink = (linkId) => call(`/payment_links/${encodeURIComponent(linkId)}`);

/** Is this webhook really from Razorpay? HMAC-SHA256 over the exact bytes received. */
function isGenuineWebhook(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !Buffer.isBuffer(rawBody) || !/^[0-9a-f]{64}$/i.test(signature || '')) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

module.exports = { isConfigured, createLink, fetchLink, isGenuineWebhook };
