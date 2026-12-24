const User = require('../models/User');
const Payment = require('../models/Payment');
const billing = require('../services/billingService');
const razorpay = require('../services/razorpayService');
const { PLANS, getPlan } = require('../config/plans');

const siteUrl = () => (process.env.FRONTEND_URL || '').replace(/\/+$/, '');

async function statusOf(userId) {
  const [user, payments] = await Promise.all([
    User.findById(userId).select('role subscriptionExpiry planId'),
    Payment.find({ userId, status: { $in: ['paid', 'refunded'] } })
      .select('planId amountPaise status paidAt periodStart periodEnd razorpayPaymentId')
      .sort({ paidAt: -1 }).limit(50)
  ]);
  if (!user) return { active: true, unlimited: true, expiresAt: null, planId: null, payments: [] }; // gym login
  return {
    active: billing.hasActivePlan(user),
    unlimited: user.role === 'admin',
    expiresAt: user.subscriptionExpiry || null,
    planId: user.planId || null,
    payments
  };
}

class BillingController {
  getPlans(req, res) {
    res.json({ plans: PLANS, paymentsEnabled: razorpay.isConfigured() && Boolean(siteUrl()) });
  }

  async getStatus(req, res) {
    try {
      res.json(await statusOf(req.user._id));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not load your plan' });
    }
  }

  async checkout(req, res) {
    if (!getPlan(req.body?.planId)) return res.status(400).json({ error: 'Choose a valid plan' });
    if (!razorpay.isConfigured() || !siteUrl()) {
      return res.status(503).json({ error: 'Online payment is not available yet. Please contact us.' });
    }
    try {
      const user = await User.findById(req.user._id);
      if (!user || user.role === 'admin') return res.status(400).json({ error: 'Gym owner accounts do not need a plan' });
      res.json({ url: await billing.startCheckout(user, req.body.planId, siteUrl()) });
    } catch (err) {
      console.error('Checkout failed:', err.message);
      res.status(502).json({ error: 'Could not open the payment page. You have not been charged. Please try again.' });
    }
  }

  // Called when the buyer comes back from Razorpay. Nothing in the return
  // address is trusted: we ask Razorpay directly.
  async sync(req, res) {
    try {
      if (razorpay.isConfigured()) await billing.syncUser(req.user._id);
      res.json(await statusOf(req.user._id));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Could not check your payment' });
    }
  }

  async webhook(req, res) {
    if (!razorpay.isGenuineWebhook(req.body, req.get('x-razorpay-signature'))) {
      return res.status(401).json({ error: 'Bad signature' });
    }
    try {
      const { event, payload = {} } = JSON.parse(req.body.toString('utf8'));
      const link = payload.payment_link?.entity;
      const payment = payload.payment?.entity;
      let action = 'ignored';
      if (event === 'refund.processed') {
        const paymentId = payload.refund?.entity?.payment_id;
        // Partial refunds keep access
        if (paymentId && payment && payment.amount_refunded >= payment.amount) action = await billing.applyRefund(paymentId);
      } else if (link && ['payment_link.paid', 'payment_link.expired', 'payment_link.cancelled'].includes(event)) {
        action = await billing.applyLink(link, payment?.id);
      }
      res.json({ action });
    } catch (err) {
      console.error('Razorpay webhook failed:', err.message);
      res.status(500).json({ error: 'Try again' }); // Razorpay will retry
    }
  }
}

module.exports = new BillingController();
