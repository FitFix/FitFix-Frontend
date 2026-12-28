// Weekly training plan generator — pure, deterministic.
//
// Evidence used:
//  • Weekly volume ~10–20 hard sets per muscle for hypertrophy, dose-response
//    (Schoenfeld 2017; 2022 review: 12–20 for trained men); each muscle ≥2×/week
//    (Schoenfeld 2016 frequency meta-analysis).
//  • Strength: 3–5 × 3–6 heavy compound sets; hypertrophy 6–15 reps near
//    failure (RPE 7–9); general health 2–3 × 8–12 (ACSM).
//  • WHO 2020: 150–300 min moderate (or 75–150 vigorous) aerobic + muscle
//    strengthening ≥2 days; older adults: multicomponent balance on ≥3 days.
//  • ADA 2016 (type 2 diabetes): aerobic on ≥3 days, never >2 days in a row
//    without activity, plus resistance 2–3 days.
//  • ACSM hypertension: aerobic most days, moderate resistance, no Valsalva.
//  • ACOG pregnancy: ~150 min moderate, no supine work after the 1st trimester,
//    no falls/contact/jumping, pelvic-floor training.
//  • Heart-rate zones from Tanaka HRmax (208 − 0.7 × age).

const { EXERCISES, CARDIO } = require('../../data/exerciseLibrary');
const { clamp, sum, hash01, DAY_NAMES } = require('./util');

const EQUIP_SETS = {
  none: new Set(['none', 'household']),
  home: new Set(['none', 'household', 'dumbbell', 'band']),
  gym: new Set(['none', 'household', 'dumbbell', 'band', 'barbell', 'bench', 'machine', 'cable', 'pullup_bar', 'kettlebell'])
};

const PATTERN_MUSCLES = {
  squat: { p: ['quads', 'glutes'], s: ['core'] },
  hinge: { p: ['hamstrings', 'glutes'], s: ['back', 'core'] },
  lunge: { p: ['quads', 'glutes'], s: ['hamstrings'] },
  glute: { p: ['glutes'], s: ['hamstrings'] },
  ham_curl: { p: ['hamstrings'], s: [] },
  calves: { p: ['calves'], s: [] },
  h_push: { p: ['chest'], s: ['triceps', 'shoulders'] },
  v_push: { p: ['shoulders'], s: ['triceps'] },
  h_pull: { p: ['back'], s: ['biceps', 'shoulders'] },
  v_pull: { p: ['back'], s: ['biceps'] },
  lat_delt: { p: ['shoulders'], s: [] },
  rear_delt: { p: ['shoulders'], s: ['back'] },
  biceps: { p: ['biceps'], s: [] },
  triceps: { p: ['triceps'], s: ['chest'] },
  core_ext: { p: ['core'], s: [] },
  core_rot: { p: ['core'], s: [] },
  core_flex: { p: ['core'], s: [] },
  pelvic: { p: ['pelvic floor'], s: [] },
  balance: { p: ['balance'], s: [] },
  mobility: { p: ['mobility'], s: [] }
};
const BIG_MUSCLES = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes'];
const ALL_MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];

// Mon=0 … Sun=6 — training days spread to leave recovery gaps.
const DAY_SLOTS = { 1: [5], 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

const TEMPLATE_KEY = { fat_loss: 'fat_loss', muscle_gain: 'hypertrophy', recomp: 'hypertrophy', strength: 'hypertrophy', endurance: 'endurance', general_fitness: 'general', maintain: 'general' };

const WEEK_TEMPLATES = {
  fat_loss: {
    1: ['FULL'], 2: ['FULL', 'FULL'], 3: ['FULL', 'FULL', 'FULL'],
    4: ['UPPER', 'LOWER', 'CARDIO_INTERVAL', 'FULL'],
    5: ['UPPER', 'LOWER', 'CARDIO_INTERVAL', 'UPPER', 'LOWER'],
    6: ['UPPER', 'LOWER', 'CARDIO_INTERVAL', 'UPPER', 'LOWER', 'CARDIO_EASY'],
    7: ['UPPER', 'LOWER', 'CARDIO_INTERVAL', 'UPPER', 'LOWER', 'CARDIO_EASY', 'RECOVERY']
  },
  hypertrophy: {
    1: ['FULL'], 2: ['FULL', 'FULL'], 3: ['FULL', 'FULL', 'FULL'],
    4: ['UPPER', 'LOWER', 'UPPER', 'LOWER'],
    5: (lvl) => (lvl >= 2 ? ['UPPER', 'LOWER', 'PUSH', 'PULL', 'LEGS'] : ['UPPER', 'LOWER', 'CARDIO_EASY', 'UPPER', 'LOWER']),
    6: (lvl) => (lvl >= 2 ? ['PUSH', 'PULL', 'LEGS', 'PUSH', 'PULL', 'LEGS'] : ['UPPER', 'LOWER', 'CARDIO_EASY', 'UPPER', 'LOWER', 'MOBILITY']),
    7: (lvl) => (lvl >= 2 ? ['PUSH', 'PULL', 'LEGS', 'PUSH', 'PULL', 'LEGS', 'RECOVERY'] : ['UPPER', 'LOWER', 'CARDIO_EASY', 'UPPER', 'LOWER', 'MOBILITY', 'RECOVERY'])
  },
  endurance: {
    1: ['CARDIO_LONG'], 2: ['CARDIO_EASY', 'FULL'], 3: ['CARDIO_INTERVAL', 'FULL', 'CARDIO_LONG'],
    4: ['CARDIO_INTERVAL', 'FULL', 'FULL', 'CARDIO_LONG'],
    5: ['CARDIO_INTERVAL', 'FULL', 'CARDIO_EASY', 'FULL', 'CARDIO_LONG'],
    6: ['CARDIO_INTERVAL', 'FULL', 'CARDIO_EASY', 'CARDIO_TEMPO', 'FULL', 'CARDIO_LONG'],
    7: ['CARDIO_INTERVAL', 'FULL', 'CARDIO_EASY', 'CARDIO_TEMPO', 'FULL', 'CARDIO_LONG', 'RECOVERY']
  },
  general: {
    1: ['FULL'], 2: ['FULL', 'FULL'], 3: ['FULL', 'CARDIO_EASY', 'FULL'],
    4: ['FULL', 'CARDIO_EASY', 'FULL', 'CARDIO_INTERVAL'],
    5: ['UPPER', 'CARDIO_EASY', 'LOWER', 'MOBILITY', 'FULL'],
    6: ['UPPER', 'CARDIO_EASY', 'LOWER', 'MOBILITY', 'FULL', 'CARDIO_INTERVAL'],
    7: ['UPPER', 'CARDIO_EASY', 'LOWER', 'MOBILITY', 'FULL', 'CARDIO_INTERVAL', 'RECOVERY']
  }
};

const S = (p, role, pri) => ({ p: Array.isArray(p) ? p : [p], role, pri });
const SESSIONS = {
  FULL: [
    [S('squat', 'main', 1), S('h_push', 'main', 1), S('h_pull', 'main', 1), S('hinge', 'acc', 2), S('core_ext', 'acc', 3), S(['lat_delt', 'v_push'], 'acc', 4)],
    [S('hinge', 'main', 1), S('v_push', 'main', 1), S(['v_pull', 'h_pull'], 'main', 1), S('lunge', 'acc', 2), S('core_rot', 'acc', 3), S('biceps', 'acc', 5)],
    [S(['lunge', 'squat'], 'main', 1), S('h_push', 'main', 1), S('h_pull', 'main', 1), S('glute', 'acc', 2), S(['core_flex', 'core_ext'], 'acc', 3), S('triceps', 'acc', 5)]
  ],
  UPPER: [
    [S('h_push', 'main', 1), S(['v_pull', 'h_pull'], 'main', 1), S('v_push', 'acc', 2), S('h_pull', 'acc', 2), S('lat_delt', 'acc', 4), S('biceps', 'acc', 5), S('triceps', 'acc', 5)],
    [S('v_push', 'main', 1), S('h_pull', 'main', 1), S('h_push', 'acc', 2), S(['v_pull', 'h_pull'], 'acc', 2), S('rear_delt', 'acc', 4), S('triceps', 'acc', 5), S('biceps', 'acc', 5)]
  ],
  LOWER: [
    [S('squat', 'main', 1), S('hinge', 'main', 1), S('lunge', 'acc', 2), S(['ham_curl', 'glute'], 'acc', 3), S('core_ext', 'acc', 3), S('calves', 'acc', 4)],
    [S('hinge', 'main', 1), S(['lunge', 'squat'], 'main', 1), S('glute', 'acc', 2), S('squat', 'acc', 3), S('core_rot', 'acc', 3), S('calves', 'acc', 4)]
  ],
  PUSH: [[S('h_push', 'main', 1), S('v_push', 'main', 1), S('h_push', 'acc', 2), S('lat_delt', 'acc', 3), S('triceps', 'acc', 3), S('core_ext', 'acc', 5)]],
  PULL: [[S('v_pull', 'main', 1), S('h_pull', 'main', 1), S(['h_pull', 'v_pull'], 'acc', 2), S('rear_delt', 'acc', 3), S('biceps', 'acc', 3), S(['core_flex', 'core_rot'], 'acc', 5)]],
  LEGS: [[S('squat', 'main', 1), S('hinge', 'main', 1), S('lunge', 'acc', 2), S(['ham_curl', 'glute'], 'acc', 3), S('glute', 'acc', 4), S('calves', 'acc', 4)]],
  PRENATAL: [[S('squat', 'main', 1), S('h_pull', 'main', 1), S('glute', 'acc', 2), S('v_push', 'acc', 2), S('core_rot', 'acc', 2), S('hinge', 'acc', 3), S('pelvic', 'acc', 1)]],
  GENTLE: [[S('squat', 'main', 1), S('h_push', 'main', 1), S('h_pull', 'main', 1), S('glute', 'acc', 2), S('core_ext', 'acc', 2), S('balance', 'acc', 3)]]
};
const FILLER_PATTERNS = ['glute', 'core_ext', 'core_rot', 'lunge', 'squat', 'h_pull', 'calves'];

const KIND_INFO = {
  FULL: { type: 'Full Body', focus: 'Full body strength', kind: 'strength' },
  UPPER: { type: 'Upper', focus: 'Upper body — chest, back, shoulders, arms', kind: 'strength' },
  LOWER: { type: 'Lower', focus: 'Lower body — quads, hamstrings, glutes, calves', kind: 'strength' },
  PUSH: { type: 'Push', focus: 'Push — chest, shoulders, triceps', kind: 'strength' },
  PULL: { type: 'Pull', focus: 'Pull — back, biceps, rear shoulders', kind: 'strength' },
  LEGS: { type: 'Legs', focus: 'Legs & glutes', kind: 'strength' },
  PRENATAL: { type: 'Prenatal', focus: 'Prenatal strength & pelvic floor', kind: 'strength' },
  GENTLE: { type: 'Gentle', focus: 'Gentle strength, balance & an easy walk', kind: 'strength' },
  CARDIO_EASY: { type: 'Cardio', focus: 'Easy cardio — zone 2', kind: 'cardio' },
  CARDIO_INTERVAL: { type: 'Intervals', focus: 'Interval cardio', kind: 'cardio' },
  CARDIO_TEMPO: { type: 'Tempo', focus: 'Tempo cardio — comfortably hard', kind: 'cardio' },
  CARDIO_LONG: { type: 'Long Cardio', focus: 'Long easy cardio — builds your aerobic base', kind: 'cardio' },
  WALK: { type: 'Walk', focus: 'Easy walk', kind: 'cardio' },
  MOBILITY: { type: 'Mobility', focus: 'Mobility, core & balance', kind: 'mobility' },
  RECOVERY: { type: 'Recovery', focus: 'Active recovery — easy walk + stretching', kind: 'mobility' }
};

// Rep schemes: sets indexed by level (beginner, intermediate, advanced).
const SCHEMES = {
  strength: { main: { sets: [3, 4, 5], reps: [4, 6], rest: 150, rpe: [7, 8] }, acc: { sets: [2, 3, 3], reps: [8, 10], rest: 90, rpe: [7, 8] } },
  hypertrophy: { main: { sets: [3, 3, 4], reps: [6, 10], rest: 120, rpe: [7, 9] }, acc: { sets: [2, 3, 3], reps: [10, 15], rest: 75, rpe: [8, 9] } },
  fat_loss: { main: { sets: [3, 3, 4], reps: [8, 12], rest: 90, rpe: [7, 8] }, acc: { sets: [2, 3, 3], reps: [12, 15], rest: 60, rpe: [7, 8] } },
  endurance: { main: { sets: [2, 3, 3], reps: [12, 15], rest: 60, rpe: [6, 7] }, acc: { sets: [2, 2, 3], reps: [15, 20], rest: 45, rpe: [6, 7] } },
  general: { main: { sets: [2, 3, 3], reps: [8, 12], rest: 90, rpe: [6, 8] }, acc: { sets: [2, 2, 3], reps: [10, 15], rest: 60, rpe: [6, 8] } }
};
const GOAL_SCHEME = { fat_loss: 'fat_loss', muscle_gain: 'hypertrophy', recomp: 'hypertrophy', strength: 'strength', endurance: 'endurance', general_fitness: 'general', maintain: 'general' };
// Weekly hard sets per big muscle [min, max] by level.
const VOLUME_TARGETS = {
  hypertrophy: [[8, 12], [10, 16], [12, 20]],
  strength: [[6, 10], [8, 14], [10, 16]],
  fat_loss: [[6, 10], [8, 14], [10, 16]],
  endurance: [[4, 8], [4, 10], [6, 10]],
  general: [[4, 8], [6, 10], [6, 12]]
};
const BIG_LIFTS = new Set(['back_squat', 'bench_press', 'deadlift', 'ohp']);
const NON_LOAD_PATTERNS = ['core_ext', 'core_rot', 'core_flex', 'balance', 'mobility', 'pelvic'];
const STRENGTH_MET = [3.5, 5.0, 6.0]; // light, moderate, vigorous resistance session (Compendium)
const SETUP_SEC = 45;

const netKcal = (met, kg, minutes) => Math.max(0, Math.round((met - 1) * kg * (minutes / 60)));
const range = ([lo, hi], suffix = '') => (lo === hi ? `${lo}${suffix}` : `${lo}–${hi}${suffix}`);

// ---------------- eligibility & scoring ----------------
function eligible(e, a, avail) {
  const x = a.safety.ctx;
  const lvl = a.n.level;
  if (e.level > lvl) return false;
  if (!e.equip.every((q) => avail.has(q))) return false;
  if (x.noHighImpact && e.impact === 'high') return false;
  if (x.knee && e.knee >= 2) return false;
  if (x.back && (e.back >= 2 || e.flex || e.twist)) return false;
  if (x.shoulder && (e.shoulder >= 2 || (e.pattern === 'v_push' && e.shoulder >= 1))) return false;
  if (x.osteoporosis && (e.flex || e.twist || e.impact === 'high')) return false;
  if (x.pregnant) {
    if (e.valsalva || e.impact === 'high' || e.balance || e.flex || e.twist || e.pattern === 'core_flex') return false;
    if (x.pregnantLate && ['supine', 'prone', 'reclined', 'inverted', 'hanging'].includes(e.pos)) return false;
  }
  if ((x.heart || x.clearance) && e.valsalva) return false;
  if (x.clearance && e.level > 1) return false;
  if (x.hypertension && e.pos === 'inverted') return false;
  if (x.older && lvl < 2 && e.balance) return false;
  if (x.veryOld && (e.pos === 'hanging' || e.valsalva)) return false;
  return true;
}

// The original ten camera counters. Selection still favours them exactly as
// before (every library move now has a tracker, so the bonus would otherwise
// reshuffle plans), and the mobile app only knows these, so only they set
// `hasPose` (the mobile camera button). The web app tracks every `cameraId`.
const CORE_CAM = new Set(['bicep_curl', 'squat', 'pushup', 'lunge', 'plank', 'situp', 'shoulder_press', 'deadlift', 'pullup', 'lateral_raise']);

function scoreExercise(e, slot, a, goal, st, dayIdx) {
  const x = a.safety.ctx;
  const n = a.n;
  let s = 0;
  // Live camera form-correction in FitFix — worth more when training alone at home.
  if (CORE_CAM.has(e.cam)) s += n.equipment === 'gym' ? 1.5 : 3;
  if (CORE_CAM.has(e.cam) && e.cam === e.id) s += 1; // the exact movement the rep counter tracks
  if (slot.p[0] === e.pattern) s += 1;
  const d = n.level - e.level;
  s += d === 0 ? 2 : d === 1 ? 1 : -2.5; // far too easy for an advanced lifter
  if (['sit_to_stand', 'box_squat'].includes(e.id) && !(x.older || x.severeObese || x.clearance || x.knee)) s -= 2;
  // Full floor push-ups are too hard for most untrained women, seniors and people at BMI 30+.
  if (e.id === 'pushup' && n.level === 1 && (n.gender === 'female' || a.m.bmiRaw >= 30 || x.older)) s -= 3;
  // Getting down to and up from the floor is a barrier for seniors and at very high BMI.
  if ((x.older || x.severeObese) && e.pos === 'prone') s -= 1.5;
  const barbell = e.equip.includes('barbell');
  const machine = e.equip.includes('machine') || e.equip.includes('cable');
  const db = e.equip.includes('dumbbell');
  if (n.equipment === 'gym') {
    if (slot.role === 'main' && goal === 'strength' && barbell) s += 3;
    if (slot.role === 'main' && goal === 'strength' && BIG_LIFTS.has(e.id)) s += 2;
    if (e.bw && e.level < n.level && !NON_LOAD_PATTERNS.includes(e.pattern)) s -= 2;
    if (slot.role === 'main' && n.level >= 2 && barbell) s += 1;
    if (n.level === 1 && (machine || db)) s += 1;
    if (e.equip.includes('household')) s -= 2;
    if (slot.role === 'main' && e.bw && n.level >= 2) s -= 1;
  } else if (n.equipment === 'home' && (db || e.equip.includes('band'))) s += 1;
  if (slot.role === 'main' && e.compound) s += 1.5;
  if (x.severeObese && ['supine', 'prone', 'side', 'quadruped', 'kneeling'].includes(e.pos)) s -= 2;
  if (x.older && (e.pos === 'standing' || e.pos === 'seated')) s += 0.5;
  if (x.older && e.id === 'sit_to_stand') s += 2;
  if (x.hypertension && e.valsalva) s -= 2;
  if (x.teen && e.valsalva && n.level < 3) s -= 1.5;
  if (x.knee && e.knee === 0) s += 1;
  if (x.back && e.back === 0) s += 1;
  if (x.shoulder && e.shoulder === 0) s += 1;
  const used = st.usedWeek.get(e.id) || 0;
  if (used && !(goal === 'strength' && slot.role === 'main')) s -= 2.5 * used;
  s += hash01(`${e.id}:${dayIdx}`) * 0.3;
  return s;
}

function candidatesFor(slot, a, goal, st, dayIdx, avail, usedToday) {
  return EXERCISES
    .filter((e) => slot.p.includes(e.pattern) && !usedToday.has(e.id) && eligible(e, a, avail))
    .map((e) => ({ e, s: scoreExercise(e, slot, a, goal, st, dayIdx) }))
    .sort((p, q) => q.s - p.s || (p.e.id < q.e.id ? -1 : 1));
}

// ---------------- prescription ----------------
function holdRange(e, lvl) {
  if (e.pattern === 'mobility') return [30, 45];
  if (e.pattern === 'balance') return [[15, 20], [20, 30], [30, 40]][lvl - 1];
  if (e.id === 'farmer_carry' || e.id === 'suitcase_carry') return [[20, 30], [30, 40], [40, 50]][lvl - 1];
  if (e.id === 'side_plank') return [[15, 25], [25, 40], [40, 60]][lvl - 1];
  return [[20, 30], [30, 45], [45, 60]][lvl - 1];
}

function prescribe(e, role, a, goal, sessionKind) {
  const x = a.safety.ctx;
  const lvl = a.n.level;
  const inten = a.intensity.allowed;
  const base = SCHEMES[GOAL_SCHEME[goal] || 'general'][role === 'main' ? 'main' : 'acc'];
  let sets = base.sets[lvl - 1];
  let reps = [...base.reps];
  let rest = base.rest;
  let rpe = [...base.rpe];
  let note = null;

  if (goal === 'strength' && lvl === 1 && role === 'main') reps = [6, 8];
  const prenatal = sessionKind === 'PRENATAL';
  const gentle = sessionKind === 'GENTLE' || x.clearance;
  const lowStrain = prenatal || gentle || x.hypertension || x.heart || x.pregnant || x.teen || x.veryOld || (x.older && lvl === 1);
  if (lowStrain) {
    reps = [Math.max(reps[0], 8), Math.max(reps[1], 12)];
    rpe = [Math.min(rpe[0], 6), Math.min(rpe[1], 7)];
  }
  if (inten === 'light') {
    rpe = [Math.min(rpe[0], 5), Math.min(rpe[1], 6)];
    sets = Math.max(2, sets - 1);
    rest += 15;
  } else if (inten === 'moderate') {
    rpe = [Math.min(rpe[0], 7), Math.min(rpe[1], 8)];
  } else {
    rpe = [Math.min(rpe[0] + 1, 9), Math.min(rpe[1] + 1, 10)];
    if (goal === 'fat_loss') rest = Math.max(45, rest - 15);
  }
  if (lvl === 1) rpe = [Math.min(rpe[0], 7), Math.min(rpe[1], 8)];
  if (prenatal) { sets = Math.min(sets, 2); rpe = [5, 6]; rest = Math.max(rest, 90); }
  if (gentle) { sets = Math.min(sets, 2); rpe = [4, 5]; rest = Math.max(rest, 90); }
  if (rpe[0] > rpe[1]) rpe[0] = rpe[1];

  let repsText;
  let workSec;
  if (e.pattern === 'pelvic') {
    // Can be done any time of day; kept short inside the session.
    sets = 2; repsText = '10 × 5-second holds'; workSec = 60; rest = 30;
  } else if (e.unit === 'secs' || e.unit === 'each_secs') {
    const h = holdRange(e, lvl);
    const each = e.unit === 'each_secs';
    repsText = `${range(h, ' s')}${each ? ' each side' : ''}`;
    workSec = ((h[0] + h[1]) / 2) * (each ? 2 : 1);
    if (e.pattern === 'mobility') { sets = 1; rest = 10; }
    else if (e.pattern === 'balance') { sets = 2; rest = 20; }
    else rest = Math.min(rest, 60);
  } else {
    const each = e.unit === 'each';
    // Load is fixed for bodyweight moves, so effort comes from reps — hypertrophy
    // works across ~6–30 reps taken close to failure (Schoenfeld 2017).
    if ((e.bw && e.level <= 1) || ['core_ext', 'core_rot', 'core_flex'].includes(e.pattern)) reps = [Math.max(reps[0], 10), Math.max(reps[1], 15)];
    if (e.pattern === 'balance') reps = [8, 10];
    if (e.id === 'mcgill_curlup') { repsText = '5–6 × 8-second holds'; workSec = 55; }
    else {
      repsText = `${range(reps)}${each ? ' each side' : ''}`;
      workSec = ((reps[0] + reps[1]) / 2) * 3 * (each ? 2 : 1);
    }
    if (e.bw && !NON_LOAD_PATTERNS.includes(e.pattern) && lvl >= 2) note = 'If you can do more than the top of the range, slow the lowering to 3 s, add a backpack, or switch to the harder variation.';
  }
  if (['core_ext', 'core_rot', 'core_flex'].includes(e.pattern)) rest = Math.min(rest, 60);
  return { sets, reps: repsText, restSec: rest, rpe: range(rpe), rir: range([10 - rpe[1], 10 - rpe[0]]), workSec, note };
}

function retime(entry) {
  entry.minutes = Math.max(1, Math.round((entry.sets * (entry.workSec + entry.restSec) - entry.restSec + SETUP_SEC) / 60));
}

// ---------------- day builders ----------------
function strengthEntry(e, slot, rx, a, alternatives) {
  const pm = PATTERN_MUSCLES[e.pattern];
  const entry = {
    exerciseId: e.id, name: e.name, kind: 'strength', pattern: e.pattern, group: pm.p[0] || e.pattern,
    muscles: pm.p, role: slot.role, pri: slot.pri,
    sets: rx.sets, reps: rx.reps, restSec: rx.restSec, rpe: rx.rpe, rir: rx.rir, unit: e.unit,
    cues: e.cues, note: rx.note, hasPose: CORE_CAM.has(e.cam) && e.cam === e.id, cameraId: e.cam || null,
    alternatives, workSec: rx.workSec, minutes: 0, calories: 0
  };
  retime(entry);
  return entry;
}

function pickInto(list, slot, a, goal, st, dayIdx, avail, usedToday, sessionKind) {
  const cands = candidatesFor(slot, a, goal, st, dayIdx, avail, usedToday);
  if (!cands.length) return false;
  const e = cands[0].e;
  const alternatives = cands.slice(1, 3).map((c) => ({ id: c.e.id, name: c.e.name, cameraId: c.e.cam || null }));
  usedToday.add(e.id);
  st.usedWeek.set(e.id, (st.usedWeek.get(e.id) || 0) + 1);
  list.push(strengthEntry(e, slot, prescribe(e, slot.role, a, goal, sessionKind), a, alternatives));
  return true;
}

function warmupMinutes(a) {
  const x = a.safety.ctx;
  const special = a.n.age >= 50 || x.asthma || a.m.bmiRaw >= 30 || x.pregnant;
  if (a.n.sessionMinutes <= 20) return special ? 5 : 4;
  if (special) return a.n.sessionMinutes <= 30 ? 6 : 8;
  return a.n.sessionMinutes <= 30 ? 5 : 6;
}
const cooldownMinutes = (a) => (a.n.sessionMinutes <= 20 ? 2 : a.n.sessionMinutes <= 30 ? 3 : 4);

function warmupFor(kind, a) {
  const lower = ['LOWER', 'LEGS'].includes(kind);
  const upper = ['UPPER', 'PUSH', 'PULL'].includes(kind);
  const pulse = a.safety.ctx.noHighImpact ? '3 min brisk marching or easy cycling' : '3 min easy jog, skipping or cycling';
  const w = [pulse];
  if (!upper) w.push('Leg swings × 10 each side', 'Hip circles × 10 each way', 'Bodyweight squats × 10');
  if (!lower) w.push('Arm circles × 10 each way', 'Wall push-ups × 10', 'Cat-cow × 8');
  if (a.safety.ctx.older && a.n.sessionMinutes < 30) w.push('Balance: single-leg stand, 20 s each side (hold a chair if needed)');
  w.push('1–2 light warm-up sets of your first exercise');
  return w;
}

function cooldownFor(entries) {
  const muscles = new Set(entries.flatMap((e) => e.muscles || []));
  const c = [];
  if (muscles.has('quads') || muscles.has('glutes')) c.push('Half-kneeling hip-flexor stretch — 30 s each side');
  if (muscles.has('hamstrings') || muscles.has('glutes')) c.push('Standing hamstring stretch — 30 s each side');
  if (muscles.has('chest') || muscles.has('shoulders')) c.push('Doorway chest stretch — 30 s each side');
  if (muscles.has('back')) c.push('Child’s pose — 45 s');
  c.push('Slow breathing — 1 min (in 4 s, out 6 s)');
  return c;
}

function cardioPool(a, avail, interval) {
  const x = a.safety.ctx;
  let pool = CARDIO.filter((c) => c.equip.every((q) => avail.has(q)));
  if (x.noHighImpact) pool = pool.filter((c) => c.impact !== 'high');
  if (x.knee || x.older) pool = pool.filter((c) => c.knee < 2);
  if (!interval) pool = pool.filter((c) => !c.intervalOnly);
  if (x.pregnant) pool = pool.filter((c) => ['brisk_walk', 'low_impact_cardio', 'stationary_bike', 'elliptical'].includes(c.id));
  if (x.clearance) pool = pool.filter((c) => c.id === 'brisk_walk' || c.id === 'stationary_bike');
  if (a.n.equipment === 'gym') {
    const machines = pool.filter((c) => c.equip.includes('machine'));
    if (machines.length) pool = machines;
  }
  return pool.length ? pool : CARDIO.filter((c) => c.id === 'brisk_walk');
}

function cardioEntry(kind, a, avail, st, budget) {
  const n = a.n;
  const z = a.m.hrZones;
  const kg = n.weightKg;
  const interval = kind === 'CARDIO_INTERVAL' || kind === 'FINISHER_INTERVAL';
  const pool = cardioPool(a, avail, interval);
  const mod = pool[st.cardioIdx++ % pool.length];
  const zone2Met = (mod.met.easy + mod.met.mod) / 2;
  const bpm = (r) => `${r[0]}–${r[1]} bpm`;
  const base = { exerciseId: mod.id, kind: 'cardio', pattern: 'cardio', group: 'cardio', muscles: [], sets: 1, restSec: 0, hasPose: false, cameraId: null, alternatives: pool.filter((p) => p.id !== mod.id).slice(0, 2).map((p) => ({ id: p.id, name: p.name, cameraId: null })) };

  if (kind === 'CARDIO_INTERVAL' || kind === 'FINISHER_INTERVAL') {
    const vig = a.intensity.allowed === 'vigorous';
    const hard = vig ? (n.level === 1 ? 0.5 : 1) : 3;
    const easy = vig ? (n.level === 1 ? 1.5 : 2) : 2;
    const roundMin = hard + easy;
    const overhead = kind === 'FINISHER_INTERVAL' ? 2 : 10;
    const rounds = clamp(Math.floor((budget - overhead) / roundMin), kind === 'FINISHER_INTERVAL' ? 2 : 3, 10);
    const minutes = Math.round(rounds * roundMin + overhead);
    const hardMet = vig ? mod.met.hard : (mod.met.mod + mod.met.hard) / 2;
    const kcal = netKcal(hardMet, kg, rounds * hard) + netKcal(mod.met.easy, kg, rounds * easy + overhead);
    const hardTxt = hard < 1 ? `${hard * 60} s` : `${hard} min`;
    return { ...base, name: `${mod.name} — intervals`, sets: rounds,
      reps: `${rounds} × (${hardTxt} ${vig ? 'hard' : 'brisk'} / ${easy} min easy)`,
      rpe: vig ? '8–9 on the hard parts' : '6–7 on the brisk parts',
      hr: vig ? bpm(z.interval) : bpm(z.tempo),
      detail: kind === 'FINISHER_INTERVAL' ? 'Straight after your last set.' : '5 min easy warm-up first and 5 min easy cool-down after.',
      minutes, calories: kcal };
  }
  if (kind === 'CARDIO_TEMPO') {
    const work = clamp(budget - 10, 10, 30);
    return { ...base, name: `${mod.name} — tempo`, reps: `${work} min comfortably hard`, rpe: '6–7 (short phrases only)', hr: bpm(z.tempo),
      detail: '5 min easy before and after.', minutes: work + 10,
      calories: netKcal((mod.met.mod + mod.met.hard) / 2, kg, work) + netKcal(mod.met.easy, kg, 10) };
  }
  if (kind === 'CARDIO_LONG') {
    const work = clamp(budget, Math.min(30, budget), 90);
    return { ...base, name: `${mod.name} — long & easy`, reps: `${work} min easy`, rpe: '3–4 (you can chat in full sentences)', hr: bpm(z.zone2),
      detail: 'Keep it conversational the whole way — this builds endurance and burns fat.', minutes: work, calories: netKcal(zone2Met, kg, work) };
  }
  if (kind === 'WALK') {
    const work = clamp(budget, 15, 30);
    return { ...base, exerciseId: 'brisk_walk', name: 'Brisk Walk', reps: `${work} min easy–brisk`, rpe: '3–4', hr: bpm(z.zone2),
      detail: a.safety.ctx.diabetes ? 'A walk after a meal is especially good for blood sugar.' : 'Outdoors or on a treadmill.', minutes: work, calories: netKcal(4.0, kg, work) };
  }
  // CARDIO_EASY / FINISHER_EASY
  const work = kind === 'FINISHER_EASY' ? clamp(budget, 8, 20) : clamp(budget - 5, 15, 60);
  return { ...base, name: `${mod.name} — zone 2`, reps: `${work} min easy`, rpe: '3–4 (you can chat in full sentences)', hr: bpm(z.zone2),
    detail: kind === 'FINISHER_EASY' ? 'Straight after your weights — steady and easy.' : 'Steady, conversational pace.',
    minutes: work, calories: netKcal(zone2Met, kg, work) };
}

function mobilityEntries(a, avail, count, usedToday) {
  const slot = S('mobility', 'acc', 6);
  const pool = EXERCISES.filter((e) => e.pattern === 'mobility' && eligible(e, a, avail) && !usedToday.has(e.id));
  return pool.slice(0, count).map((e) => {
    usedToday.add(e.id);
    return strengthEntry(e, slot, prescribe(e, 'acc', a, 'general_fitness', 'MOBILITY'), a, []);
  });
}

function balanceEntries(a, avail, st, dayIdx, usedToday, list, count = 2) {
  const slot = S('balance', 'acc', 2);
  for (let k = 0; k < count; k++) pickInto(list, slot, a, 'general_fitness', st, dayIdx + k, avail, usedToday, 'BALANCE');
}

function finalizeCalories(entries, a) {
  const kg = a.n.weightKg;
  const met = STRENGTH_MET[a.intensity.rank];
  for (const e of entries) {
    if (e.kind !== 'strength') continue;
    const m = ['mobility', 'balance', 'pelvic'].includes(e.pattern) ? 2.5 : met;
    e.calories = netKcal(m, kg, e.minutes);
  }
}

// Fit a session into the user's time: trim accessory sets, shorten long rests
// (pairing moves as supersets), drop the lowest-priority accessories, and only
// then take sets off the main lifts.
function fitToTime(entries, budget, fixedMin, goal, slack = 2) {
  const total = () => fixedMin + sum(entries, (e) => e.minutes);
  const strength = () => entries.filter((e) => e.kind === 'strength' && !['mobility', 'pelvic', 'balance'].includes(e.pattern));
  const minRest = (e) => (e.role === 'main' ? (goal === 'strength' ? 120 : 60) : 45);
  let guard = 0;
  while (total() > budget + slack && guard++ < 60) {
    const accs = strength().filter((e) => e.role === 'acc' && e.sets > 2).sort((p, q) => q.pri - p.pri);
    if (accs.length) { accs[0].sets -= 1; retime(accs[0]); continue; }
    const longRest = strength().filter((e) => e.restSec - 15 >= minRest(e)).sort((p, q) => q.restSec - p.restSec);
    if (longRest.length && longRest[0].restSec > 60) { longRest[0].restSec -= 15; longRest[0].superset = true; retime(longRest[0]); continue; }
    const droppable = strength().filter((e) => e.role === 'acc').sort((p, q) => q.pri - p.pri);
    const minKeep = budget <= 25 ? 3 : 4;
    if (droppable.length && strength().length > minKeep) { entries.splice(entries.indexOf(droppable[0]), 1); continue; }
    if (longRest.length) { longRest[0].restSec -= 15; longRest[0].superset = true; retime(longRest[0]); continue; }
    const mains = strength().filter((e) => e.sets > 2).sort((p, q) => q.sets - p.sets);
    if (mains.length) { mains[0].sets -= 1; retime(mains[0]); continue; }
    if (droppable.length && strength().length > 2) { entries.splice(entries.indexOf(droppable[0]), 1); continue; }
    break;
  }
}

// Cardio before extra sets: fat loss, recomposition, general health, and anyone
// carrying excess weight (cardiometabolic benefit, WHO 2020).
function aerobicPriority(a, goal) {
  return ['fat_loss', 'recomp', 'general_fitness', 'endurance'].includes(goal)
    || ['central', 'overweight', 'obese1', 'obese2', 'obese3'].includes(a.body) || a.safety.ctx.diabetes || a.safety.ctx.hypertension;
}

function buildStrengthDay(kind, dayIdx, a, goal, avail, st) {
  const variants = SESSIONS[kind];
  const vi = (st.variantCount[kind] = (st.variantCount[kind] || 0) + 1) - 1;
  const short = a.n.sessionMinutes < 30;
  const slots = variants[vi % variants.length].filter((s) => !(short && s.p.includes('balance')));
  const usedToday = new Set();
  const entries = [];
  for (const slot of slots) pickInto(entries, slot, a, goal, st, dayIdx, avail, usedToday, kind);
  // Too few exercises (equipment / injury limits) → fill from joint-friendly patterns.
  for (const p of FILLER_PATTERNS) {
    if (entries.length >= 4) break;
    pickInto(entries, S(p, 'acc', 4), a, goal, st, dayIdx, avail, usedToday, kind);
  }
  const warm = warmupMinutes(a);
  const cool = cooldownMinutes(a);
  let budget = a.n.sessionMinutes;
  if (kind === 'GENTLE' && budget >= 30) {
    budget = Math.min(budget, 40);
    const wm = clamp(budget - 15, 5, 10);
    const walk = cardioEntry('WALK', a, avail, st, wm);
    walk.minutes = wm;
    walk.reps = `${wm} min easy`;
    walk.calories = netKcal(4.0, a.n.weightKg, wm);
    entries.push(walk);
  }
  const balanceReserve = a.safety.ctx.older && !short ? 4 : 0;
  const reserve = aerobicPriority(a, goal) && kind !== 'GENTLE' && kind !== 'PRENATAL' && budget >= 40 ? (budget >= 60 ? 15 : 10) : 0;
  fitToTime(entries, budget - reserve - balanceReserve, warm + cool, goal, reserve || balanceReserve ? 0 : 2);
  if (a.safety.ctx.older && !short) balanceEntries(a, avail, st, dayIdx, usedToday, entries);
  if (goal === 'fat_loss' && kind !== 'GENTLE' && kind !== 'PRENATAL') {
    const spare = budget - (warm + cool + sum(entries, (e) => e.minutes));
    if (spare >= 8) {
      const useIntervals = a.intensity.allowed === 'vigorous' && spare >= 10;
      entries.push(cardioEntry(useIntervals ? 'FINISHER_INTERVAL' : 'FINISHER_EASY', a, avail, st, Math.min(spare, useIntervals ? 14 : 20)));
    }
  }
  finalizeCalories(entries, a);
  const info = KIND_INFO[kind];
  return {
    day: DAY_NAMES[dayIdx], type: info.type, kind: 'strength', session: kind, focus: info.focus,
    warmup: warmupFor(kind, a), warmupMin: warm, exercises: entries, cooldown: cooldownFor(entries), cooldownMin: cool,
    notes: []
  };
}

function buildCardioDay(kind, dayIdx, a, goal, avail, st) {
  const budget = a.n.sessionMinutes;
  const entries = [cardioEntry(kind, a, avail, st, kind === 'WALK' ? Math.min(budget, 30) : budget)];
  const usedToday = new Set();
  // A short core block after easy cardio when there is time.
  if (kind === 'CARDIO_EASY' && budget >= 45 && !a.safety.ctx.clearance) {
    const core = [];
    pickInto(core, S('core_ext', 'acc', 5), a, goal, st, dayIdx, avail, usedToday, kind);
    pickInto(core, S('core_rot', 'acc', 5), a, goal, st, dayIdx, avail, usedToday, kind);
    for (const c of core) { c.sets = 2; retime(c); }
    entries[0].minutes = Math.max(15, entries[0].minutes - sum(core, (c) => c.minutes));
    entries[0].reps = entries[0].reps.replace(/^\d+/, String(entries[0].minutes));
    const mod = CARDIO.find((c) => c.id === entries[0].exerciseId) || { met: { easy: 4, mod: 5 } };
    entries[0].calories = netKcal((mod.met.easy + mod.met.mod) / 2, a.n.weightKg, entries[0].minutes);
    entries.push(...core);
  }
  if (a.safety.ctx.older) {
    balanceEntries(a, avail, st, dayIdx, usedToday, entries);
    const over = sum(entries, (e) => e.minutes) - budget;
    const c = entries[0];
    if (over > 0 && c.minutes - over >= 10) {
      const mod = CARDIO.find((q) => q.id === c.exerciseId) || { met: { easy: 4, mod: 5 } };
      const old = c.minutes;
      c.minutes -= over;
      c.reps = c.reps.replace(new RegExp(`^${old}`), String(c.minutes));
      c.calories = Math.round(c.calories * (c.minutes / old));
    }
  }
  finalizeCalories(entries, a);
  const info = KIND_INFO[kind];
  const optional = st.addedWalks.has(dayIdx);
  return {
    day: DAY_NAMES[dayIdx], type: info.type, kind: 'cardio', session: kind, focus: optional ? 'Easy walk (keeps blood sugar steady between training days)' : info.focus,
    optional, warmup: [], warmupMin: 0, exercises: entries, cooldown: [], cooldownMin: 0, notes: []
  };
}

function buildMobilityDay(kind, dayIdx, a, goal, avail, st) {
  const usedToday = new Set();
  const entries = [];
  const budget = a.n.sessionMinutes;
  if (kind === 'RECOVERY') {
    const wm = clamp(budget - 10, 10, 20);
    const walk = cardioEntry('WALK', a, avail, st, 15);
    walk.minutes = wm;
    walk.reps = `${wm} min easy`;
    walk.calories = netKcal(4.0, a.n.weightKg, wm);
    entries.push(walk);
    entries.push(...mobilityEntries(a, avail, budget <= 20 ? 3 : 5, usedToday));
  } else {
    entries.push(...mobilityEntries(a, avail, 6, usedToday));
    pickInto(entries, S('core_ext', 'acc', 5), a, goal, st, dayIdx, avail, usedToday, kind);
    pickInto(entries, S('core_rot', 'acc', 5), a, goal, st, dayIdx, avail, usedToday, kind);
    if (a.safety.ctx.pregnant) pickInto(entries, S('pelvic', 'acc', 1), a, goal, st, dayIdx, avail, usedToday, kind);
  }
  if (a.safety.ctx.older) balanceEntries(a, avail, st, dayIdx, usedToday, entries);
  // Trim stretches (never the balance or pelvic-floor work) to fit the session.
  while (sum(entries, (e) => e.minutes) > budget + 1) {
    const idx = entries.map((e) => e.pattern).lastIndexOf('mobility');
    if (idx < 0 || entries.filter((e) => e.pattern === 'mobility').length <= 3) break;
    entries.splice(idx, 1);
  }
  finalizeCalories(entries, a);
  const info = KIND_INFO[kind];
  return { day: DAY_NAMES[dayIdx], type: info.type, kind: 'mobility', session: kind, focus: info.focus, warmup: [], warmupMin: 0, exercises: entries, cooldown: [], cooldownMin: 0, notes: [] };
}

// ---------------- week structure ----------------
function weekSequence(a, goal) {
  const n = a.n;
  const x = a.safety.ctx;
  const D = n.daysPerWeek;
  let seq;
  if (x.clearance) seq = ['WALK', 'GENTLE', 'WALK', 'GENTLE', 'WALK', 'GENTLE', 'WALK'].slice(0, D);
  else if (x.pregnant) seq = ['PRENATAL', 'CARDIO_EASY', 'PRENATAL', 'MOBILITY', 'CARDIO_EASY', 'PRENATAL', 'RECOVERY'].slice(0, D);
  else {
    const t = WEEK_TEMPLATES[TEMPLATE_KEY[goal] || 'general'][D];
    seq = typeof t === 'function' ? t(n.level) : t.slice();
  }
  if (a.intensity.allowed === 'light') seq = seq.map((s) => (s === 'CARDIO_INTERVAL' || s === 'CARDIO_TEMPO' ? 'CARDIO_EASY' : s));
  const week = Array(7).fill('REST');
  DAY_SLOTS[D].forEach((dayIdx, i) => { week[dayIdx] = seq[i]; });

  const added = new Set();
  // Type 2 diabetes: never more than 2 consecutive days without activity (ADA).
  if (x.diabetes) {
    for (let guard = 0; guard < 7; guard++) {
      let best = null;
      for (let start = 0; start < 7; start++) {
        if (week[start] !== 'REST' || week[(start + 6) % 7] === 'REST') continue;
        let len = 0;
        while (len < 7 && week[(start + len) % 7] === 'REST') len++;
        if (len >= 3 && (!best || len > best.len)) best = { start, len };
      }
      if (!best) break;
      const idx = (best.start + Math.floor(best.len / 2)) % 7;
      week[idx] = 'WALK';
      added.add(idx);
    }
  }
  // Older adults: balance on ≥3 days (WHO) — add short mobility/balance days.
  if (x.older) {
    const hasBalance = () => week.filter((k) => k !== 'REST' && k !== 'WALK').length;
    for (const idx of [2, 6, 4, 0, 5, 1, 3]) {
      if (hasBalance() >= 3) break;
      if (week[idx] === 'REST') { week[idx] = 'MOBILITY'; added.add(idx); }
    }
  }
  return { week, added };
}

// ---------------- volume balancing ----------------
function weeklySets(days) {
  const sets = Object.fromEntries(ALL_MUSCLES.map((m) => [m, 0]));
  for (const d of days) {
    for (const e of d.exercises || []) {
      if (e.kind !== 'strength') continue;
      const pm = PATTERN_MUSCLES[e.pattern];
      if (!pm) continue;
      pm.p.forEach((m) => { if (m in sets) sets[m] += e.sets; });
      pm.s.forEach((m) => { if (m in sets) sets[m] += e.sets * 0.5; });
    }
  }
  for (const m of ALL_MUSCLES) sets[m] = Math.round(sets[m] * 2) / 2;
  return sets;
}

function balanceVolume(days, a, goal) {
  const key = GOAL_SCHEME[goal] || 'general';
  const [minT, maxT] = VOLUME_TARGETS[key][a.n.level - 1];
  if (a.safety.ctx.clearance || a.safety.ctx.pregnant) return [minT, maxT];
  const budget = a.n.sessionMinutes;
  const dayTime = (d) => d.warmupMin + d.cooldownMin + sum(d.exercises, (e) => e.minutes);
  for (let guard = 0; guard < 60; guard++) {
    const sets = weeklySets(days);
    const low = BIG_MUSCLES.filter((m) => sets[m] < minT).sort((p, q) => sets[p] - sets[q]);
    if (!low.length) break;
    let added = false;
    for (const m of low) {
      for (const d of days) {
        if (d.kind !== 'strength') continue;
        const ex = d.exercises
          .filter((e) => e.kind === 'strength' && PATTERN_MUSCLES[e.pattern]?.p.includes(m) && e.sets < (e.role === 'main' ? 5 : 4))
          .sort((p, q) => p.sets - q.sets)[0];
        if (!ex) continue;
        const before = ex.minutes;
        ex.sets += 1;
        retime(ex);
        if (dayTime(d) > budget + 2) { ex.sets -= 1; ex.minutes = before; continue; }
        added = true;
        break;
      }
      if (added) break;
    }
    if (!added) break;
  }
  // Trim anything far above the useful ceiling.
  for (let guard = 0; guard < 40; guard++) {
    const sets = weeklySets(days);
    const high = BIG_MUSCLES.find((m) => m !== 'glutes' && sets[m] > maxT + 4);
    if (!high) break;
    const ex = days.flatMap((d) => d.exercises).filter((e) => e.kind === 'strength' && e.role === 'acc' && PATTERN_MUSCLES[e.pattern]?.p.includes(high) && e.sets > 2).sort((p, q) => q.sets - p.sets || p.pri - q.pri)[0];
    if (!ex) break;
    ex.sets -= 1;
    retime(ex);
  }
  for (const d of days) finalizeCalories(d.exercises, a);
  return [minT, maxT];
}

// WHO: ≥150 min moderate aerobic a week. Where the week's cardio falls short,
// spend spare session time on an easy zone-2 finisher (upper-body days first,
// so leg training isn't blunted).
const aerobicMinutes = (days) => sum(days.flatMap((d) => d.exercises || []).filter((e) => e.kind === 'cardio'), (e) => e.minutes);
function addAerobicFinishers(days, a, avail, st) {
  if (a.safety.ctx.clearance) return;
  const order = ['UPPER', 'PUSH', 'PULL', 'FULL', 'PRENATAL', 'LOWER', 'LEGS'];
  const candidates = days.filter((d) => d.kind === 'strength' && order.includes(d.session) && !d.exercises.some((e) => e.kind === 'cardio'))
    .sort((p, q) => order.indexOf(p.session) - order.indexOf(q.session));
  for (const d of candidates) {
    if (aerobicMinutes(days) >= 150) break;
    const spare = a.n.sessionMinutes - (d.warmupMin + d.cooldownMin + sum(d.exercises, (e) => e.minutes));
    if (spare < 8) continue;
    d.exercises.push(cardioEntry('FINISHER_EASY', a, avail, st, Math.min(spare, 20)));
  }
}

// ---------------- summary ----------------
function stepsTarget(a, goal) {
  const x = a.safety.ctx;
  if (x.clearance) return 5000;
  const base = { sedentary: 7000, light: 8000, moderate: 9000, active: 10000, very_active: 10000 }[a.n.activityLevel];
  let t = base + (goal === 'fat_loss' ? 1500 : 0);
  if (x.veryOld || x.severeObese) t = Math.min(t, 7000);
  if (x.pregnant) t = Math.min(t, 8000);
  return Math.min(12000, t);
}

function summarize(days, a, goal, volumeTarget) {
  let moderateMin = 0;
  let vigorousMin = 0;
  for (const d of days) {
    for (const e of d.exercises || []) {
      if (e.kind !== 'cardio') continue;
      if (/intervals/.test(e.name) && a.intensity.allowed === 'vigorous') { vigorousMin += Math.round(e.minutes * 0.4); moderateMin += Math.round(e.minutes * 0.6); }
      else moderateMin += e.minutes;
    }
  }
  const strengthDays = days.filter((d) => d.kind === 'strength').length;
  const aerobicEq = moderateMin + 2 * vigorousMin;
  const restDays = days.filter((d) => d.kind === 'rest').length;
  const notes = [];
  let walkMin = 0;
  if (aerobicEq < 150 && restDays > 0) {
    walkMin = clamp(Math.ceil((150 - aerobicEq) / restDays / 5) * 5, 15, 45);
    notes.push(`To reach the WHO target of 150 active minutes a week, add a ${walkMin}-minute brisk walk on rest days.`);
  }
  if (aerobicEq + walkMin * restDays < 150) notes.push('Brisk walking counts too: a 10-minute walk after meals or hitting your daily step target closes the gap to 150 minutes.');
  if (strengthDays < 2 && !a.safety.ctx.clearance) notes.push('WHO recommends strength training on at least 2 days a week — add a second session when you can.');
  return {
    trainingDays: days.filter((d) => d.kind !== 'rest' && !d.optional).length,
    strengthDays,
    cardioDays: days.filter((d) => d.kind === 'cardio').length,
    aerobicMinutes: moderateMin,
    vigorousMinutes: vigorousMin,
    aerobicEquivalent: aerobicEq,
    meetsWhoAerobic: aerobicEq >= 150,
    meetsWhoAerobicWithWalks: aerobicEq + walkMin * restDays >= 150,
    meetsWhoStrength: strengthDays >= 2,
    setsPerMuscle: weeklySets(days),
    volumeTarget,
    estWeeklyBurn: sum(days, (d) => d.dayBurn || 0),
    stepsTarget: stepsTarget(a, goal),
    restDayWalkMin: walkMin,
    notes
  };
}

function progressionFor(a, goal) {
  const lvl = a.n.level;
  const x = a.safety.ctx;
  if (x.clearance) {
    return [
      { week: 'Now', focus: 'Walk and do the gentle sessions only. Book a doctor visit and share this plan.' },
      { week: 'After clearance', focus: 'Update your health answers in FitFix — your plan will unlock normal intensity.' }
    ];
  }
  const p = [
    { week: 'Week 1', focus: 'Learn the movements. Choose weights you could lift 3–4 more times (RPE ~6). Keep cardio at the easy end.' },
    { week: 'Week 2', focus: 'Train at the written effort (RPE) and log every set — weight × reps.' },
    { week: 'Week 3', focus: 'Progress: once you hit the top of the rep range on every set, add 2.5–5% load (or move to the harder variation). Add 5 minutes or 1 interval to one cardio session.' },
    lvl >= 2
      ? { week: 'Week 4', focus: 'Deload: same weights, about one-third fewer sets, to recover and lock in gains. Then repeat the cycle a little heavier.' }
      : { week: 'Week 4', focus: 'Keep progressing. Re-test your max push-ups and plank hold to see how far you’ve come.' }
  ];
  if (goal === 'strength') p.push({ week: 'Every 4 weeks', focus: 'Re-check your working weights on the main lifts with a hard set of 3–5 (never a true 1-rep max unless supervised).' });
  return p;
}

function restFocus(a, goal, walkMin) {
  if (a.safety.ctx.teen) return 'Rest — active play or sport is great (aim for 60 active minutes a day)';
  if (walkMin) return `Rest — or a ${walkMin}-min brisk walk`;
  if (goal === 'fat_loss') return 'Rest — keep your daily steps up';
  return 'Rest / 20-min easy walk';
}

// ---------------- top-level ----------------
function buildWorkoutPlan(a, goal) {
  const avail = EQUIP_SETS[a.n.equipment];
  const { week, added } = weekSequence(a, goal);
  const st = { usedWeek: new Map(), variantCount: {}, cardioIdx: 0, addedWalks: added };
  const days = week.map((kind, i) => {
    if (kind === 'REST') return { day: DAY_NAMES[i], type: 'Rest', kind: 'rest', session: 'REST', focus: '', exercises: [], warmup: [], cooldown: [], warmupMin: 0, cooldownMin: 0, notes: [] };
    if (KIND_INFO[kind].kind === 'strength') return buildStrengthDay(kind, i, a, goal, avail, st);
    if (KIND_INFO[kind].kind === 'cardio') return buildCardioDay(kind, i, a, goal, avail, st);
    return buildMobilityDay(kind, i, a, goal, avail, st);
  });
  for (const i of added) if (days[i].kind === 'mobility') { days[i].optional = true; days[i].focus = 'Short balance & mobility session (15–20 min)'; }
  let volumeTarget;
  if (aerobicPriority(a, goal)) {
    addAerobicFinishers(days, a, avail, st);
    volumeTarget = balanceVolume(days, a, goal);
  } else {
    volumeTarget = balanceVolume(days, a, goal);
    addAerobicFinishers(days, a, avail, st);
  }
  for (const d of days) {
    const warmKcal = netKcal(3.0, a.n.weightKg, d.warmupMin + d.cooldownMin);
    d.durationMin = d.warmupMin + d.cooldownMin + sum(d.exercises, (e) => e.minutes);
    d.dayBurn = sum(d.exercises, (e) => e.calories || 0) + (d.exercises.length ? warmKcal : 0);
    d.intensity = d.kind === 'rest' ? null : a.intensity.allowed;
    for (const e of d.exercises) delete e.workSec;
  }
  const summary = summarize(days, a, goal, volumeTarget);
  for (const d of days) if (d.kind === 'rest') d.focus = restFocus(a, goal, summary.restDayWalkMin);
  return { days, summary, progression: progressionFor(a, goal) };
}

module.exports = { buildWorkoutPlan, EQUIP_SETS, PATTERN_MUSCLES, eligible, weekSequence, weeklySets };
