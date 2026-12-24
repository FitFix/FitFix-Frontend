const mongoose = require('mongoose');

// Fitness profile — all optional so existing users are unaffected. Powers BMI
// metrics + plan generation. `editable in future` = just PUT /api/plan/profile.
const profileSchema = new mongoose.Schema({
  age: { type: Number, min: 14, max: 90 },
  gender: { type: String, enum: ['male', 'female'] },
  heightCm: { type: Number, min: 120, max: 230 },
  weightKg: { type: Number, min: 30, max: 250 },
  activityLevel: { type: String, enum: ['sedentary', 'light', 'moderate', 'active', 'very_active'] },
  experienceLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'] },
  daysPerWeek: { type: Number, min: 3, max: 6 },
  dietPreference: { type: String, enum: ['veg', 'nonveg', 'vegan', 'egg'] },
  // Chosen goal (one of the feasible options the engine offered)
  goalType: { type: String, enum: ['fat_loss', 'muscle_gain', 'maintain'] },
  targetWeightKg: { type: Number },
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
