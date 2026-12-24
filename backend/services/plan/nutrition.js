// Goal compatibility, energy and macro targets — pure, deterministic.
//
// Evidence used:
//  • Energy: Mifflin-St Jeor BMR × lifestyle PAL (FAO/WHO/UNU) + the planned
//    workouts' net MET cost (Compendium), so exercise is never double-counted.
//  • Fat loss: ~0.5–1% body weight a week (slower when lean — preserves lean
//    mass, ISSN diets & body-composition stand 2017); deficit ≤25–30% of TDEE;
//    floors 1200 kcal (women) / 1500 kcal (men), not below BMR under BMI 30.
//  • Muscle gain: ~1–1.5% / 0.5–1% / ≤0.5% body weight a month for beginner /
//    intermediate / advanced lifters, from a 5–10% surplus.
//  • Protein: ISSN 2017 — 1.4–2.0 g/kg for exercisers, up to ~2.2+ in a
//    deficit; Morton 2018 — gains plateau ~1.6 g/kg; ≥1.2 g/kg over 65
//    (PROT-AGE); ICMR-NIN 2020 RDA 0.83 g/kg as the floor; IOM pregnancy
//    1.1 g/kg, lactation 1.3 g/kg; ≤0.8 g/kg with kidney disease.
//    Dosed on an adjusted weight above BMI 25 so fat mass doesn’t inflate it.
//  • Fat ≤30% of energy, saturated fat <10%, added sugar <5%, salt <5 g
//    (ICMR-NIN Dietary Guidelines for Indians 2024).
//  • Pregnancy +350 kcal (2nd–3rd trimester), lactation +600 kcal (ICMR-NIN).

const { r1, clamp, roundTo, sum } = require('./util');

const KCAL_PER_KG = 7700;
const LOSS_RATE = { lean: 0.005, central: 0.005, muscular: 0.005, overweight: 0.0075, obese1: 0.0085, obese2: 0.01, obese3: 0.01 };
const PROTEIN_PER_KG = {
  fat_loss: [1.6, 1.8, 2.0], recomp: [1.8, 2.0, 2.2], muscle_gain: [1.6, 1.8, 1.8], strength: [1.6, 1.8, 1.8],
  endurance: [1.4, 1.4, 1.6], general_fitness: [1.2, 1.4, 1.4], maintain: [1.2, 1.2, 1.2]
};
const FAT_PCT = { fat_loss: 0.25, recomp: 0.25, muscle_gain: 0.25, strength: 0.27, endurance: 0.22, general_fitness: 0.27, maintain: 0.28 };
const UNDER = ['underweight', 'underweight_severe'];
const OBESE = ['obese1', 'obese2', 'obese3'];

const GOAL_LABEL = {
  fat_loss: 'Lose fat', muscle_gain: 'Build muscle', recomp: 'Body recomposition', strength: 'Get stronger',
  endurance: 'Build stamina', general_fitness: 'Get fit & healthy', maintain: 'Maintain'
};

// ---------------- goal compatibility ----------------
function energyVariant(a, type) {
  const b = a.body;
  if (type === 'recomp') {
    if (OBESE.includes(b)) return 'deficit';
    if (b === 'central' || b === 'overweight') return 'deficit_small';
    return 'maintenance';
  }
  if (['strength', 'endurance'].includes(type)) {
    if (UNDER.includes(b)) return 'surplus_small';
    if (b === 'overweight' || OBESE.includes(b)) return 'deficit_small';
    return 'maintenance';
  }
  if (type === 'general_fitness') return UNDER.includes(b) ? 'surplus_small' : 'maintenance';
  if (type === 'muscle_gain') return UNDER.includes(b) ? 'weight_gain' : (b === 'overweight' || b === 'central') ? 'lean' : 'standard';
  if (type === 'fat_loss') return (b === 'lean' && a.m.bmiRaw < 20) || a.safety.ctx.teen ? 'gentle' : 'standard';
  return 'maintenance';
}

// Returns the goal actually used for a requested goal, plus whether (and why) it changed.
function checkGoal(a, req) {
  const b = a.body;
  const x = a.safety.ctx;
  const out = (type, status, reason, variant) => ({ type, variant: variant || energyVariant(a, type), status, reason, requested: req });
  if (req === 'fat_loss') {
    if (UNDER.includes(b)) return out('muscle_gain', 'blocked', 'Your BMI is already below the healthy range, so losing weight would be unsafe. We switched you to gaining healthy weight — mostly muscle.');
    if (x.teen && ['lean', 'muscular'].includes(b)) return out('general_fitness', 'blocked', 'You’re a teen at a healthy weight — dieting can affect growth. Your plan builds fitness at maintenance calories instead.');
    if (b === 'lean' && a.m.bmiRaw < 20) return out('fat_loss', 'adjusted', 'You’re already lean, so the deficit is kept small to protect muscle — or consider recomposition instead.', 'gentle');
    if (x.teen) return out('fat_loss', 'adjusted', 'For teens the deficit is capped at 10% so growth isn’t affected.', 'gentle');
    return out('fat_loss', 'ok', null);
  }
  if (req === 'muscle_gain') {
    if (OBESE.includes(b)) return out('recomp', 'adjusted', 'At your current body-fat a calorie surplus would mostly add fat. You can build muscle while losing fat — high protein + strength training at a small deficit.');
    if (b === 'overweight' || b === 'central') return out('muscle_gain', 'adjusted', 'Your surplus is kept small (~4%) so you add muscle, not waist. Recomposition is a good alternative.', 'lean');
    return out('muscle_gain', 'ok', null);
  }
  if (req === 'recomp' && UNDER.includes(b)) return out('muscle_gain', 'adjusted', 'You’re underweight, so building muscle needs a calorie surplus — recomposition at maintenance would stall.');
  if (req && GOAL_LABEL[req]) return out(req, 'ok', null);
  return null;
}

function recommendedGoal(a) {
  const b = a.body;
  if (UNDER.includes(b)) return 'muscle_gain';
  if (b === 'central') return 'recomp';
  if (b === 'muscular') return 'muscle_gain';
  if (b === 'overweight' || OBESE.includes(b)) return a.safety.ctx.teen ? 'general_fitness' : 'fat_loss';
  return a.safety.ctx.teen ? 'general_fitness' : 'muscle_gain';
}

function goalOptions(a) {
  const x = a.safety.ctx;
  const req = a.n.goal;
  const wantsChange = req && !['general_fitness', 'maintain'].includes(req);
  if (x.pregnant) {
    return [{
      type: 'maintain', variant: 'pregnancy', recommended: true, requested: req || null,
      status: wantsChange ? 'adjusted' : 'ok',
      reason: wantsChange ? 'Dieting for weight loss or bulking isn’t advised in pregnancy (ACOG, ICMR-NIN). Your plan keeps you and your baby well-fuelled and fit instead.' : null
    }];
  }
  const opts = [];
  const push = (o) => { if (o && !opts.some((p) => p.type === o.type && p.variant === o.variant)) opts.push(o); };
  if (x.breastfeeding) {
    // Every card already includes the energy cost of milk (see nutritionTargets).
    const lossOk = a.m.bmiRaw >= 23;
    const wantsLoss = req === 'fat_loss';
    const heavy = req === 'muscle_gain' || req === 'strength';
    const gentle = lossOk ? { type: 'fat_loss', variant: 'gentle', status: 'ok', reason: 'Gentle loss (about 0.25 kg a week, never under 1,800 kcal) is safe once breastfeeding is established — usually 6–8 weeks after birth.' } : null;
    if (wantsLoss && gentle) push({ ...gentle, requested: req });
    push({ type: 'maintain', variant: 'postpartum', requested: req || null,
      status: heavy || (wantsLoss && !lossOk) ? 'adjusted' : 'ok',
      reason: heavy ? 'While breastfeeding, recovery and milk supply come first — heavy lifting can wait until your doctor clears you (usually 6–12 weeks after birth).'
        : wantsLoss && !lossOk ? 'Your weight is already in the healthy range, so calories aren’t cut while you breastfeed — milk supply comes first.'
          : wantsLoss ? 'Use this for the first 6–8 weeks after birth, or whenever your milk supply dips.' : null });
    if (gentle) push(gentle);
    push({ type: 'general_fitness', variant: 'maintenance', status: 'ok', reason: null });
    opts[0].recommended = true;
    return opts;
  }
  const reqCard = req ? checkGoal(a, req) : null;
  const recType = recommendedGoal(a);
  const rec = { type: recType, variant: energyVariant(a, recType), status: 'ok', reason: null };
  push(reqCard);
  push(rec);
  const b = a.body;
  const alt = UNDER.includes(b) ? ['strength', 'general_fitness']
    : b === 'lean' ? ['recomp', 'strength', 'endurance']
      : b === 'central' ? ['fat_loss', 'muscle_gain']
        : b === 'overweight' ? ['recomp', 'general_fitness']
          : b === 'muscular' ? ['strength', 'recomp']
            : ['recomp', 'endurance'];
  for (const t of alt) push({ type: t, variant: energyVariant(a, t), status: 'ok', reason: null });
  if (['overweight', ...OBESE].includes(b)) push({ type: 'fat_loss', variant: 'gentle', status: 'ok', reason: null });
  // Recommended = the user's own goal when it is compatible as asked.
  const mark = reqCard && reqCard.status !== 'blocked' ? opts[0] : opts.find((o) => o.type === rec.type && o.variant === rec.variant);
  (mark || opts[0]).recommended = true;
  return opts.slice(0, 4);
}

// ---------------- energy ----------------
function calorieFloor(a) {
  const { n, m, safety } = a;
  let floor = n.gender === 'male' ? 1500 : 1200;
  if (safety.ctx.breastfeeding) floor = Math.max(floor, 1800);
  if (m.bmiRaw < 30) floor = Math.max(floor, m.bmr);
  if (safety.ctx.teen) floor = Math.max(floor, m.lifestyleTdee * 0.9);
  return Math.round(floor);
}

function referenceWeight(n, m) {
  if (m.bmiRaw <= 25) return n.weightKg;
  const ibw = 22 * (n.heightCm / 100) ** 2;
  return ibw + 0.4 * (n.weightKg - ibw); // adjusted body weight
}

// Daily calorie adjustment (kcal) for a goal — before floors.
function adjustment(a, type, variant, avgMaint) {
  const { n, safety } = a;
  const W = n.weightKg;
  if (type === 'fat_loss') {
    let rate = (LOSS_RATE[a.body] || 0.0075) * W;
    if (variant === 'gentle') rate = Math.min(0.5, Math.max(0.0025 * W, rate / 2));
    rate = Math.min(rate, 1.0);
    let deficit = (rate * KCAL_PER_KG) / 7;
    let capPct = ['obese2', 'obese3'].includes(a.body) ? 0.30 : 0.25;
    if (safety.ctx.teen) capPct = 0.10;
    deficit = Math.min(deficit, capPct * avgMaint);
    if (safety.ctx.breastfeeding) deficit = Math.min(deficit, 300);
    return -deficit;
  }
  if (safety.ctx.teen && type !== 'muscle_gain' && type !== 'maintain') {
    // Teens: never more than a 10% deficit on any goal (growth comes first).
    const pct = { surplus_small: 0.05, maintenance: 0, deficit_small: -0.10, deficit: -0.10 }[variant] || 0;
    return pct * avgMaint;
  }
  if (type === 'muscle_gain') {
    let pct = [0.10, 0.07, 0.05][n.level - 1];
    if (variant === 'weight_gain') pct += 0.05;
    if (variant === 'lean') pct = 0.04;
    if (safety.ctx.teen) pct = Math.min(pct, 0.10);
    return clamp(pct * avgMaint, 150, variant === 'weight_gain' ? 600 : 500);
  }
  if (type === 'maintain') {
    if (variant === 'pregnancy') return n.trimester >= 2 ? 350 : 0;
    if (variant === 'postpartum') return 0; // milk-production energy is already part of maintenance
    return 0;
  }
  const pct = { surplus_small: 0.05, maintenance: 0, deficit_small: -0.10, deficit: -0.15 }[variant] || 0;
  return pct * avgMaint;
}

function expectedMonthlyGainKg(a, variant) {
  const n = a.n;
  let pct = [0.01, 0.0075, 0.004][n.level - 1] * (n.gender === 'female' ? 0.7 : 1);
  if (variant === 'weight_gain') pct += 0.0025;
  if (variant === 'lean') pct *= 0.75;
  return pct * n.weightKg;
}

// ---------------- macros ----------------
function proteinTarget(a, type, minKcal) {
  const { n, m, safety } = a;
  const x = safety.ctx;
  const ref = referenceWeight(n, m);
  let perKg = (PROTEIN_PER_KG[type] || PROTEIN_PER_KG.general_fitness)[n.level - 1];
  if (!n.wantsTraining) perKg = Math.min(perKg, type === 'fat_loss' ? 1.2 : 1.0);
  if (x.older) perKg = clamp(perKg, 1.2, 1.6); // PROT-AGE: 1.0–1.2 g/kg, ≥1.2 when active
  if (x.teen) perKg = Math.min(perKg, 1.5);
  if (x.pregnant) perKg = Math.max(1.1, Math.min(perKg, 1.5));
  if (x.breastfeeding) perKg = Math.max(1.3, Math.min(perKg, 1.6));
  perKg = Math.max(perKg, 0.83);
  if (x.kidney) perKg = Math.min(perKg, 0.8);
  let g = perKg * ref;
  g = Math.min(g, (0.32 * minKcal) / 4, 2.5 * n.weightKg);
  return { g: Math.round(g), perKg: r1(g / n.weightKg), perKgRef: r1(perKg), refWeightKg: r1(ref) };
}

function dayMacros(kcal, proteinG, fatG, lowGI) {
  let fat = fatG;
  let carbs = (kcal - proteinG * 4 - fat * 9) / 4;
  if (lowGI && carbs * 4 > 0.45 * kcal) {
    const extra = carbs * 4 - 0.45 * kcal;
    const room = Math.max(0, 0.35 * kcal - fat * 9);
    const move = Math.min(extra, room);
    fat += move / 9;
    carbs -= move / 4;
  }
  return { kcal: Math.round(kcal), protein: Math.round(proteinG), carbs: Math.max(0, Math.round(carbs)), fat: Math.round(fat) };
}

// Full nutrition targets for a goal, given each day's planned exercise kcal.
function nutritionTargets(a, option, exerciseByDay) {
  const { n, m, safety } = a;
  const x = safety.ctx;
  const type = option.type;
  const lifestyle = m.bmr * m.lifestylePal;
  // Breastfeeding: milk production costs ~600 kcal/day in the first 6 months (ICMR-NIN 2020),
  // so it is part of maintenance for every goal — a "deficit" is then measured from real needs.
  const lactation = x.breastfeeding ? 600 : 0;
  const maint = exerciseByDay.map((ex) => lifestyle + ex + lactation);
  const avgMaint = sum(maint) / 7;
  const adj = adjustment(a, type, option.variant, avgMaint);
  const floor = calorieFloor(a);
  const dayKcal = maint.map((mk) => roundTo(Math.max(floor, mk + adj), 10));
  const avgKcal = sum(dayKcal) / 7;
  const minKcal = Math.min(...dayKcal);

  const protein = proteinTarget(a, type, minKcal);
  const ref = protein.refWeightKg;
  let fatPct = FAT_PCT[type] || 0.27;
  const lowGI = x.diabetes || x.pcos;
  const fatG = Math.round(Math.max((fatPct * avgKcal) / 9, Math.min(0.6 * ref, (0.32 * avgKcal) / 9)));
  let days = dayKcal.map((k) => dayMacros(k, protein.g, fatG, lowGI));
  if (type === 'endurance' && sum(days, (d) => d.carbs) / 7 < 3 * n.weightKg) {
    fatPct = 0.2;
    const f2 = Math.round(Math.max((fatPct * avgKcal) / 9, 0.5 * ref));
    days = dayKcal.map((k) => dayMacros(k, protein.g, f2, lowGI));
  }
  const avg = {
    kcal: Math.round(avgKcal),
    protein: protein.g,
    carbs: Math.round(sum(days, (d) => d.carbs) / 7),
    fat: Math.round(sum(days, (d) => d.fat) / 7)
  };
  const effAdj = avgKcal - avgMaint;
  const floorLimited = dayKcal.some((k, i) => k > roundTo(maint[i] + adj, 10));

  const trainHours = n.sessionMinutes / 60;
  const waterBase = clamp(Math.round((35 * n.weightKg) / 100) * 100, 2000, 4500) + (x.pregnant ? 300 : 0) + (x.breastfeeding ? 700 : 0);
  return {
    type, variant: option.variant,
    lifestyleKcal: Math.round(lifestyle),
    lactationKcal: lactation,
    avgMaintenance: Math.round(avgMaint),
    adjustmentKcal: Math.round(effAdj),
    floorKcal: floor,
    floorLimited,
    days: days.map((d, i) => ({ ...d, maintenance: Math.round(maint[i]), exerciseKcal: Math.round(exerciseByDay[i]) })),
    avg,
    trainingDayKcal: maxOr(dayKcal.filter((_, i) => exerciseByDay[i] > 0), avg.kcal),
    restDayKcal: minOr(dayKcal.filter((_, i) => exerciseByDay[i] === 0), avg.kcal),
    protein,
    fiberG: clamp(Math.round((14 * avgKcal) / 1000), 25, 45),
    waterMl: { rest: waterBase, training: Math.min(5000, waterBase + Math.round(trainHours * 500 / 100) * 100) },
    sugarMaxG: Math.round((0.05 * avgKcal) / 4),
    saltMaxG: 5,
    satFatMaxG: Math.round(((x.cholesterol ? 0.07 : 0.10) * avgKcal) / 9)
  };
}
const maxOr = (arr, d) => (arr.length ? Math.max(...arr) : d);
const minOr = (arr, d) => (arr.length ? Math.min(...arr) : d);

// ---------------- goal card ----------------
function goalCard(a, option, exerciseByDay) {
  const nut = nutritionTargets(a, option, exerciseByDay);
  const { n, m } = a;
  const W = n.weightKg;
  const type = option.type;
  let weeklyRateKg = 0;
  let targetWeightKg = W;
  let weeksToTarget = null;
  let label = GOAL_LABEL[type];
  let note = '';

  if (type === 'fat_loss') {
    weeklyRateKg = Math.max(0, (-nut.adjustmentKcal * 7) / KCAL_PER_KG);
    const healthyMax = m.healthyWeightKg.max;
    const minSafe = 19 * (n.heightCm / 100) ** 2;
    let target = n.targetWeightKg && n.targetWeightKg < W ? n.targetWeightKg : null;
    if (!target) {
      if (OBESE.includes(a.body)) target = Math.max(healthyMax, W * 0.9);
      else if (a.body === 'overweight') target = healthyMax;
      else target = W * 0.96;
    }
    target = Math.max(target, minSafe);
    targetWeightKg = target;
    const total = Math.max(0, W - target);
    weeksToTarget = weeklyRateKg > 0.02 ? Math.ceil(total / weeklyRateKg) : null;
    label = option.variant === 'gentle' ? `Lose fat gently — ${r1(weeklyRateKg)} kg/week` : `Lose ${r1(total)} kg — about ${r1(weeklyRateKg)} kg/week`;
    note = OBESE.includes(a.body) && !n.targetWeightKg
      ? `First milestone −10% (${r1(target)} kg) in ~${weeksToTarget || '—'} weeks; healthy range for your height is ${m.healthyWeightKg.min}–${m.healthyWeightKg.max} kg.`
      : `Reach ${r1(target)} kg in ~${weeksToTarget || '—'} weeks at ~${nut.avg.kcal} kcal/day.`;
    if (nut.floorLimited) note += ' Calories are held at your safe minimum, so loss is a little slower.';
  } else if (type === 'muscle_gain') {
    const lean = expectedMonthlyGainKg(a, option.variant);
    const monthly = option.variant === 'weight_gain' ? Math.max(lean, (nut.adjustmentKcal * 30.4) / KCAL_PER_KG) : lean;
    weeklyRateKg = monthly / 4.33;
    const healthyMin = 19 * (n.heightCm / 100) ** 2;
    const target = n.targetWeightKg && n.targetWeightKg > W ? n.targetWeightKg
      : option.variant === 'weight_gain' ? Math.max(healthyMin, W + monthly * 3) : W + monthly * 3;
    targetWeightKg = target;
    weeksToTarget = Math.ceil((target - W) / weeklyRateKg);
    label = option.variant === 'weight_gain' ? `Gain healthy weight — ~${r1(monthly)} kg/month` : option.variant === 'lean' ? `Lean muscle gain — ~${r1(monthly)} kg/month` : `Build muscle — ~${r1(monthly)} kg/month`;
    note = `${Math.round((nut.adjustmentKcal / nut.avgMaintenance) * 100)}% surplus (~${nut.avg.kcal} kcal/day). Expect ~${r1(target)} kg in ${weeksToTarget} weeks, mostly lean mass if you train hard.`;
  } else if (type === 'maintain') {
    label = option.variant === 'pregnancy' ? 'Healthy pregnancy — fuel you and your baby' : 'Postpartum recovery & breastfeeding';
    note = option.variant === 'pregnancy'
      ? `No calorie deficit. ${n.trimester >= 2 ? '+350 kcal/day for the 2nd–3rd trimester' : 'No extra calories needed in the 1st trimester'} (ICMR-NIN).`
      : 'No calorie deficit — includes ~600 kcal/day for milk production (ICMR-NIN). Rebuild core and pelvic floor first.';
  } else {
    const pct = Math.round((nut.adjustmentKcal / nut.avgMaintenance) * 100);
    const kcalTxt = pct === 0 ? 'at maintenance' : pct > 0 ? `at a ${pct}% surplus` : `at a ${-pct}% deficit`;
    if (pct < 0) {
      weeklyRateKg = (-nut.adjustmentKcal * 7) / KCAL_PER_KG;
      targetWeightKg = Math.max(m.healthyWeightKg.max, W - weeklyRateKg * 12);
    }
    const what = {
      recomp: 'Lose fat and build muscle at roughly the same weight — watch your waist and strength, not the scale.',
      strength: 'Progressive heavy compound lifts with full recovery between sets.',
      endurance: 'Aerobic base + intervals + 2 strength days so your joints keep up.',
      general_fitness: 'A balanced mix of strength, cardio and mobility for long-term health.'
    }[type];
    label = GOAL_LABEL[type];
    note = `${what} ~${nut.avg.kcal} kcal/day (${kcalTxt}).`;
  }
  if (nut.lactationKcal && type !== 'maintain') note += ' Includes ~600 kcal/day for milk production (ICMR-NIN).';

  return {
    id: `${type}-${option.variant}`,
    type, variant: option.variant,
    label, note,
    status: option.status || 'ok',
    reason: option.reason || null,
    requested: option.requested || null,
    recommended: !!option.recommended,
    targetWeightKg: r1(targetWeightKg),
    weeklyRateKg: r1(weeklyRateKg),
    totalChangeKg: r1(Math.abs(targetWeightKg - W)),
    weeksToTarget,
    dailyCalories: nut.avg.kcal,
    trainingDayCalories: nut.trainingDayKcal,
    restDayCalories: nut.restDayKcal,
    maintenanceCalories: nut.avgMaintenance,
    macros: { protein: nut.avg.protein, carbs: nut.avg.carbs, fat: nut.avg.fat }
  };
}

// ---------------- guidance ----------------
function nutritionGuidance(a, card) {
  const { n } = a;
  const x = a.safety.ctx;
  const g = [];
  const diet = n.dietPreference;
  if (diet === 'vegan') g.push('Vitamin B12 is only reliable from supplements on a vegan diet — take one (ask your doctor for the dose). Get vitamin D checked too.');
  else if (diet === 'veg' || diet === 'jain') g.push('Vegetarians often run low on vitamin B12 — dairy helps, but get levels checked once a year.');
  if (diet === 'vegan' || diet === 'veg' || diet === 'jain') g.push('Pair dal, rajma and greens with vitamin C (lemon, amla, tomato) to absorb more iron; keep tea/coffee an hour away from meals.');
  if (n.gender === 'female' && n.age >= 14 && n.age <= 50) g.push('Women need more iron — include leafy greens, dal, ragi and dates; have Hb checked if you feel tired.');
  if (n.age >= 50) g.push('After 50, calcium and vitamin D matter more — curd, ragi, sesame, tofu and 15–20 min of sunlight.');
  if (x.diabetes || x.pcos) g.push('Low-GI swaps are applied (brown rice, millets, no idli/potato-based mains). Pair every carb with protein or fibre and keep meal times regular.');
  if (x.diabetes) g.push('A 10–15 minute walk after lunch and dinner noticeably lowers post-meal blood sugar.');
  if (x.hypertension) g.push('Keep salt under 5 g a day (one level teaspoon in total) — skip pickles, papad, namkeen and instant noodles; fruit and vegetables supply potassium.');
  if (x.cholesterol) g.push('Use oil instead of ghee/butter, avoid fried snacks and bakery items (trans fats), and favour oats, dal and nuts for soluble fibre.');
  if (x.kidney) g.push('Protein is kept low on purpose — do not add protein powders. Ask a renal dietitian about potassium and phosphorus.');
  if (x.thyroid) g.push('Take thyroid medicine 30–60 minutes before breakfast; keep soy and calcium/iron supplements 4 hours apart from it.');
  if (x.pregnant) g.push('Take the iron, folic acid and calcium your doctor prescribes. Avoid alcohol, raw/undercooked eggs, meat or fish, unpasteurised dairy and limit caffeine to 200 mg a day (about 2 cups of coffee).');
  if (x.breastfeeding) g.push('Drink a glass of water every time you feed and keep calcium-rich foods daily.');
  if (n.allowSupplements && !x.kidney && !x.pregnant && !x.teen) g.push('Optional: creatine monohydrate 3–5 g a day is the best-studied supplement for strength and muscle. Whey is used only if food alone can’t reach your protein target.');
  else if (!n.allowSupplements) g.push('All protein comes from whole foods — no powders needed (ICMR-NIN advises against routine protein supplements).');
  g.push('Added sugar under 5% of calories and salt under 5 g a day (ICMR-NIN 2024). Cook with 3–5 tsp of oil a day in total.');
  if (x.breastfeeding && card.type === 'fat_loss') g.push('Weigh yourself 3–4 mornings a week (after the toilet, before food) and lose no more than 0.5 kg a week. If you lose faster or your milk supply dips, add 200–300 kcal or switch to the postpartum plan — don’t cut further.');
  else if (card.type === 'fat_loss' || card.dailyCalories < card.maintenanceCalories - 50) g.push('Weigh yourself 3–4 mornings a week (after the toilet, before food). If the 2-week average drops less than 0.25% a week, cut 150 kcal or add 2,000 steps; if more than 1% a week, add 150 kcal.');
  else if (card.type === 'muscle_gain') g.push('If your weight isn’t rising about 0.25–0.5% a week after 2–3 weeks, add 150 kcal; if your waist grows more than 1 cm a month, drop 100–150 kcal.');
  else g.push('Track your weekly average weight — if it drifts more than 1 kg in a month without trying, adjust by 150 kcal.');
  g.push('Sleep 7–9 hours (teens 8–10). Short sleep raises hunger and slows recovery.');
  return g;
}

module.exports = { goalOptions, goalCard, nutritionTargets, nutritionGuidance, calorieFloor, referenceWeight, GOAL_LABEL };
