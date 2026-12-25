#!/usr/bin/env node
// Permutation test for the plan engine: runs thousands of body-type × goal ×
// schedule × diet × health combinations through feasibleGoals + generatePlan
// for every goal card and checks safety, diet-compliance, nutrition-accuracy
// and training rules. Exit code 1 on any hard failure.
//
//   npm run test:plan            (default 2500 sampled combos + full core grid)
//   node scripts/test-plan-engine.js 6000

const engine = require('../services/planEngine');
const { FOODS, DIET_ALLOWS } = require('../data/foods');
const { EXERCISES, CARDIO } = require('../data/exerciseLibrary');
const { eligible, EQUIP_SETS } = require('../services/plan/training');

const CAMERA_IDS = new Set(['bicep_curl', 'squat', 'pushup', 'lunge', 'plank', 'situp', 'shoulder_press', 'deadlift', 'pullup', 'lateral_raise']);
const EX = new Map(EXERCISES.map((e) => [e.id, e]));
const CA = new Map(CARDIO.map((c) => [c.id, c]));

// ---------- deterministic RNG ----------
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(Number(process.env.PLAN_SEED) || 20261224); // PLAN_SEED=n for another sample
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;

// ---------- dimensions ----------
// Body shapes as target BMI + waist-to-height ratio (null = waist not given).
const BODIES = [
  { id: 'severe_under', bmi: 16.2, whtr: 0.40 },
  { id: 'under', bmi: 17.9, whtr: 0.42 },
  { id: 'lean', bmi: 19.5, whtr: 0.43 },
  { id: 'normal', bmi: 21.5, whtr: 0.46 },
  { id: 'normal_central', bmi: 22.4, whtr: 0.55 },
  { id: 'overweight', bmi: 24.0, whtr: 0.52 },
  { id: 'muscular', bmi: 26.5, whtr: 0.45 },
  { id: 'obese1', bmi: 28.0, whtr: 0.58 },
  { id: 'obese2', bmi: 32.5, whtr: 0.62 },
  { id: 'obese3', bmi: 39.0, whtr: 0.70 },
  { id: 'no_waist', bmi: 26.0, whtr: null }
];
const GOALS = ['fat_loss', 'muscle_gain', 'recomp', 'strength', 'endurance', 'general_fitness'];
const LEVELS = ['beginner', 'intermediate', 'advanced'];
const EQUIP = ['none', 'home', 'gym'];
const DIETS = ['veg', 'nonveg', 'vegan', 'egg', 'jain'];
const INTENS = ['light', 'moderate', 'vigorous'];
const ACTIVITY = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
const AGES = [14, 16, 19, 25, 32, 41, 52, 60, 67, 74, 82];
const SESSIONS = [20, 30, 45, 60, 75, 90];
const CONDITIONS = ['hypertension', 'diabetes', 'heart', 'asthma', 'knee', 'back', 'shoulder', 'pcos', 'thyroid', 'cholesterol', 'kidney', 'osteoporosis', 'injury'];
const ALLERGENS = ['dairy', 'gluten', 'nuts', 'soy', 'egg', 'fish', 'shellfish'];

function makeProfile(o = {}) {
  const gender = o.gender || pick(['male', 'female']);
  const body = o.body || pick(BODIES);
  const heightCm = o.heightCm || Math.round(gender === 'male' ? 160 + rnd() * 30 : 148 + rnd() * 26);
  const weightKg = Math.round(body.bmi * (heightCm / 100) ** 2 * 10) / 10;
  const p = {
    gender, age: o.age ?? pick(AGES), heightCm, weightKg,
    waistCm: body.whtr ? Math.round(body.whtr * heightCm) : undefined,
    activityLevel: o.activityLevel || pick(ACTIVITY),
    experienceLevel: o.experienceLevel || pick(LEVELS),
    daysPerWeek: o.daysPerWeek ?? 1 + Math.floor(rnd() * 7),
    sessionMinutes: o.sessionMinutes ?? pick(SESSIONS),
    equipment: o.equipment || pick(EQUIP),
    intensity: o.intensity || pick(INTENS),
    goal: o.goal || pick(GOALS),
    workoutTime: pick(['morning', 'evening']),
    dietPreference: o.dietPreference || pick(DIETS),
    cuisine: pick(['mixed', 'north', 'south', 'west', 'east']),
    mealsPerDay: o.mealsPerDay ?? 3 + Math.floor(rnd() * 3),
    allowSupplements: chance(0.3),
    conditions: o.conditions || (chance(0.45) ? [...new Set([pick(CONDITIONS), ...(chance(0.3) ? [pick(CONDITIONS)] : [])])] : []),
    allergies: o.allergies || (chance(0.3) ? [pick(ALLERGENS)] : []),
    screening: o.screening || (chance(0.04) ? { chestPain: true } : {}),
    targetWeightKg: chance(0.15) ? Math.round(weightKg * (0.85 + rnd() * 0.3)) : undefined
  };
  if (gender === 'female' && p.age >= 18 && p.age <= 45) {
    p.pregnancy = o.pregnancy || (chance(0.12) ? pick(['pregnant', 'breastfeeding']) : 'none');
    p.trimester = 1 + Math.floor(rnd() * 3);
  }
  if (o.pregnancy) p.pregnancy = o.pregnancy;
  p._body = body.id;
  return p;
}

// ---------- checks ----------
const failures = new Map();
const warnings = new Map();
let checksRun = 0;
function record(map, code, msg, profile) {
  if (!map.has(code)) map.set(code, { count: 0, examples: [] });
  const r = map.get(code);
  r.count++;
  if (r.examples.length < 3) r.examples.push({ msg, profile: summarize(profile), raw: profile });
}
const fail = (code, msg, p) => record(failures, code, msg, p);
const warn = (code, msg, p) => record(warnings, code, msg, p);
const summarize = (p) => `${p.gender} ${p.age}y ${p.heightCm}cm ${p.weightKg}kg (${p._body}) ${p.experienceLevel} ${p.goal} ${p.daysPerWeek}d×${p.sessionMinutes}m ${p.equipment} ${p.intensity} ${p.dietPreference}${p.conditions.length ? ' [' + p.conditions.join(',') + ']' : ''}${p.allergies.length ? ' allergy:' + p.allergies.join(',') : ''}${p.pregnancy && p.pregnancy !== 'none' ? ' ' + p.pregnancy + ' T' + p.trimester : ''}${p.screening.chestPain ? ' PAR-Q' : ''}`;

function finiteScan(obj, path = '') {
  if (typeof obj === 'number' && !Number.isFinite(obj)) return path;
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const bad = finiteScan(v, `${path}.${k}`);
      if (bad) return bad;
    }
  }
  return null;
}

const accuracy = { kcal: [], protein: [], satFat: [] };
const goalMatrix = new Map(); // body → requested goal → resulting card

function checkGoals(fg, a, p) {
  const n = a.n;
  const x = a.safety.ctx;
  const floor = n.gender === 'male' ? 1500 : 1200;
  if (!fg.goals.length) fail('no_goals', 'no goal cards', p);
  if (fg.goals.filter((g) => g.recommended).length !== 1) fail('recommended_count', `${fg.goals.filter((g) => g.recommended).length} recommended cards`, p);
  const ids = fg.goals.map((g) => g.id);
  if (new Set(ids).size !== ids.length) fail('dup_cards', ids.join(','), p);
  // Breastfeeding + asked for fat loss with BMI ≥ 23 → the gentle-loss card leads.
  if (x.breastfeeding && n.goal === 'fat_loss' && a.m.bmiRaw >= 23) {
    const r = fg.goals.find((g) => g.recommended);
    if (!r || r.type !== 'fat_loss') fail('lactation_rec', `${r && r.id} recommended for a fat-loss request at BMI ${a.m.bmi}`, p);
  }
  for (const g of fg.goals) {
    checksRun++;
    if (a.m.bmiRaw < 18.5 && g.type === 'fat_loss') fail('underweight_fat_loss', `${g.id} offered at BMI ${a.m.bmi}`, p);
    if (/^obese/.test(a.body) && g.type === 'muscle_gain') fail('obese_bulk', `${g.id} at BMI ${a.m.bmi}`, p);
    if (x.pregnant && (g.type !== 'maintain' || g.dailyCalories < g.maintenanceCalories - 10)) fail('pregnancy_deficit', `${g.id} ${g.dailyCalories}/${g.maintenanceCalories}`, p);
    if (x.teen && g.dailyCalories < 0.9 * g.maintenanceCalories - 15) fail('teen_deficit', `${g.dailyCalories} vs maint ${g.maintenanceCalories}`, p);
    if (g.dailyCalories < floor) fail('below_floor', `${g.id} ${g.dailyCalories} < ${floor}`, p);
    if (x.breastfeeding && g.dailyCalories < 1800) fail('lactation_floor', `${g.id} ${g.dailyCalories}`, p);
    // Milk costs ~600 kcal/day (ICMR-NIN): no card may undercut lactating needs by more than ~500 kcal.
    if (x.breastfeeding && g.dailyCalories < a.m.lifestyleTdee + 100) fail('lactation_deficit', `${g.id} ${g.dailyCalories} vs needs ≥ ${a.m.lifestyleTdee + 600}`, p);
    if (g.type === 'fat_loss' && (g.weeklyRateKg > 1.0 || g.weeklyRateKg > 0.011 * n.weightKg + 0.05)) fail('loss_too_fast', `${g.weeklyRateKg} kg/wk at ${n.weightKg} kg`, p);
    if (g.type === 'fat_loss' && g.dailyCalories < 0.68 * g.maintenanceCalories) fail('deficit_too_deep', `${g.dailyCalories}/${g.maintenanceCalories}`, p);
    if (g.type === 'muscle_gain' && g.dailyCalories > g.maintenanceCalories + 620) fail('surplus_too_big', `+${g.dailyCalories - g.maintenanceCalories}`, p);
    if (g.macros.protein > 2.5 * n.weightKg) fail('protein_too_high', `${g.macros.protein} g`, p);
    if (g.macros.protein * 4 > 0.36 * g.dailyCalories) fail('protein_pct', `${g.macros.protein} g of ${g.dailyCalories}`, p);
    if (g.macros.fat * 9 < 0.15 * g.dailyCalories) fail('fat_too_low', `${g.macros.fat} g of ${g.dailyCalories}`, p);
    if (g.macros.carbs < 50) fail('carbs_too_low', `${g.macros.carbs} g`, p);
    if (!g.label || !g.note) fail('card_text', g.id, p);
    if (g.status !== 'ok' && !g.reason) fail('adjusted_without_reason', g.id, p);
  }
  const first = fg.goals[0];
  const key = `${p._body}`;
  if (!goalMatrix.has(key)) goalMatrix.set(key, new Map());
  const row = goalMatrix.get(key);
  if (!x.pregnant && !x.breastfeeding && !x.teen) {
    const cell = row.get(n.goal) || new Map();
    const label = `${first.type}${first.variant && !['standard', 'maintenance'].includes(first.variant) ? ':' + first.variant : ''}${first.status !== 'ok' ? ' (' + first.status + ')' : ''}`;
    cell.set(label, (cell.get(label) || 0) + 1);
    row.set(n.goal, cell);
  }
}

function checkPlan(plan, a, p, goal) {
  const n = a.n;
  const x = a.safety.ctx;
  const bad = finiteScan(plan);
  if (bad) fail('non_finite', bad, p);
  // ---- nutrition
  const nut = plan.nutrition;
  const floor = Math.max(n.gender === 'male' ? 1500 : 1200, x.breastfeeding ? 1800 : 0);
  for (const d of nut.days) if (d.kcal < floor) fail('day_below_floor', `${d.kcal} < ${floor}`, p);
  if (x.kidney && nut.protein.perKgRef > 0.81) fail('kidney_protein', `${nut.protein.perKgRef} g/kg`, p);
  if (x.older && !x.kidney && nut.protein.perKgRef < 1.19 && n.wantsTraining) fail('older_protein', `${nut.protein.perKgRef} g/kg`, p);
  // ---- diet chart
  const allows = DIET_ALLOWS[n.dietPreference];
  const dairyFree = n.dietPreference === 'vegan' || n.allergies.includes('dairy');
  const lowGI = x.diabetes || x.pcos;
  for (const d of plan.dietPlan) {
    checksRun++;
    const errK = (d.totals.kcal - d.target.kcal) / d.target.kcal;
    accuracy.kcal.push(errK);
    if (!x.kidney) accuracy.protein.push(d.totals.protein / d.target.protein);
    // ICMR-NIN: saturated fat < 10% of energy (< 7% with high cholesterol).
    accuracy.satFat.push(d.totals.satFat / d.target.satFatMax);
    if (d.totals.satFat > 1.2 * d.target.satFatMax) warn('diet_satfat_high', `${d.day} ${d.totals.satFat} g vs ≤${d.target.satFatMax} g`, p);
    if (Math.abs(errK) > 0.15) fail('diet_kcal_off', `${d.day} ${d.totals.kcal} vs ${d.target.kcal}`, p);
    else if (Math.abs(errK) > 0.08) warn('diet_kcal_8pct', `${d.day} ${d.totals.kcal} vs ${d.target.kcal}`, p);
    if (!x.kidney && d.totals.protein < 0.8 * d.target.protein) warn('diet_protein_low', `${d.day} ${d.totals.protein} vs ${d.target.protein}`, p);
    // Kidney: 0.8 g/kg is a ceiling, but everyday Indian staples alone carry
    // ~10–14% of energy as protein (more with low-GI millets/brown rice), so
    // the chart must sit at that practical minimum and never add protein.
    if (x.kidney && d.totals.protein > Math.max(1.15 * d.target.protein, (0.14 * d.totals.kcal) / 4)) fail('kidney_protein_diet', `${d.totals.protein} g vs limit ${d.target.protein} g at ${d.totals.kcal} kcal`, p);
    if (x.kidney && d.meals.some((m) => m.tags.includes('protein'))) fail('kidney_protein_addon', d.meals.map((m) => m.name).join(' | '), p);
    if (d.meals.length < 3) fail('few_meals', `${d.meals.length}`, p);
    const names = d.meals.map((m) => m.name);
    if (new Set(names).size !== names.length) fail('dish_repeat_day', names.join(' | '), p);
    for (const m of d.meals) {
      if (!m.items.length) fail('empty_meal', m.name, p);
      for (const it of m.items) {
        const f = FOODS[it.food];
        if (!f) { fail('unknown_food', it.food, p); continue; }
        if (!allows.includes(f.diet)) fail('diet_violation', `${n.dietPreference}: ${f.name} in ${m.name}`, p);
        if (dairyFree && f.al.includes('dairy')) fail('dairy_violation', `${f.name} in ${m.name}`, p);
        for (const al of n.allergies) if (f.al.includes(al)) fail('allergen_violation', `${al}: ${f.name} in ${m.name}`, p);
        if (n.dietPreference === 'jain' && f.root) fail('jain_violation', `${f.name} in ${m.name}`, p);
        if (lowGI && f.gi === 'high') fail('low_gi_violation', `${f.name} in ${m.name}`, p);
        if (f.supp && (!n.allowSupplements || x.kidney || x.pregnant || x.teen)) fail('supplement_violation', `${f.name}`, p);
        const maxQ = f.max * (['P'].includes(f.role) ? 1 : Math.max(1, d.target.kcal / 3200));
        if (it.qty < f.min - 1e-9 || it.qty > maxQ + 1e-9) fail('portion_bounds', `${f.name} ${it.qty}`, p);
        if (dairyFree && /\b(curd|raita|paneer|ghee|milk\b(?! \(soy))/i.test(m.name) && !/soy milk|hung curd bowl/i.test(m.name)) warn('dish_name_dairy', m.name, p);
      }
    }
  }
  // ---- training
  if (!n.wantsTraining) return;
  const wp = plan.workoutPlan;
  if (wp.length !== 7) fail('week_length', `${wp.length}`, p);
  const active = wp.filter((d) => d.kind !== 'rest' && !d.optional).length;
  if (active !== n.daysPerWeek) fail('days_mismatch', `${active} active vs ${n.daysPerWeek} requested`, p);
  if (x.diabetes) {
    for (let s = 0; s < 7; s++) {
      if ([0, 1, 2].every((k) => wp[(s + k) % 7].kind === 'rest')) { fail('diabetes_3_rest_days', wp.map((d) => d.type).join(','), p); break; }
    }
  }
  const order = { light: 0, moderate: 1, vigorous: 2 };
  if (order[plan.assessment.intensity.allowed] > order[n.intensity]) fail('intensity_raised', plan.assessment.intensity.allowed, p);
  if (x.clearance && plan.assessment.intensity.allowed !== 'light') fail('clearance_intensity', plan.assessment.intensity.allowed, p);
  const avail = EQUIP_SETS[n.equipment];
  for (const d of wp) {
    checksRun++;
    if (d.kind === 'rest') continue;
    if (d.durationMin > n.sessionMinutes + 6 && !(d.session === 'CARDIO_LONG' && n.sessionMinutes < 30)) warn('session_over_time', `${d.day} ${d.type} ${d.durationMin} > ${n.sessionMinutes}`, p);
    if (d.durationMin > n.sessionMinutes + 15) fail('session_way_over', `${d.day} ${d.type} ${d.durationMin} > ${n.sessionMinutes}`, p);
    const strengthEx = d.exercises.filter((e) => e.kind === 'strength' && !['mobility', 'balance', 'pelvic'].includes(e.pattern));
    if (d.kind === 'strength' && strengthEx.length < 3) fail('thin_strength_day', `${d.day} ${d.type}: ${d.exercises.map((e) => e.name).join(', ')}`, p);
    if (!d.exercises.length) fail('empty_day', `${d.day} ${d.type}`, p);
    const ids = d.exercises.map((e) => e.exerciseId);
    if (new Set(ids).size !== ids.length && d.kind !== 'mobility') warn('exercise_repeat_day', `${d.day} ${ids.join(',')}`, p);
    for (const e of d.exercises) {
      if (e.hasPose && !CAMERA_IDS.has(e.exerciseId)) fail('haspose_bad', e.exerciseId, p);
      if (!(e.sets >= 1) || !e.reps) fail('bad_prescription', `${e.name} ${e.sets}x${e.reps}`, p);
      if (e.kind === 'cardio') {
        const c = CA.get(e.exerciseId);
        if (!c) { fail('unknown_cardio', e.exerciseId, p); continue; }
        if (!c.equip.every((q) => avail.has(q))) fail('cardio_equipment', `${c.name} with ${n.equipment}`, p);
        if (x.noHighImpact && c.impact === 'high') fail('cardio_impact', `${c.name}`, p);
        continue;
      }
      const ex = EX.get(e.exerciseId);
      if (!ex) { fail('unknown_exercise', e.exerciseId, p); continue; }
      if (!eligible(ex, a, avail)) fail('ineligible_exercise', `${ex.name} (${ex.id}) on ${d.type}`, p);
      if (x.pregnantLate && ['supine', 'prone', 'reclined', 'inverted', 'hanging'].includes(ex.pos)) fail('pregnancy_position', ex.name, p);
      if ((x.hypertension || x.heart) && /RPE 9|9–10|@9/.test(e.rpe)) fail('bp_rpe', `${ex.name} ${e.rpe}`, p);
    }
  }
  const s = plan.trainingSummary;
  if (!x.clearance && !x.pregnant && n.daysPerWeek >= 2 && s.strengthDays < 2 && goal.type !== 'endurance') warn('who_strength_days', `${s.strengthDays}`, p);
  if (!x.clearance && a.m.bmiRaw >= 18.5 && ['fat_loss', 'endurance', 'general_fitness'].includes(goal.type) && !s.meetsWhoAerobicWithWalks) warn('who_aerobic_unreachable', `${s.aerobicEquivalent} min + walks`, p);
}

const TRACE = process.env.PLAN_TRACE; // debug: last profile written here before each run
function runProfile(p, deep = true) {
  if (TRACE) require('fs').writeFileSync(TRACE, JSON.stringify(p));
  let fg;
  try {
    fg = engine.feasibleGoals(p);
  } catch (err) {
    fail('throw_feasible', err.stack.split('\n').slice(0, 3).join(' | '), p);
    return;
  }
  const a = engine.analyze(p);
  checkGoals(fg, a, p);
  const cards = deep ? fg.goals : [fg.goals.find((g) => g.recommended)];
  for (const g of cards) {
    let plan;
    try {
      plan = engine.generatePlan(p, g);
    } catch (err) {
      fail('throw_generate', `${g.id}: ${err.stack.split('\n').slice(0, 3).join(' | ')}`, p);
      continue;
    }
    if (plan.goal.id !== g.id) fail('goal_mismatch', `${plan.goal.id} vs ${g.id}`, p);
    if (plan.goal.dailyCalories !== g.dailyCalories) fail('card_plan_kcal_mismatch', `${plan.goal.dailyCalories} vs ${g.dailyCalories}`, p);
    checkPlan(plan, a, p, g);
  }
}

// ---------- run ----------
const N = Number(process.argv[2]) || 2500;
const t0 = Date.now();
let profiles = 0;

// 1) Core grid: every body shape × every goal × every day count × both genders.
for (const body of BODIES) {
  for (const goal of GOALS) {
    for (let days = 1; days <= 7; days++) {
      for (const gender of ['male', 'female']) {
        runProfile(makeProfile({ body, goal, daysPerWeek: days, gender, age: pick([19, 25, 32, 41, 52]), pregnancy: 'none', screening: {} }), false);
        profiles++;
      }
    }
  }
}
// 2) Diet grid: every diet × allergy × condition that touches food.
for (const diet of DIETS) {
  for (const allergy of [null, ...ALLERGENS]) {
    for (const cond of [null, 'diabetes', 'cholesterol', 'kidney', 'hypertension', 'pcos']) {
      runProfile(makeProfile({ dietPreference: diet, allergies: allergy ? [allergy] : [], conditions: cond ? [cond] : [] }), false);
      profiles++;
    }
  }
}
// 3) Special populations.
for (const pregnancy of ['pregnant', 'breastfeeding']) {
  for (let i = 0; i < 60; i++) { runProfile(makeProfile({ gender: 'female', age: 22 + (i % 20), pregnancy })); profiles++; }
}
for (const age of [14, 15, 16, 17, 70, 76, 85]) {
  for (let i = 0; i < 25; i++) { runProfile(makeProfile({ age })); profiles++; }
}
for (let i = 0; i < 60; i++) { runProfile(makeProfile({ screening: { chestPain: i % 2 === 0, dizziness: i % 3 === 0, doctorRestricted: i % 2 === 1 } })); profiles++; }
// 4) Random sample across everything, every goal card generated.
for (let i = 0; i < N; i++) { runProfile(makeProfile()); profiles++; }
// 5) Determinism.
for (let i = 0; i < 40; i++) {
  const p = makeProfile();
  const one = JSON.stringify(engine.generatePlan(p));
  const two = JSON.stringify(engine.generatePlan(JSON.parse(JSON.stringify(p))));
  if (one !== two) fail('nondeterministic', 'two runs differ', p);
}

// ---------- report ----------
const secs = ((Date.now() - t0) / 1000).toFixed(1);
const pct = (arr, q) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const within = (arr, lim) => Math.round((arr.filter((v) => Math.abs(v) <= lim).length / arr.length) * 1000) / 10;
console.log(`\nFitFix plan engine v${engine.ENGINE_VERSION} — ${profiles} profiles, ${checksRun} card/day checks in ${secs}s\n`);
console.log('Diet chart accuracy (planned day vs target):');
console.log(`  calories within ±3%: ${within(accuracy.kcal, 0.03)}%   ±5%: ${within(accuracy.kcal, 0.05)}%   ±8%: ${within(accuracy.kcal, 0.08)}%   (p5 ${(pct(accuracy.kcal, 0.05) * 100).toFixed(1)}%, p95 ${(pct(accuracy.kcal, 0.95) * 100).toFixed(1)}%)`);
console.log(`  protein ≥90% of target: ${Math.round((accuracy.protein.filter((v) => v >= 0.9).length / accuracy.protein.length) * 1000) / 10}%   median ${Math.round(pct(accuracy.protein, 0.5) * 100)}%`);
console.log(`  saturated fat within ICMR limit: ${Math.round((accuracy.satFat.filter((v) => v <= 1).length / accuracy.satFat.length) * 1000) / 10}%   ≤110%: ${Math.round((accuracy.satFat.filter((v) => v <= 1.1).length / accuracy.satFat.length) * 1000) / 10}%\n`);

console.log('Goal compatibility (requested goal → first card shown, adults, not pregnant):');
const goalsShort = { fat_loss: 'fat_loss', muscle_gain: 'muscle', recomp: 'recomp', strength: 'strength', endurance: 'endur.', general_fitness: 'general' };
for (const [body, row] of goalMatrix) {
  const cells = GOALS.map((g) => {
    const cell = row.get(g);
    if (!cell) return `${goalsShort[g]}→?`;
    const top = [...cell.entries()].sort((x, y) => y[1] - x[1])[0][0];
    return `${goalsShort[g]}→${top}`;
  });
  console.log(`  ${body.padEnd(15)} ${cells.join('  ')}`);
}

const show = (title, map) => {
  console.log(`\n${title}: ${map.size ? '' : 'none'}`);
  for (const [code, r] of [...map.entries()].sort((x, y) => y[1].count - x[1].count)) {
    console.log(`  ${code} × ${r.count}`);
    for (const ex of r.examples) console.log(`      ${ex.msg}\n        ↳ ${ex.profile}`);
  }
};
show('Warnings (soft)', warnings);
show('FAILURES', failures);
if (failures.size && process.env.PLAN_DUMP) for (const [code, r] of failures) for (const ex of r.examples) console.log(`\n${code}:\n${JSON.stringify(ex.raw)}`);
console.log(failures.size ? `\n✗ ${[...failures.values()].reduce((s, r) => s + r.count, 0)} failures` : '\n✓ all hard checks passed');
process.exit(failures.size ? 1 : 0);
