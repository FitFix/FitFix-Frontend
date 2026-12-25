// Body assessment & safety screening — pure functions, no I/O.
//
// Evidence used:
//  • BMI bands: Asian-Indian consensus (Misra et al. 2009, endorsed by ICMR):
//    normal 18.5–22.9, overweight 23–24.9, obese ≥25. WHO Asia-Pacific obese II ≥30.
//  • Central adiposity: waist-to-height ratio (NICE NG246): <0.5 healthy,
//    0.5–0.59 increased, ≥0.6 high risk. Waist ≥90 cm (men) / ≥80 cm (women)
//    is the South-Asian abdominal-obesity cut-off (IDF).
//  • BMR: Mifflin-St Jeor; Katch-McArdle when body-fat % is known.
//  • HRmax: Tanaka (208 − 0.7 × age).
//  • Pre-exercise screening: red-flag questions modelled on PAR-Q+.
//  • Activity: WHO 2020 guidelines (150–300 min moderate aerobic + 2 strength
//    days; older adults add balance work on 3+ days; 5–17 y average 60 min/day).

const { r1, clamp } = require('./util');

const LEVEL = { beginner: 1, intermediate: 2, advanced: 3 };
// Daily movement OUTSIDE planned workouts (planned exercise is added on top
// from the actual weekly plan, so it is never double-counted).
// Ranges follow FAO/WHO/UNU physical-activity levels for each lifestyle.
const LIFESTYLE_PAL = { sedentary: 1.35, light: 1.45, moderate: 1.6, active: 1.75, very_active: 1.95 };
const GOAL_TYPES = ['fat_loss', 'muscle_gain', 'recomp', 'strength', 'endurance', 'general_fitness'];
const CONDITIONS = ['hypertension', 'diabetes', 'heart', 'asthma', 'knee', 'back', 'shoulder', 'pcos', 'thyroid', 'cholesterol', 'kidney', 'osteoporosis', 'injury'];
const ALLERGENS = ['dairy', 'gluten', 'nuts', 'soy', 'egg', 'fish', 'shellfish'];
const SESSION_LENGTHS = [20, 30, 45, 60, 75, 90];
const INTENSITY_ORDER = { light: 0, moderate: 1, vigorous: 2 };
const INTENSITY_NAMES = ['light', 'moderate', 'vigorous'];

const pick = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

function normalizeProfile(raw = {}) {
  const p = raw || {};
  const gender = p.gender === 'female' ? 'female' : 'male';
  const age = clamp(Math.round(num(p.age) ?? 30), 14, 90);
  const heightCm = clamp(num(p.heightCm) ?? 170, 120, 230);
  const weightKg = clamp(num(p.weightKg) ?? 70, 30, 250);
  const waist = num(p.waistCm);
  const bf = num(p.bodyFatPct);
  const tw = num(p.targetWeightKg);
  const experienceLevel = pick(p.experienceLevel, Object.keys(LEVEL), 'beginner');
  const legacyGoal = p.goalType === 'maintain' ? 'general_fitness' : p.goalType;
  const sessionRaw = num(p.sessionMinutes) ?? (experienceLevel === 'beginner' ? 45 : 60);
  const sessionMinutes = SESSION_LENGTHS.reduce((best, s) => (Math.abs(s - sessionRaw) < Math.abs(best - sessionRaw) ? s : best), 45);
  const scr = p.screening || {};
  const pregnancy = gender === 'female' ? pick(p.pregnancy, ['none', 'pregnant', 'breastfeeding'], 'none') : 'none';

  return {
    gender, age, heightCm, weightKg,
    waistCm: waist && waist >= 40 && waist <= 200 ? waist : null,
    bodyFatPct: bf && bf >= 3 && bf <= 60 ? bf : null,
    targetWeightKg: tw && tw >= 30 && tw <= 250 ? tw : null,
    activityLevel: pick(p.activityLevel, Object.keys(LIFESTYLE_PAL), 'sedentary'),
    experienceLevel,
    level: LEVEL[experienceLevel],
    daysPerWeek: clamp(Math.round(num(p.daysPerWeek) ?? 3), 1, 7),
    sessionMinutes,
    equipment: pick(p.equipment, ['none', 'home', 'gym'], 'gym'),
    intensity: pick(p.intensity, INTENSITY_NAMES, 'moderate'),
    goal: pick(p.goal, GOAL_TYPES, pick(legacyGoal, GOAL_TYPES, null)),
    workoutTime: pick(p.workoutTime, ['morning', 'evening'], 'evening'),
    dietPreference: pick(p.dietPreference, ['veg', 'nonveg', 'vegan', 'egg', 'jain'], 'veg'),
    cuisine: pick(p.cuisine, ['mixed', 'north', 'south', 'west', 'east'], 'mixed'),
    mealsPerDay: clamp(Math.round(num(p.mealsPerDay) ?? 4), 3, 5),
    allergies: Array.isArray(p.allergies) ? [...new Set(p.allergies.filter((a) => ALLERGENS.includes(a)))] : [],
    allowSupplements: p.allowSupplements === true,
    conditions: Array.isArray(p.conditions) ? [...new Set(p.conditions.filter((c) => CONDITIONS.includes(c)))] : [],
    pregnancy,
    trimester: clamp(Math.round(num(p.trimester) ?? 2), 1, 3),
    screening: { chestPain: scr.chestPain === true, dizziness: scr.dizziness === true, doctorRestricted: scr.doctorRestricted === true },
    wantsTraining: p.wantsTraining !== false,
    wantsDiet: p.wantsDiet !== false
  };
}

// ---------------- metrics ----------------
const computeBmi = (weightKg, heightCm) => weightKg / ((heightCm / 100) ** 2);

function bmiBand(bmi) { // Asian-Indian cut-offs
  if (bmi < 18.5) return 'underweight';
  if (bmi < 23) return 'normal';
  if (bmi < 25) return 'overweight';
  return 'obese';
}

function computeBmr(gender, weightKg, heightCm, age, bodyFatPct = null) {
  if (bodyFatPct) return 370 + 21.6 * weightKg * (1 - bodyFatPct / 100); // Katch-McArdle
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return gender === 'male' ? base + 5 : base - 161; // Mifflin-St Jeor
}

function bodyMetrics(n) {
  const h2 = (n.heightCm / 100) ** 2;
  const bmi = computeBmi(n.weightKg, n.heightCm);
  // Waist is meaningless while pregnant (the bump), so it is ignored.
  const waist = n.pregnancy === 'pregnant' ? null : n.waistCm;
  const whtr = waist ? waist / n.heightCm : null;
  const bmr = computeBmr(n.gender, n.weightKg, n.heightCm, n.age, n.bodyFatPct);
  const pal = LIFESTYLE_PAL[n.activityLevel];
  const hrMax = Math.round(208 - 0.7 * n.age);
  return {
    bmi: r1(bmi),
    bmiRaw: bmi,
    bmiBand: bmiBand(bmi),
    bmiBandWho: bmi < 18.5 ? 'underweight' : bmi < 25 ? 'normal' : bmi < 30 ? 'overweight' : 'obese',
    healthyWeightKg: { min: r1(18.5 * h2), max: r1(22.9 * h2) },
    whtr: whtr ? Math.round(whtr * 100) / 100 : null,
    whtrBand: whtr == null ? null : whtr < 0.4 ? 'low' : whtr < 0.5 ? 'healthy' : whtr < 0.6 ? 'increased' : 'high',
    waistRisk: waist ? waist >= (n.gender === 'male' ? 90 : 80) : null,
    bmr: Math.round(bmr),
    bmrFormula: n.bodyFatPct ? 'Katch-McArdle (uses your body-fat %)' : 'Mifflin-St Jeor',
    lifestylePal: pal,
    lifestyleTdee: Math.round(bmr * pal),
    hrMax,
    hrZones: {
      zone2: [Math.round(hrMax * 0.6), Math.round(hrMax * 0.7)],
      tempo: [Math.round(hrMax * 0.75), Math.round(hrMax * 0.85)],
      interval: [Math.round(hrMax * 0.85), Math.round(hrMax * 0.92)]
    }
  };
}

// ---------------- body profile ----------------
const BODY_PROFILES = {
  underweight_severe: { label: 'Significantly underweight', strategy: 'Gain healthy weight — mostly muscle — with a calorie surplus and progressive strength training. Please see a doctor to rule out medical causes (thyroid, anaemia, digestion).' },
  underweight: { label: 'Underweight', strategy: 'Gain weight gradually with a small calorie surplus, high-quality protein and progressive strength training so most of it is muscle.' },
  lean: { label: 'Healthy weight', strategy: 'You can build muscle (small surplus), recompose at maintenance, or train for strength and stamina — all are a good fit.' },
  central: { label: 'Healthy BMI, extra fat around the waist', strategy: 'Your BMI is normal but your waist says fat is stored around the middle — common in South Asians and linked to diabetes & heart risk. Body recomposition (strength training + high protein at a small deficit) fits best.' },
  overweight: { label: 'Overweight (Asian cut-offs)', strategy: 'Steady fat loss of about 0.5–0.75% of body weight a week while strength training keeps your muscle.' },
  muscular: { label: 'Muscular build', strategy: 'Your BMI reads high but your waist/body-fat is healthy — the extra weight is likely muscle, so BMI overstates your fat. Train for muscle or strength; no aggressive diet needed.' },
  obese1: { label: 'Obesity (class I, Asian cut-offs)', strategy: 'Fat loss of about 0.75–1% of body weight a week, low-impact cardio and strength training. Even losing 5–10% brings big health gains.' },
  obese2: { label: 'Obesity (class II)', strategy: 'Fat loss of up to ~1 kg a week, joint-friendly (low-impact) training and daily walking. Losing the first 10% markedly lowers diabetes and BP risk.' },
  obese3: { label: 'Severe obesity', strategy: 'A medically supervised fat-loss plan is recommended. Start with walking, seated/standing strength work and steady calorie control.' }
};

function bodyProfile(n, m) {
  const male = n.gender === 'male';
  const bf = n.bodyFatPct;
  const highFat = bf != null ? bf >= (male ? 25 : 32) : null;
  const lowFat = bf != null ? bf < (male ? 18 : 25) : null;
  const centralFat = (m.whtr != null && m.whtr >= 0.5) || highFat === true;
  const leanSignals = (m.whtr != null && m.whtr < 0.5) || lowFat === true;
  const bmi = m.bmiRaw;
  if (bmi < 17) return 'underweight_severe';
  if (bmi < 18.5) return 'underweight';
  if (bmi < 23) return centralFat ? 'central' : 'lean';
  // Muscle, not fat, only when the waist is under the IDF South-Asian cut-off too.
  if (leanSignals && !centralFat && !m.waistRisk && (n.level >= 2 || lowFat === true) && bmi < 32) return 'muscular';
  if (bmi < 25) return 'overweight';
  if (bmi < 30) return 'obese1';
  if (bmi < 35) return 'obese2';
  return 'obese3';
}

// ---------------- safety screening ----------------
function screen(n, m, body) {
  const flags = [];
  const flag = (level, code, title, message) => flags.push({ level, code, title, message });
  const c = new Set(n.conditions);
  const s = n.screening;
  const pregnant = n.pregnancy === 'pregnant';
  const redFlag = s.chestPain || s.dizziness || s.doctorRestricted;
  const clearanceRequired = redFlag || c.has('heart');

  if (s.chestPain) flag('stop', 'chest_pain', 'See a doctor before training', 'You reported chest pain with activity. Get checked before exercising — until then your plan is limited to gentle walking and mobility.');
  if (s.dizziness) flag('stop', 'dizziness', 'Get dizziness checked first', 'Dizziness or fainting during activity needs a medical check. Your plan stays gentle until a doctor clears you.');
  if (s.doctorRestricted) flag('stop', 'doctor_restricted', 'Follow your doctor’s limits', 'Your doctor has asked you to exercise only under supervision. Share this plan with them — it is set to light intensity.');
  if (c.has('heart')) flag('stop', 'heart', 'Cardiac clearance needed', 'With a heart condition, get your cardiologist’s OK (ideally a supervised stress test) before moving past light intensity. No HIIT or heavy breath-holding lifts.');
  if (c.has('injury')) flag('warning', 'injury', 'Recent surgery or injury', 'Get your doctor/physio to clear the injured area first. Skip any exercise that loads it or causes pain.');
  if (pregnant) flag('warning', 'pregnancy', 'Pregnancy plan', `Get your obstetrician’s go-ahead. The plan keeps to moderate effort (you can talk while exercising)${n.trimester >= 2 ? ', avoids lying flat on your back' : ''}, skips jumping and breath-holding, and has no calorie deficit. Stop and call your doctor for bleeding, dizziness, chest pain, contractions, fluid leaking or calf pain.`);
  if (n.pregnancy === 'breastfeeding') flag('info', 'breastfeeding', 'Breastfeeding', 'Calories stay high enough to protect milk supply (never below 1800 kcal). Any weight loss is kept gentle.');
  if (c.has('kidney')) flag('warning', 'kidney', 'Kidney disease', 'Protein is capped at 0.8 g/kg and protein powders are excluded. Please have a nephrologist or renal dietitian review this plan — potassium and phosphorus may also need limits.');
  if (c.has('hypertension')) flag('caution', 'hypertension', 'High blood pressure', 'Keep breathing on every rep (exhale on effort), stay at moderate effort, and do aerobic exercise on most days — it lowers BP. If your resting BP is above 160/100, get medical clearance first.');
  if (c.has('diabetes')) flag('caution', 'diabetes', 'Diabetes', 'Check glucose before and after workouts if you use insulin or sulfonylureas and carry a fast sugar (glucose tablets). The plan never leaves more than 2 days without activity and uses low-GI carbs.');
  if (c.has('asthma')) flag('info', 'asthma', 'Asthma', 'Keep your reliever inhaler with you, warm up for 10 minutes and avoid very cold, dry air for hard intervals.');
  if (c.has('knee')) flag('info', 'knee', 'Knee-friendly plan', 'No jumping or running; deep loaded knee bending is limited. Mild discomfort (≤3/10) is OK — stop for sharp pain.');
  if (c.has('back')) flag('info', 'back', 'Back-friendly plan', 'No heavy spinal loading, sit-ups or twisting under load. Core work focuses on bracing (bird dog, side plank, dead bug).');
  if (c.has('shoulder')) flag('info', 'shoulder', 'Shoulder-friendly plan', 'No dips or heavy overhead pressing; rows and face pulls are emphasised to balance the shoulder.');
  if (c.has('osteoporosis')) flag('caution', 'osteoporosis', 'Bone-safe plan', 'No loaded forward bending or twisting (sit-ups, crunches, Russian twists) and no jumping. Strength and balance training are included because they protect bone.');
  if (c.has('pcos')) flag('info', 'pcos', 'PCOS', 'Strength training plus low-GI, higher-protein meals improve insulin sensitivity — both are built into the plan.');
  if (c.has('thyroid')) flag('info', 'thyroid', 'Thyroid', 'Take levothyroxine on an empty stomach 30–60 min before breakfast; keep soy, calcium and iron 4 h away from it.');
  if (c.has('cholesterol')) flag('info', 'cholesterol', 'High cholesterol', 'Meals limit ghee, coconut and red meat and add oats, dal and fibre. Aerobic exercise most days helps raise HDL.');

  if (body === 'underweight_severe') flag('warning', 'very_underweight', 'Significantly underweight', 'BMI below 17 can signal a medical or nutrition problem. Please see a doctor; the plan only allows weight gain.');
  else if (body === 'underweight') flag('caution', 'underweight', 'Underweight', 'Weight loss is not offered — the plan focuses on gaining healthy weight.');
  if (body === 'obese3') flag('warning', 'severe_obesity', 'Medical supervision recommended', 'At BMI 35+, please involve a doctor. The plan is low-impact (no jumping or running) with plenty of seated and standing exercises.');
  else if (m.bmiRaw >= 30) flag('caution', 'obesity_impact', 'Joint-friendly training', 'Running and jumping are left out until your weight comes down — cycling, walking and the cross-trainer give the same benefit with less joint load.');
  if (m.whtrBand === 'high') flag('warning', 'whtr_high', 'High waist-to-height ratio', `Your waist is ${Math.round(m.whtr * 100)}% of your height (healthy is under 50%). This raises diabetes and heart risk — consider getting fasting glucose, HbA1c, lipids and BP checked.`);
  else if (m.whtrBand === 'increased') flag('caution', 'whtr_increased', 'Waist above the healthy range', `Your waist is ${Math.round(m.whtr * 100)}% of your height — keep it under 50% by reducing body fat.`);
  else if (m.waistRisk) flag('caution', 'waist', 'Waist above the South-Asian cut-off', `A waist of ${n.waistCm} cm is at or above ${n.gender === 'male' ? 90 : 80} cm — the level linked to higher metabolic risk.`);
  if (n.age < 18) flag('info', 'teen', 'Teen plan', 'For 14–17 year olds, BMI-for-age charts are more accurate than adult BMI. No crash diets: calorie changes are kept small, the focus is technique, and aim for 60 minutes of activity a day.');
  if (n.age >= 65) flag('info', 'older', 'Strength & balance for healthy ageing', 'Balance exercises are added to 3+ days a week (WHO) to prevent falls, and protein is set to at least 1.2 g/kg to protect muscle.');

  return {
    flags,
    clearanceRequired,
    ctx: {
      clearance: clearanceRequired,
      redFlag,
      pregnant,
      pregnantLate: pregnant && n.trimester >= 2,
      breastfeeding: n.pregnancy === 'breastfeeding',
      knee: c.has('knee'),
      back: c.has('back'),
      shoulder: c.has('shoulder'),
      hypertension: c.has('hypertension'),
      heart: c.has('heart'),
      diabetes: c.has('diabetes'),
      asthma: c.has('asthma'),
      osteoporosis: c.has('osteoporosis'),
      kidney: c.has('kidney'),
      pcos: c.has('pcos'),
      cholesterol: c.has('cholesterol'),
      thyroid: c.has('thyroid'),
      injury: c.has('injury'),
      teen: n.age < 18,
      older: n.age >= 65,
      veryOld: n.age >= 75,
      severeObese: m.bmiRaw >= 35,
      // No running/jumping for: BMI ≥ 30, knee pain, pregnancy, osteoporosis,
      // clearance cases and older adults who aren't already advanced.
      noHighImpact: m.bmiRaw >= 30 || c.has('knee') || pregnant || c.has('osteoporosis') || clearanceRequired ||
        (n.age >= 65 && n.level < 3) || (n.level === 1 && m.bmiRaw >= 27.5)
    }
  };
}

// ---------------- intensity ----------------
function resolveIntensity(n, m, safety) {
  const x = safety.ctx;
  const caps = [];
  const cap = (level, reason) => caps.push({ level, reason });
  if (x.clearance) cap('light', 'until a doctor clears you');
  if (x.injury) cap('moderate', 'while you recover from your injury');
  if (x.pregnant) cap('moderate', 'during pregnancy (you should be able to talk while exercising)');
  if (x.hypertension) cap('moderate', 'with high blood pressure');
  if (x.diabetes && n.level === 1) cap('moderate', 'while you learn how your glucose responds to training');
  if (x.severeObese) cap('moderate', 'to protect your joints and heart at BMI 35+');
  else if (m.bmiRaw >= 30 && n.level === 1) cap('moderate', 'while your fitness and joints adapt');
  if (x.veryOld) cap('moderate', 'at 75+');
  else if (x.older && n.level === 1) cap('moderate', 'while you build a base at 65+');
  if (x.osteoporosis) cap('moderate', 'with osteoporosis');

  const requested = n.intensity;
  let allowed = requested;
  let reason = null;
  for (const c of caps) {
    if (INTENSITY_ORDER[c.level] < INTENSITY_ORDER[allowed]) { allowed = c.level; reason = c.reason; }
  }
  let note = null;
  if (allowed !== requested) note = `You asked for ${requested} training — we set it to ${allowed} ${reason}.`;
  else if (requested === 'vigorous' && n.level === 1) note = 'Vigorous is fine, but as a beginner the first 2 weeks run one notch easier while you learn the movements.';
  else if (requested === 'light' && ['muscle_gain', 'strength', 'recomp'].includes(n.goal)) note = 'Muscle and strength need challenging sets — light effort will still help, but progress will be slower. You can switch to moderate any time.';
  return { requested, allowed, adjusted: allowed !== requested, note, rank: INTENSITY_ORDER[allowed] };
}

// ---------------- days per week ----------------
function resolveDays(n, safety) {
  const notes = [];
  const d = n.daysPerWeek;
  if (d === 1) notes.push('One session a week is a start, but it is below the WHO minimum of 2 strength days — the plan adds daily walks to close the gap.');
  if (d === 7) notes.push('Training 7 days: one day is active recovery (mobility + an easy walk) so your body can repair.');
  if (d >= 6 && n.level === 1) notes.push('As a beginner, 6–7 days is a lot — strength is capped at 4 sessions and the rest are cardio or mobility days.');
  if (safety.ctx.diabetes) notes.push('With diabetes, no more than 2 days in a row go without activity, so short walks are scheduled on some rest days.');
  return { days: d, notes };
}

function analyze(rawProfile) {
  const n = normalizeProfile(rawProfile);
  const m = bodyMetrics(n);
  const body = bodyProfile(n, m);
  const safety = screen(n, m, body);
  const intensity = resolveIntensity(n, m, safety);
  const schedule = resolveDays(n, safety);
  if (intensity.note) safety.flags.push({ level: intensity.adjusted ? 'caution' : 'info', code: 'intensity', title: 'Training intensity', message: intensity.note });
  for (const msg of schedule.notes) safety.flags.push({ level: 'info', code: 'days', title: 'Weekly schedule', message: msg });
  // Pregnancy: current BMI includes the baby, so no BMI-based body type is shown —
  // weight gain is judged against pre-pregnancy BMI by the obstetrician.
  const bodyInfo = n.pregnancy === 'pregnant'
    ? { id: 'pregnancy', label: `Pregnancy — trimester ${n.trimester}`, strategy: `No dieting: ${n.trimester >= 2 ? 'eat about 350 kcal more a day than before pregnancy' : 'no extra calories are needed in the first trimester'} (ICMR-NIN), focus on protein, iron, folate and calcium, and stay active about 150 minutes a week at a talking pace (ACOG) unless your obstetrician advises otherwise. BMI and waist aren’t used during pregnancy — your doctor tracks weight gain against your pre-pregnancy BMI.` }
    : { id: body, ...BODY_PROFILES[body] };
  return { n, m, body, bodyInfo, safety, intensity, schedule };
}

module.exports = {
  LEVEL, LIFESTYLE_PAL, GOAL_TYPES, CONDITIONS, ALLERGENS, BODY_PROFILES,
  normalizeProfile, computeBmi, bmiBand, computeBmr, bodyMetrics, bodyProfile, screen, resolveIntensity, analyze
};
