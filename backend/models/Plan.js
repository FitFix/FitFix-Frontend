const mongoose = require('mongoose');

// One active generated plan per user. Regenerated on profile/goal change.
// Stored (not computed on read) so it's stable and editable.
const planSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  // Shapes come from services/planEngine.js (versioned by engineVersion), so
  // they're stored as-is rather than mirrored field-by-field here.
  metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
  assessment: { type: mongoose.Schema.Types.Mixed, default: null },
  goal: { type: mongoose.Schema.Types.Mixed, default: null },
  nutrition: { type: mongoose.Schema.Types.Mixed, default: null },
  workoutPlan: { type: Array, default: [] }, // 7 day objects (Monday first)
  trainingSummary: { type: mongoose.Schema.Types.Mixed, default: null },
  progression: { type: Array, default: [] },
  dietPlan: { type: Array, default: [] },     // 7 day objects (Monday first)
  groceryList: { type: Array, default: [] },
  disclaimerLevel: { type: String, enum: ['standard', 'strong'], default: 'standard' },
  engineVersion: { type: Number, default: 0 },
  generatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Plan', planSchema);
