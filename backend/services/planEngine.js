// FitFix plan engine — pure, deterministic functions. No I/O, no deps.
//
//   profile ─► assessment (BMI, waist, BMR, body profile, safety screening,
//              intensity & schedule checks)
//           ─► feasible goals (the user's goal — adjusted if it doesn't suit
//              their body — plus the recommended and alternative goals)
//           ─► weekly training plan (structure by goal & days, exercises by
//              equipment, level and joint/condition limits, sets/reps/RPE,
//              fitted to session length, weekly volume balanced)
//           ─► nutrition targets per day (lifestyle energy + that day's
//              workout, goal adjustment, safe floors, macros, fibre, water)
//           ─► 7-day Indian diet chart in household portions + grocery list.
//
// Modules live in ./plan/. Same input always gives the same plan.

const A = require('./plan/assessment');
const N = require('./plan/nutrition');
const { buildWorkoutPlan } = require('./plan/training');
const { buildDietPlan } = require('./plan/diet');

// Bump when the generated plan's shape/values change, so stored plans auto-heal.
const ENGINE_VERSION = 4; // 4: camera trackers for (almost) every exercise

const exerciseByDay = (training) => (training
  ? training.days.map((d) => Math.round((d.dayBurn || 0) * (d.optional ? 0.5 : 1)))
  : [0, 0, 0, 0, 0, 0, 0]);

function disclaimerLevel(a) {
  const strong = a.safety.flags.some((f) => f.level === 'stop' || f.level === 'warning')
    || ['underweight', 'underweight_severe', 'obese1', 'obese2', 'obese3'].includes(a.body)
    || a.n.age < 16 || a.n.age > 65;
  return strong ? 'strong' : 'standard';
}

function publicAssessment(a) {
  const order = { stop: 0, warning: 1, caution: 2, info: 3 };
  return {
    bodyProfile: { id: a.bodyInfo.id, label: a.bodyInfo.label, strategy: a.bodyInfo.strategy },
    flags: [...a.safety.flags].sort((p, q) => order[p.level] - order[q.level]),
    clearanceRequired: a.safety.clearanceRequired,
    intensity: { requested: a.intensity.requested, allowed: a.intensity.allowed, adjusted: a.intensity.adjusted, note: a.intensity.note },
    schedule: { daysPerWeek: a.n.daysPerWeek, sessionMinutes: a.n.sessionMinutes, equipment: a.n.equipment, notes: a.schedule.notes },
    inputs: {
      gender: a.n.gender, age: a.n.age, heightCm: a.n.heightCm, weightKg: a.n.weightKg, waistCm: a.n.waistCm,
      experienceLevel: a.n.experienceLevel, dietPreference: a.n.dietPreference, conditions: a.n.conditions, goal: a.n.goal
    }
  };
}

function publicMetrics(a, maintenance) {
  const m = a.m;
  return {
    bmi: m.bmi, bmiBand: m.bmiBand, bmiBandWho: m.bmiBandWho, healthyWeightKg: m.healthyWeightKg,
    whtr: m.whtr, whtrBand: m.whtrBand, waistRisk: m.waistRisk,
    bmr: m.bmr, bmrFormula: m.bmrFormula, lifestyleTdee: m.lifestyleTdee, tdee: maintenance,
    hrMax: m.hrMax, hrZones: m.hrZones
  };
}

// Shared evaluation: assessment + goal cards (each priced with its own plan's exercise).
function evaluate(profile) {
  const a = A.analyze(profile);
  const cache = new Map();
  const trainingFor = (type) => {
    if (!a.n.wantsTraining) return null;
    if (!cache.has(type)) cache.set(type, buildWorkoutPlan(a, type));
    return cache.get(type);
  };
  const options = N.goalOptions(a);
  const goals = options.map((o) => N.goalCard(a, o, exerciseByDay(trainingFor(o.type))));
  const rec = goals.find((g) => g.recommended) || goals[0];
  return { a, goals, trainingFor, maintenance: rec ? rec.maintenanceCalories : a.m.lifestyleTdee };
}

function feasibleGoals(profile) {
  const { a, goals, maintenance } = evaluate(profile);
  return {
    metrics: publicMetrics(a, maintenance),
    disclaimerLevel: disclaimerLevel(a),
    assessment: publicAssessment(a),
    goals
  };
}

// chosenGoal may be a goal card from feasibleGoals or a stored plan goal
// ({ type, variant? }) — matched by id, then type+variant, then type.
function pickGoal(goals, chosen) {
  if (!chosen) return goals.find((g) => g.recommended) || goals[0];
  return goals.find((g) => chosen.id && g.id === chosen.id)
    || goals.find((g) => g.type === chosen.type && g.variant === chosen.variant)
    || goals.find((g) => g.type === chosen.type)
    || goals.find((g) => g.recommended) || goals[0];
}

function generatePlan(profile, chosenGoal) {
  const { a, goals, trainingFor } = evaluate(profile);
  const goal = pickGoal(goals, chosenGoal);
  const training = trainingFor(goal.type);
  const nutrition = N.nutritionTargets(a, goal, exerciseByDay(training));
  const diet = a.n.wantsDiet ? buildDietPlan(a, nutrition, training ? training.days : null) : { days: [], grocery: [] };
  return {
    metrics: publicMetrics(a, nutrition.avgMaintenance),
    disclaimerLevel: disclaimerLevel(a),
    assessment: publicAssessment(a),
    goal,
    nutrition: {
      dailyCalories: nutrition.avg.kcal,
      maintenanceCalories: nutrition.avgMaintenance,
      lifestyleCalories: nutrition.lifestyleKcal,
      lactationKcal: nutrition.lactationKcal,
      adjustmentKcal: nutrition.adjustmentKcal,
      floorKcal: nutrition.floorKcal,
      floorLimited: nutrition.floorLimited,
      trainingDayCalories: nutrition.trainingDayKcal,
      restDayCalories: nutrition.restDayKcal,
      macros: { protein: nutrition.avg.protein, carbs: nutrition.avg.carbs, fat: nutrition.avg.fat },
      protein: nutrition.protein,
      days: nutrition.days,
      fiberG: nutrition.fiberG,
      waterMl: nutrition.waterMl,
      sugarMaxG: nutrition.sugarMaxG,
      saltMaxG: nutrition.saltMaxG,
      satFatMaxG: nutrition.satFatMaxG,
      mealsPerDay: a.n.mealsPerDay,
      dietPreference: a.n.dietPreference,
      guidance: N.nutritionGuidance(a, goal)
    },
    workoutPlan: training ? training.days : [],
    trainingSummary: training ? training.summary : null,
    progression: training ? training.progression : [],
    dietPlan: diet.days,
    groceryList: diet.grocery
  };
}

module.exports = {
  ENGINE_VERSION,
  computeBmi: A.computeBmi,
  bmiBand: A.bmiBand,
  computeBmr: A.computeBmr,
  analyze: A.analyze,
  feasibleGoals,
  generatePlan
};
