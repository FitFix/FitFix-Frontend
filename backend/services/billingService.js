const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const User = require('../models/User');
const razorpay = require('./razorpayService');
const emailService = require('./emailService');
const { getPlan, addMonths } = require('../config/plans');

const MINUTE = 60 * 1000;
const LINK_LIFETIME_MS = 30 * MINUTE;       // Razorpay requires more than 15 minutes
const REUSE_IF_LEFT_MS = 10 * MINUTE;
const SYNC_WINDOW_MS = 7 * 24 * 60 * MINUTE;

/** Access is worked out from the date on every request, so it ends by itself at expiry. */
const hasActivePlan = (user, graceMs = 0) =>
  user.role === 'admin' ||
  Boolean(user.subscriptionExpiry && user.subscriptionExpiry.getTime() + graceMs > Date.now());

/** Creates (or reuses) a Razorpay payment page and returns its address. */
async function startCheckout(user, planId, siteUrl) {
  const plan = getPlan(planId);
  const now = Date.now();

  const open = await Payment.findOne({
    userId: user._id, planId: plan.id, amountPaise: plan.amountPaise, status: 'created',
    checkoutUrl: { $exists: true }, checkoutExpiresAt: { $gt: new Date(now + REUSE_IF_LEFT_MS) }
  }).sort({ createdAt: -1 });
  if (open) return open.checkoutUrl;

  const payment = await Payment.create({
    userId: user._id, email: user.email, planId: plan.id, months: plan.months, amountPaise: plan.amountPaise
  });
  const expiresAt = new Date(now + LINK_LIFETIME_MS);
  let link;
  try {
    link = await razorpay.createLink({
      amount: plan.amountPaise,
      currency: 'INR',
      accept_partial: false,
      reference_id: String(payment._id),
      description: `FitFix ${plan.name} plan`,
      customer: { name: user.name, email: user.email, ...(user.phone ? { contact: user.phone } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: false,
      expire_by: Math.floor(expiresAt.getTime() / 1000),
      callback_url: `${siteUrl}/payment/complete`,
      callback_method: 'get'
    });
  } catch (err) {
    await Payment.updateOne({ _id: payment._id, status: 'created' }, { status: 'failed' });
    throw err;
  }
  await Payment.updateOne(
    { _id: payment._id },
    { razorpayLinkId: link.id, checkoutUrl: link.short_url, checkoutExpiresAt: expiresAt }
  );
  return link.short_url;
}

/**
 * Applies a payment link's state, as reported by Razorpay itself (a verified
 * webhook or a direct API lookup — never the browser). Safe to call any number
 * of times, and at the same time: only the first call for a paid link adds time.
 */
async function applyLink(link, paymentId) {
  if (!mongoose.isValidObjectId(link?.reference_id)) return 'ignored'; // another site on the same Razorpay account

  let action = 'ignored';
  let receipt = null;
  await mongoose.connection.transaction(async (session) => {
    action = 'ignored';
    receipt = null;
    const payment = await Payment.findById(link.reference_id).session(session);
    if (!payment || (payment.razorpayLinkId && payment.razorpayLinkId !== link.id)) return;
    if (payment.status === 'paid' || payment.status === 'refunded') { action = 'already_applied'; return; }

    if (link.status === 'expired' || link.status === 'cancelled') {
      payment.status = link.status;
      await payment.save({ session });
      action = link.status;
      return;
    }
    if (link.status !== 'paid') return;
    if (link.currency !== payment.currency || link.amount_paid !== payment.amountPaise) {
      throw new Error(`Paid amount does not match payment ${payment._id}`);
    }

    const user = await User.findById(payment.userId).session(session);
    const now = new Date();
    // Renewing early adds on to the time left instead of losing it.
    const start = user?.subscriptionExpiry > now ? user.subscriptionExpiry : now;
    payment.set({
      status: 'paid', paidAt: now, razorpayLinkId: link.id,
      razorpayPaymentId: paymentId || link.payments?.[0]?.payment_id,
      periodStart: start, periodEnd: addMonths(start, payment.months)
    });
    await payment.save({ session });
    if (!user) {
      console.error(`Payment ${payment._id} was paid but its account no longer exists: refund it in Razorpay.`);
      action = 'no_account';
      return;
    }
    await User.updateOne(
      { _id: user._id },
      { subscriptionExpiry: payment.periodEnd, planId: payment.planId },
      { session }
    );
    action = 'activated';
    receipt = {
      to: user.email, name: user.name, planName: getPlan(payment.planId)?.name || payment.planId,
      amountPaise: payment.amountPaise, paymentId: payment.razorpayPaymentId, periodEnd: payment.periodEnd
    };
  });

  if (receipt && emailService.isConfigured()) {
    emailService.sendReceipt(receipt.to, receipt).catch((err) => console.error('Receipt email failed:', err.message));
  }
  return action;
}

/** A full refund takes back the time that payment added. */
async function applyRefund(razorpayPaymentId) {
  let action = 'ignored';
  await mongoose.connection.transaction(async (session) => {
    action = 'ignored';
    const payment = await Payment.findOne({ razorpayPaymentId, status: 'paid' }).session(session);
    if (!payment) return;
    payment.set({ status: 'refunded', refundedAt: new Date() });
    await payment.save({ session });
    const user = await User.findById(payment.userId).session(session);
    if (user?.subscriptionExpiry) {
      const bought = payment.periodEnd - payment.periodStart;
      await User.updateOne(
        { _id: user._id },
        { subscriptionExpiry: new Date(user.subscriptionExpiry.getTime() - bought) },
        { session }
      );
    }
    action = 'refunded';
  });
  return action;
}

/** Asks Razorpay about this user's unfinished payments. Covers a late or missed webhook. */
async function syncUser(userId) {
  const pending = await Payment.find({
    userId, status: 'created', razorpayLinkId: { $exists: true },
    createdAt: { $gt: new Date(Date.now() - SYNC_WINDOW_MS) }
  }).sort({ createdAt: -1 }).limit(5);
  await Promise.all(pending.map(async (payment) => {
    try {
      await applyLink(await razorpay.fetchLink(payment.razorpayLinkId));
    } catch (err) {
      console.error(`Could not check payment ${payment._id}:`, err.message);
    }
  }));
}

module.exports = { hasActivePlan, startCheckout, applyLink, applyRefund, syncUser };
