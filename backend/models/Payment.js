const mongoose = require('mongoose');

// One row per checkout attempt. Kept forever as the payment history, including
// a copy of the buyer's email so records survive an account being deleted.
const paymentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  email: { type: String, required: true },
  planId: { type: String, required: true },
  months: { type: Number, required: true },
  amountPaise: { type: Number, required: true, min: 100 },
  currency: { type: String, default: 'INR' },
  status: { type: String, enum: ['created', 'paid', 'refunded', 'expired', 'cancelled', 'failed'], default: 'created' },
  razorpayLinkId: { type: String },     // plink_...
  razorpayPaymentId: { type: String },  // pay_...
  checkoutUrl: { type: String },
  checkoutExpiresAt: { type: Date },
  paidAt: { type: Date },
  refundedAt: { type: Date },
  // The access this payment bought
  periodStart: { type: Date },
  periodEnd: { type: Date },
  createdAt: { type: Date, default: Date.now }
});

paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ razorpayLinkId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Payment', paymentSchema);
