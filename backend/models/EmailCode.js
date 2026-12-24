const mongoose = require('mongoose');

// A 6-digit code sent by email. Only a keyed hash is stored. One live code per
// email and purpose; MongoDB deletes expired ones by itself (TTL index).
const emailCodeSchema = new mongoose.Schema({
  email: { type: String, required: true },
  purpose: { type: String, enum: ['signup', 'reset'], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  sentAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true }
});

emailCodeSchema.index({ email: 1, purpose: 1 }, { unique: true });
emailCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('EmailCode', emailCodeSchema);
