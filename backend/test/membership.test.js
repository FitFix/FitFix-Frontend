const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, links, emails, pay, lastCode, razorpay } = require('./helpers');
const googleService = require('../services/googleService');
const { addMonths } = require('../config/plans');
const User = require('../models/User');
const Gym = require('../models/Gym');
const Payment = require('../models/Payment');

let api, webhook, stop;
let n = 0;
before(async () => { ({ api, webhook, stop } = await start()); });
after(() => stop());
beforeEach(() => { razorpay.down = false; });

const PASSWORD = 'correct horse';
const newEmail = () => `user${++n}@example.com`;
async function member() {
  const email = newEmail();
  await api('POST', '/api/auth/register', { body: { name: 'Test User', email, password: PASSWORD, phone: '98765 43210' } });
  const res = await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code: lastCode(email) } });
  assert.equal(res.status, 200);
  return res.body;
}
async function checkout(token, planId = 'monthly') {
  const res = await api('POST', '/api/billing/checkout', { token, body: { planId } });
  assert.equal(res.status, 200);
  return links.get(res.body.url.split('/').pop());
}
const paidHook = (link, paymentId, opts) =>
  webhook('payment_link.paid', { payment_link: { entity: { ...link, payments: undefined } }, payment: { entity: { id: paymentId } } }, opts);
const status = async (token) => (await api('GET', '/api/billing/me', { token })).body;
const exercises = async (token) => (await api('GET', '/api/ai/exercises', { token })).status;
const near = (a, b) => Math.abs(new Date(a) - new Date(b)) < 10000;

test('months are clamped to the end of short months', () => {
  assert.equal(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal(addMonths(new Date('2028-02-29T10:00:00Z'), 12).toISOString(), '2029-02-28T10:00:00.000Z');
  assert.equal(addMonths(new Date('2026-11-30T10:00:00Z'), 3).toISOString(), '2027-02-28T10:00:00.000Z');
});

test('sign-up needs the emailed code, saves details and gives no free access', async () => {
  const email = newEmail();
  const body = { name: 'A', email, password: PASSWORD, phone: '098765 43210' };
  const res = await api('POST', '/api/auth/register', { body });
  assert.deepEqual(res.body, { needsCode: true, email });
  const login = await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(login.body.token, undefined);
  const code = lastCode(email);
  const wrong = await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code: code === '000000' ? '111111' : '000000' } });
  assert.equal(wrong.status, 400);
  const ok = await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code } });
  assert.equal(ok.body.phone, '+919876543210');
  assert.equal(ok.body.passwordHash, undefined);
  assert.equal(await exercises(ok.body.token), 403);
  assert.equal((await api('POST', '/api/auth/register', { body })).status, 400);
});

test('a code stops working after 5 wrong tries', async () => {
  const email = newEmail();
  await api('POST', '/api/auth/register', { body: { name: 'A', email, password: PASSWORD } });
  const code = lastCode(email);
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code: wrong } });
  assert.equal((await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code } })).status, 400);
});

test('signing up over an unconfirmed email cannot plant a password', async () => {
  const email = newEmail();
  await api('POST', '/api/auth/register', { body: { name: 'Owner', email, password: PASSWORD } });
  await api('POST', '/api/auth/register', { body: { name: 'Attacker', email, password: 'attacker-pass' } });
  const res = await api('POST', '/api/auth/verify-email', { body: { email, password: PASSWORD, code: lastCode(email) } });
  assert.equal(res.status, 400);
});

test('objects in place of text are refused', async () => {
  assert.equal((await api('POST', '/api/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } })).status, 400);
  assert.equal((await api('POST', '/api/billing/checkout', { token: (await member()).token, body: { planId: { $ne: null } } })).status, 400);
});

test('password reset works once and signs out other devices', async () => {
  const user = await member();
  const unknown = await api('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  const known = await api('POST', '/api/auth/forgot-password', { body: { email: user.email } });
  assert.deepEqual(unknown, known);
  while (!emails.some((e) => e.to === user.email && /Reset/.test(e.subject))) await new Promise((r) => setTimeout(r, 20));
  const body = { email: user.email, password: 'a new password', code: lastCode(user.email) };
  const reset = await api('POST', '/api/auth/reset-password', { body });
  assert.equal(reset.status, 200);
  assert.equal((await api('GET', '/api/auth/me', { token: user.token })).status, 401);
  assert.equal((await api('GET', '/api/auth/me', { token: reset.body.token })).status, 200);
  assert.equal((await api('POST', '/api/auth/reset-password', { body })).status, 400);
});

test('Google: creates, signs back in, links safely and refuses owners', async (t) => {
  let identity;
  t.mock.method(googleService, 'verify', async () => identity); // one mock, undone after this test
  const as = (value) => { identity = value; };
  const email = newEmail();
  as({ googleId: 'g1', email, emailVerified: true, name: 'Goo Gle' });
  const first = await api('POST', '/api/auth/google', { body: { credential: 'x' } });
  assert.equal(first.body.name, 'Goo Gle');
  assert.equal(await exercises(first.body.token), 403);
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: 'x' } })).body._id, first.body._id);

  as({ googleId: 'g2', email: newEmail(), emailVerified: false });
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: 'x' } })).status, 401);

  // Confirmed password account: linked, password kept
  const user = await member();
  as({ googleId: 'g3', email: user.email, emailVerified: true });
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: 'x' } })).body._id, user._id);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: user.email, password: PASSWORD } })).status, 200);

  // Password set by someone who never proved they own the email: dropped
  const squatted = newEmail();
  await api('POST', '/api/auth/register', { body: { name: 'S', email: squatted, password: PASSWORD } });
  as({ googleId: 'g4', email: squatted, emailVerified: true });
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: 'x' } })).status, 200);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: squatted, password: PASSWORD } })).status, 400);

  await Gym.create({ name: 'G', adminEmail: 'owner@example.com', passwordHash: 'x' });
  as({ googleId: 'g5', email: 'owner@example.com', emailVerified: true });
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: 'x' } })).status, 400);
});

test('a forged Google token is refused by the real check', async () => {
  const fake = [{ alg: 'none' }, { sub: '1', email: 'a@b.co', email_verified: true, aud: process.env.GOOGLE_CLIENT_ID }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.x';
  assert.equal((await api('POST', '/api/auth/google', { body: { credential: fake } })).status, 401);
});

test('paying unlocks workouts; repeated and simultaneous notices count once', async () => {
  const user = await member();
  const link = await checkout(user.token);
  assert.equal(link.amount, 9900);
  assert.equal(link.customer.contact, '+919876543210');
  assert.equal((await checkout(user.token)).id, link.id); // double click reuses the page
  assert.equal((await api('POST', '/api/billing/sync', { token: user.token })).body.active, false);

  const paymentId = pay(link.id);
  const results = await Promise.all([
    paidHook(link, paymentId), paidHook(link, paymentId), paidHook(link, paymentId),
    api('POST', '/api/billing/sync', { token: user.token })
  ]);
  assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
  const now = await status(user.token);
  assert.equal(now.active, true);
  assert.ok(near(now.expiresAt, addMonths(new Date(), 1)));
  assert.equal(now.payments.length, 1);
  assert.equal(now.payments[0].razorpayPaymentId, paymentId);
  assert.equal(await exercises(user.token), 200);
  assert.equal(emails.filter((e) => e.to === user.email && /payment was received/.test(e.subject)).length, 1);
});

test('returning to the site unlocks access even if the webhook never comes', async () => {
  const user = await member();
  pay((await checkout(user.token, 'yearly')).id);
  const res = await api('POST', '/api/billing/sync', { token: user.token });
  assert.equal(res.body.active, true);
  assert.ok(near(res.body.expiresAt, addMonths(new Date(), 12)));
});

test('renewing early adds to the time left', async () => {
  const user = await member();
  for (const plan of ['monthly', 'quarterly']) {
    const link = await checkout(user.token, plan);
    await paidHook(link, pay(link.id));
  }
  assert.ok(near((await status(user.token)).expiresAt, addMonths(addMonths(new Date(), 1), 3)));
});

test('access closes by itself at expiry, history stays, and paying reopens it', async () => {
  const user = await member();
  const link = await checkout(user.token);
  await paidHook(link, pay(link.id));
  await User.updateOne({ _id: user._id }, { subscriptionExpiry: new Date(Date.now() + 1500) });
  assert.equal(await exercises(user.token), 200);
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal(await exercises(user.token), 403);
  const save = () => api('POST', '/api/workouts/sessions', { token: user.token, body: { exerciseId: 'squat', reps: 5 } });
  assert.equal((await save()).status, 201); // workout under way: one hour to save it
  await User.updateOne({ _id: user._id }, { subscriptionExpiry: new Date(Date.now() - 2 * 3600e3) });
  assert.equal((await save()).status, 403);
  assert.equal((await api('GET', '/api/workouts/summary/me', { token: user.token })).body.totalWorkouts, 1);
  assert.equal((await api('GET', '/api/plan', { token: user.token })).status, 200);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: user.email, password: PASSWORD } })).status, 200);
  const again = await checkout(user.token);
  await paidHook(again, pay(again.id));
  assert.equal(await exercises(user.token), 200);
});

test('fake, altered and unrelated notices change nothing', async () => {
  const user = await member();
  const link = await checkout(user.token);
  const forged = { ...link, status: 'paid', amount_paid: link.amount };
  assert.equal((await paidHook(forged, 'pay_x', { secret: 'guess' })).status, 401);
  assert.equal((await api('POST', '/api/billing/webhook', { body: {} })).status, 401);
  assert.equal((await paidHook({ ...forged, amount_paid: 100 }, 'pay_x')).status, 500);
  assert.equal((await paidHook({ ...forged, reference_id: 'IVSTAY-1' }, 'pay_x')).body.action, 'ignored');
  assert.equal((await status(user.token)).active, false);
});

test('a full refund takes the bought time back once; a partial one does not', async () => {
  const user = await member();
  const link = await checkout(user.token);
  const id = pay(link.id);
  await paidHook(link, id);
  const refund = (amount) => webhook('refund.processed', {
    refund: { entity: { payment_id: id } }, payment: { entity: { id, amount: 9900, amount_refunded: amount } }
  });
  await refund(5000);
  assert.equal((await status(user.token)).active, true);
  await refund(9900);
  await refund(9900);
  assert.equal((await paidHook(link, id)).body.action, 'already_applied');
  const now = await status(user.token);
  assert.equal(now.active, false);
  assert.ok(near(now.expiresAt, new Date()));
});

test('expired links and Razorpay outages leave a clean record', async () => {
  const user = await member();
  const link = await checkout(user.token);
  await webhook('payment_link.expired', { payment_link: { entity: { ...link, status: 'expired' } } });
  assert.equal((await Payment.findOne({ razorpayLinkId: link.id })).status, 'expired');
  razorpay.down = true;
  assert.equal((await api('POST', '/api/billing/checkout', { token: user.token, body: { planId: 'monthly' } })).status, 502);
  assert.equal(await Payment.countDocuments({ userId: user._id, status: 'failed' }), 1);
});

test('members see only their own payments and cannot give themselves access', async () => {
  const [a, b] = [await member(), await member()];
  const link = await checkout(a.token);
  await paidHook(link, pay(link.id));
  assert.equal((await status(b.token)).payments.length, 0);
  await api('PUT', '/api/auth/me', { token: b.token, body: { name: 'B', role: 'admin', subscriptionExpiry: '2099-01-01', planId: 'yearly' } });
  const fresh = await User.findById(b._id);
  assert.equal(fresh.role, 'user');
  assert.equal(fresh.subscriptionExpiry, undefined);
  assert.equal((await api('GET', '/api/billing/me')).status, 401);
});

test('existing accounts keep working: old login, old token, remaining free time', async () => {
  const bcrypt = require('bcryptjs');
  const jwt = require('jsonwebtoken');
  const gym = await Gym.findOne();
  const { insertedId } = await User.collection.insertOne({
    name: 'Old', email: 'old@example.com', passwordHash: await bcrypt.hash('short', 4), gymId: gym._id,
    role: 'user', subscriptionExpiry: new Date(Date.now() + 86400e3)
  });
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'old@example.com', password: 'short' } })).status, 200);
  assert.equal(await exercises(jwt.sign({ _id: insertedId }, process.env.JWT_SECRET)), 200);
});
