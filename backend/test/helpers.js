// Runs the real API against a throwaway MongoDB, with stand-ins for Razorpay,
// Brevo (email) and Google. Never touches real services or your real database.
process.env.JWT_SECRET = require('crypto').randomBytes(32).toString('hex');
process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-test-secret';
process.env.RAZORPAY_KEY_ID = 'rzp_test_stub';
process.env.RAZORPAY_KEY_SECRET = 'stub';
process.env.GOOGLE_CLIENT_ID = 'stub.apps.googleusercontent.com';
process.env.BREVO_API_KEY = 'stub';
process.env.EMAIL_FROM = 'test@example.com';
process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5199';

const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');

const links = new Map();   // Razorpay's side: payment links by id
const emails = [];         // every email "sent"
const razorpay = { down: false, checkoutUrl: (id) => `https://rzp.test/${id}` };

const realFetch = globalThis.fetch;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
globalThis.fetch = async (url, options = {}) => {
  const address = String(url);
  if (address.startsWith('https://api.razorpay.com/v1/payment_links')) {
    if (razorpay.down) return reply({ error: { description: 'down' } }, 500);
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      const id = `plink_${crypto.randomBytes(6).toString('hex')}`;
      const link = { ...body, id, short_url: razorpay.checkoutUrl(id), status: 'created', amount_paid: 0, payments: null };
      links.set(id, link);
      return reply(link);
    }
    const link = links.get(address.split('/').pop());
    return link ? reply(link) : reply({ error: { description: 'not found' } }, 400);
  }
  if (address.startsWith('https://api.brevo.com/')) {
    const body = JSON.parse(options.body);
    emails.push({ to: body.to[0].email, subject: body.subject, html: body.htmlContent });
    return reply({ messageId: '1' }, 201);
  }
  return realFetch(url, options);
};

/** The buyer pays on Razorpay's page. */
function pay(linkId) {
  const link = links.get(linkId);
  const paymentId = `pay_${crypto.randomBytes(6).toString('hex')}`;
  Object.assign(link, { status: 'paid', amount_paid: link.amount, payments: [{ payment_id: paymentId, amount: link.amount, status: 'captured' }] });
  return paymentId;
}

const lastCode = (email) => emails.filter((e) => e.to === email).at(-1)?.html.match(/>(\d{6})</)?.[1];

async function start(port = 0) {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri('fitfix_test'));
  const { createApp } = require('../app');
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const app = createApp('*');
  const server = await new Promise((resolve) => { const s = app.listen(port, () => resolve(s)); });
  const base = `http://localhost:${server.address().port}`;

  const api = async (method, path, { token, body, raw, headers } = {}) => {
    const res = await realFetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const webhook = (event, payload, { secret = 'webhook-test-secret' } = {}) => {
    const raw = JSON.stringify({ event, payload });
    const signature = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    return api('POST', '/api/billing/webhook', { raw, headers: { 'x-razorpay-signature': signature } });
  };
  const stop = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await replSet.stop();
  };
  return { api, webhook, stop, app };
}

module.exports = { start, links, emails, pay, lastCode, razorpay };
