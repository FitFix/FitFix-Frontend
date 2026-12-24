const mongoose = require('mongoose');

// Fitness profile — all optional so existing users are unaffected. Powers BMI
// metrics + plan generation. `editable in future` = just PUT /api/plan/profile.
// Body, goal and lifestyle answers that drive the plan engine
// (services/planEngine.js). Every field is optional except the five the engine
// needs to start (gender, age, heightCm, weightKg, activityLevel).
const { GOAL_TYPES, CONDITIONS, ALLERGENS } = require('../services/plan/assessment');

const profileSchema = new mongoose.Schema({
  // Body
  age: { type: Number, min: 14, max: 90 },
  gender: { type: String, enum: ['male', 'female'] },
  heightCm: { type: Number, min: 120, max: 230 },
  weightKg: { type: Number, min: 30, max: 250 },
  waistCm: { type: Number, min: 40, max: 200 },
  bodyFatPct: { type: Number, min: 3, max: 60 },
  activityLevel: { type: String, enum: ['sedentary', 'light', 'moderate', 'active', 'very_active'] },
  // Health
  conditions: [{ type: String, enum: CONDITIONS }],
  pregnancy: { type: String, enum: ['none', 'pregnant', 'breastfeeding'], default: 'none' },
  trimester: { type: Number, min: 1, max: 3 },
  screening: {
    chestPain: { type: Boolean, default: false },
    dizziness: { type: Boolean, default: false },
    doctorRestricted: { type: Boolean, default: false }
  },
  // Goal & training
  goal: { type: String, enum: GOAL_TYPES },               // what the user asked for
  experienceLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'] },
  daysPerWeek: { type: Number, min: 1, max: 7 },
  sessionMinutes: { type: Number, min: 15, max: 120 },
  equipment: { type: String, enum: ['none', 'home', 'gym'] },
  intensity: { type: String, enum: ['light', 'moderate', 'vigorous'] },
  workoutTime: { type: String, enum: ['morning', 'evening'] },
  // Food
  dietPreference: { type: String, enum: ['veg', 'nonveg', 'vegan', 'egg', 'jain'] },
  cuisine: { type: String, enum: ['mixed', 'north', 'south', 'west', 'east'] },
  mealsPerDay: { type: Number, min: 3, max: 5 },
  allergies: [{ type: String, enum: ALLERGENS }],
  allowSupplements: { type: Boolean, default: false },
  targetWeightKg: { type: Number, min: 30, max: 250 },    // optional user target
  // Chosen goal card (set by POST /api/plan/generate)
  goalType: { type: String, enum: [...GOAL_TYPES, 'maintain'] },
  goalVariant: { type: String },
  goalId: { type: String },
  planTargetWeightKg: { type: Number },
  weeklyRateKg: { type: Number },
  wantsTraining: { type: Boolean, default: true },
  wantsDiet: { type: Boolean, default: true },
  onboardingComplete: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  passwordHash: { type: String },                 // empty for Google-only accounts
  googleId: { type: String },
  // false = signed up but hasn't entered the emailed code yet (can't log in).
  // Unset on accounts from before email codes existed; those log in as usual.
  emailVerified: { type: Boolean },
  tokenVersion: { type: Number, default: 0 },     // raising it signs out every device
  gymId: { type: mongoose.Schema.Types.ObjectId, ref: 'Gym', required: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  // Camera workouts are unlocked until this moment. Set by payments and by gym admins.
  subscriptionExpiry: { type: Date },
  planId: { type: String },                       // last plan bought online
  faceEncoding: { type: [Number], default: undefined, validate: [val => !val || val.length === 0 || val.length === 128, '{PATH} must be a 128-dimensional array'] },
  attendanceLog: [{ type: Date }],
  profile: { type: profileSchema, default: undefined },
  createdAt: { type: Date, default: Date.now }
});

userSchema.index({ googleId: 1 }, { unique: true, sparse: true });

// Never send password hashes or biometric face vectors to clients, wherever a
// user document is serialized (res.json, socket emits, populate results).
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.faceEncoding;
    delete ret.googleId;
    delete ret.tokenVersion;
    return ret;
  }
});

module.exports = mongoose.model('User', userSchema);
