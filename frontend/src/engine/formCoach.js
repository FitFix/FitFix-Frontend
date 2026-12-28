// Live form feedback for on-device tracking. Pure; no DOM, no React.
//
// The old feedback (ExerciseLogic.formCorrection, still used by the cloud
// fallback) read one joint angle against fixed thresholds. Checked against
// real workout clips it was wrong most of the time: "Lower your chest" at the
// top of every push-up, "Keep driving to lockout" while locked out, "Good
// form" on half squats. Two reasons: a single angle can't tell which way the
// person is moving, and the joint that is counted is not always the one that
// shows the fault.
//
// Here feedback has two parts:
// 1. Phase cues from the rep counter's progress (0 = start position,
//    1 = worked position): what to do next at the start, on the way, at the
//    turning point and on the way back. These are instructions (cyan) or
//    confirmations (green) and never claim a fault.
// 2. Posture checks that were measured on real clips and separate good from
//    bad reps (thresholds in the comments). Only these say something is wrong
//    (yellow / red).
//
// Feedback: { message, color, ok? }. `ok` false means "form broken" (a plank
// hold stops timing); a yellow tip with ok true is a nudge, not a fault.

import { POSE_INDEX } from '../vision/landmarks.js';

const CYAN = '#00E5FF';
const GREEN = 'green';
const YELLOW = 'yellow';
const RED = 'red';

const VIS = 0.5;          // landmark visibility needed for a posture check
const REP_ON = 0.3;       // progress that starts a rep
const REP_OFF = 0.2;      // progress that ends it (back at the start)
const TOP = 0.8;          // at or past the worked position
const TURN = 0.12;        // dropped this far below the rep's peak: on the way back
const VERDICT_MS = 1800;  // how long a "last rep" verdict stays up

const fb = (message, color = CYAN, ok) => (ok === undefined ? { message, color } : { message, color, ok });

const img = (pose, name) => pose.image?.[POSE_INDEX[name]];
const wld = (pose, name) => pose.world?.[POSE_INDEX[name]];
const seen = (pose, ...names) => names.every((n) => (img(pose, n)?.visibility ?? 0) >= VIS);
const deg = (r) => (r * 180) / Math.PI;

/** Angle (deg) at b between b->a and b->c, from world (3D) points. */
function angleAt(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const nu = Math.hypot(...u);
  const nv = Math.hypot(...v);
  if (!nu || !nv) return null;
  return deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv)))));
}

/**
 * Thigh angle below horizontal (deg) from world points: ~80 standing,
 * 0 = thigh parallel to the floor, negative = below parallel. Measured on
 * clips: half squats bottom out at 32-45, deep squats at -2..28.
 */
function thighAngle(pose, side) {
  if (!seen(pose, `${side}_hip`, `${side}_knee`)) return null;
  const h = wld(pose, `${side}_hip`);
  const k = wld(pose, `${side}_knee`);
  if (!h || !k) return null;
  const len = Math.hypot(k.x - h.x, k.y - h.y, k.z - h.z);
  return len ? deg(Math.asin(Math.max(-1, Math.min(1, (k.y - h.y) / len)))) : null;
}

/** Torso lean from vertical (deg), hips -> shoulders, world points. */
function torsoLean(pose) {
  const n = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];
  if (!seen(pose, ...n)) return null;
  const [ls, rs, lh, rh] = n.map((x) => wld(pose, x));
  if (!ls || !rs || !lh || !rh) return null;
  const v = [(ls.x + rs.x - lh.x - rh.x) / 2, (ls.y + rs.y - lh.y - rh.y) / 2, (ls.z + rs.z - lh.z - rh.z) / 2];
  const len = Math.hypot(...v);
  return len ? deg(Math.acos(Math.max(-1, Math.min(1, -v[1] / len)))) : null;
}

/**
 * Hip height relative to the shoulder-ankle line, in body lengths, image
 * points (aspect-corrected): + = hips below the line (sag), - = above (pike).
 * Measured: straight planks and push-ups -0.02..+0.06 (feet cropped and a
 * low camera: up to +0.09); a visible mild pike -0.05..-0.06.
 */
function hipLine(pose) {
  const n = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_ankle', 'right_ankle'];
  const p = n.map((x) => img(pose, x));
  if (p.some((x) => !x)) return null;
  const mid = (a, b) => ({ x: ((a.x + b.x) / 2) * (pose.aspect || 1), y: (a.y + b.y) / 2, v: Math.max(a.visibility ?? 0, b.visibility ?? 0) });
  const s = mid(p[0], p[1]);
  const h = mid(p[2], p[3]);
  const a = mid(p[4], p[5]);
  if (s.v < VIS || h.v < VIS || a.v < VIS) return null; // ankles guessed: no claim
  const L2 = (a.x - s.x) ** 2 + (a.y - s.y) ** 2;
  if (L2 < 1e-6) return null;
  const t = ((h.x - s.x) * (a.x - s.x) + (h.y - s.y) * (a.y - s.y)) / L2;
  const lineY = s.y + t * (a.y - s.y);
  return (h.y - lineY) / Math.sqrt(L2);
}

/**
 * Is the mouth above both wrists (chin over the bar)? Null when the wrists or
 * face aren't seen. Measured on a pull-up clip: every top +0.05..+0.08 of the
 * image above, every hang -0.08..-0.12 below.
 */
function chinOverBar(pose) {
  if (!seen(pose, 'left_wrist', 'right_wrist', 'mouth_left', 'mouth_right')) return null;
  const mouth = (img(pose, 'mouth_left').y + img(pose, 'mouth_right').y) / 2;
  const wrists = (img(pose, 'left_wrist').y + img(pose, 'right_wrist').y) / 2;
  return mouth < wrists;
}

/** Highest upper-arm elevation (deg, hip-shoulder-elbow) of the seen arms. */
function armRaise(pose) {
  let best = null;
  for (const side of ['left', 'right']) {
    if (!seen(pose, `${side}_hip`, `${side}_shoulder`, `${side}_elbow`)) continue;
    const a = angleAt(wld(pose, `${side}_hip`), wld(pose, `${side}_shoulder`), wld(pose, `${side}_elbow`));
    if (a != null) best = best == null ? a : Math.max(best, a);
  }
  return best;
}

const lowest = (...xs) => {
  const v = xs.filter((x) => x != null);
  return v.length ? Math.min(...v) : null;
};
const highest = (...xs) => {
  const v = xs.filter((x) => x != null);
  return v.length ? Math.max(...v) : null;
};

/** 3D angle at `b` on one side (deg), or null when a joint isn't seen. */
function sideAngle(pose, side, a, b, c) {
  const n = [a, b, c].map((j) => `${side}_${j}`);
  if (!seen(pose, ...n)) return null;
  const [pa, pb, pc] = n.map((x) => wld(pose, x));
  return pa && pb && pc ? angleAt(pa, pb, pc) : null;
}
/** The same angle on both sides: [left, right] (null where not seen). */
const bothSides = (pose, a, b, c) => [sideAngle(pose, 'left', a, b, c), sideAngle(pose, 'right', a, b, c)];

/**
 * How far one foot is off the floor (m, world points): the height difference
 * between the ankles. Standing on both feet reads ~0-0.03.
 */
function footLift(pose) {
  if (!seen(pose, 'left_ankle', 'right_ankle')) return null;
  const l = wld(pose, 'left_ankle');
  const r = wld(pose, 'right_ankle');
  return l && r ? Math.abs(l.y - r.y) : null;
}

/**
 * Sideways distance between the feet along the hip line, in hip widths
 * (world points): ~1 standing normally, ~0 with the feet in one line.
 */
function footLine(pose) {
  const n = ['left_ankle', 'right_ankle', 'left_hip', 'right_hip'];
  if (!seen(pose, ...n)) return null;
  const [la, ra, lh, rh] = n.map((x) => wld(pose, x));
  if (!la || !ra || !lh || !rh) return null;
  const ax = [rh.x - lh.x, 0, rh.z - lh.z];
  const w = Math.hypot(...ax);
  if (w < 1e-4) return null;
  return Math.abs(((ra.x - la.x) * ax[0] + (ra.z - la.z) * ax[2]) / w) / w;
}

/** Angle between the thighs (deg, world points): ~10 seated normally, 30+ legs crossed or opened. */
function thighSpread(pose) {
  const n = ['left_hip', 'left_knee', 'right_hip', 'right_knee'];
  if (!seen(pose, ...n)) return null;
  const [lh, lk, rh, rk] = n.map((x) => wld(pose, x));
  if (!lh || !lk || !rh || !rk) return null;
  const u = [lk.x - lh.x, lk.y - lh.y, lk.z - lh.z];
  const v = [rk.x - rh.x, rk.y - rh.y, rk.z - rh.z];
  const nu = Math.hypot(...u);
  const nv = Math.hypot(...v);
  if (!nu || !nv) return null;
  return deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv)))));
}

/** Phase cues only: start, on the way, at the worked position, on the way back. */
const phases = (rest, going, top, back) => ({ rest: fb(rest), going: fb(going), top: () => fb(top, GREEN), back: fb(back) });
const HOLD = (message) => fb(message, GREEN);
const NOT_YET = (message) => fb(message, YELLOW, false);

// Per exercise: phase cues, and optional measure / fault / top / back /
// verdict hooks. `rep` is scratch memory for the current rep.
const RULES = {
  squat: {
    rest: fb('Sit back and down'),
    going: fb('Hips back, chest up'),
    measure: (pose) => ({ thigh: lowest(thighAngle(pose, 'left'), thighAngle(pose, 'right')), lean: torsoLean(pose) }),
    track: (rep, m) => {
      if (m.thigh != null) rep.thigh = rep.thigh == null ? m.thigh : Math.min(rep.thigh, m.thigh);
    },
    // Measured at the bottom: 37-53 deg; folding past 60 loads the lower back.
    fault: (m, p) => (p >= 0.5 && m.lean != null && m.lean > 60 ? fb('Chest up — don\'t fold forward', YELLOW) : null),
    top: (m) => {
      if (m.thigh == null) return fb('Good depth — drive up');
      if (m.thigh <= 22) return fb('Great depth!', GREEN);
      if (m.thigh > 30) return fb('Lower — thighs to parallel', YELLOW);
      return fb('Almost parallel — a bit lower');
    },
    back: fb('Drive up through your heels'),
    verdict: (rep) => {
      if (rep.thigh == null) return null;
      if (rep.thigh > 30) return fb('Go deeper next rep — thighs to parallel', YELLOW);
      if (rep.thigh <= 22) return fb('Great depth!', GREEN);
      return null;
    }
  },
  pushup: {
    rest: fb('Lower your chest to the floor'),
    going: fb('Keep lowering — elbows at 45°'),
    measure: (pose) => ({ hip: hipLine(pose) }),
    fault: (m) => {
      if (m.hip == null) return null;
      if (m.hip > 0.1) return fb('Hips sagging — brace your core', YELLOW);
      if (m.hip < -0.06) return fb('Hips too high — straight line', YELLOW);
      return null;
    },
    top: () => fb('Great depth — push!', GREEN),
    back: fb('Push up — arms straight')
  },
  lunge: {
    rest: fb('Step and lower your back knee'),
    going: fb('Lower — both knees to 90°'),
    top: () => fb('Perfect depth!', GREEN),
    back: fb('Drive back up')
  },
  situp: {
    rest: fb('Curl up toward your knees'),
    going: fb('Keep curling up'),
    top: () => fb('Full sit-up!', GREEN),
    back: fb('Lower with control')
  },
  shoulder_press: {
    rest: fb('Press overhead'),
    going: fb('Drive up — straight overhead'),
    // The 3D elbow at lockout reads only ~160 on many cameras, so no
    // "not locked out" claim: the counter rejects presses that stop short.
    top: () => fb('Strong press!', GREEN),
    back: fb('Lower to shoulder level, controlled')
  },
  deadlift: {
    rest: fb('Hinge at the hips — flat back'),
    going: fb('Push your hips back, bar close'),
    top: () => fb('Good hinge — drive through your heels', GREEN),
    back: fb('Hips forward — stand tall')
  },
  pullup: {
    rest: fb('Pull — chin over the bar'),
    going: fb('Pull — chin over the bar'),
    measure: (pose) => ({ chin: chinOverBar(pose) }),
    track: (rep, m) => {
      if (m.chin != null) rep.chinSeen = true;
      if (m.chin) rep.chin = true;
    },
    top: (m, rep) => (m.chin || rep.chin ? fb('Chin over the bar — great!', GREEN) : fb('Pull higher — chin over the bar')),
    back: (m, rep) => (rep.chinSeen && !rep.chin ? fb('Chin didn\'t clear the bar', YELLOW) : fb('Lower all the way down')),
    verdict: (rep, peak) => (rep.chinSeen && !rep.chin && peak >= 0.5 ? fb('Get your chin over the bar next rep', YELLOW) : null)
  },
  lateral_raise: {
    rest: fb('Raise your arms to shoulder height'),
    going: fb('Raise to shoulder height'),
    measure: (pose) => ({ raise: armRaise(pose) }),
    // Measured: shoulder-height tops 78-113 deg.
    fault: (m) => (m.raise != null && m.raise > 125 ? fb('Too high — stop at shoulder height', YELLOW) : null),
    top: () => fb('Shoulder height — perfect!', GREEN),
    back: fb('Lower slowly')
  },
  bicep_curl: {
    rest: fb('Curl the weight up'),
    going: fb('Elbows by your sides — squeeze'),
    top: () => fb('Full curl — squeeze!', GREEN),
    back: fb('Lower slowly, all the way')
  },
  plank: {
    measure: (pose) => ({ hip: hipLine(pose) }),
    hold: (m) => {
      if (m.hip == null) return fb('Hold it — keep a straight line', CYAN);
      if (m.hip > 0.1) return fb('Hips sagging — lift them', RED, false);
      if (m.hip < -0.09) return fb('Hips too high — lower them', RED, false);
      if (m.hip > 0.06) return fb('Hips dropping — brace your core', YELLOW, true);
      if (m.hip < -0.045) return fb('Hips a bit high — lower slightly', YELLOW, true);
      return fb('Solid plank — hold it!', GREEN);
    }
  },

  // ------------------------------------------------- plan-library trackers
  // Rep exercises: phase cues (the counter already rejects short, half and
  // rushed reps). Holds: time counts only while the body is in the position
  // (`p` = the hold cue's progress, see signalConfigs.js).
  pushdown: phases('Push down until your arms are straight', 'Elbows pinned to your sides', 'Full lockout — squeeze!', 'Let it rise slowly to 90°'),
  kickback: phases('Extend your arm straight back', 'Upper arm still — straighten', 'Squeeze the triceps!', 'Bend back to 90° slowly'),
  overhead_extension: phases('Lower the weight behind your head', 'Elbows point up — lower', 'Good stretch — press up!', 'Straighten your arms overhead'),
  skull_crusher: phases('Bend your elbows to lower the weight', 'Upper arms still — lower', 'Good depth — extend!', 'Press back up, arms straight'),
  pike_pushup: phases('Lower your head toward the floor', 'Hips high — keep lowering', 'Great depth — push!', 'Press back up'),
  face_pull: phases('Pull the rope to your face', 'Elbows high and wide', 'Squeeze your shoulder blades!', 'Arms out slowly'),
  pull_apart: phases('Pull the band apart', 'Arms straight — pull wide', 'Squeeze your shoulder blades!', 'Hands back together slowly'),
  reverse_fly: phases('Raise your arms out to the sides', 'Lead with your elbows', 'Squeeze your shoulder blades!', 'Lower slowly'),
  prone_ytw: phases('Lift your arms off the floor', 'Thumbs up — lift', 'Hold the squeeze', 'Lower slowly'),
  wall_pushup: phases('Bend your elbows — chest to the wall', 'Body straight — keep lowering', 'Push away!', 'Push back to straight arms'),
  bench_press: phases('Lower the weight to your chest', 'Elbows at 45° — control it', 'Good depth — press!', 'Press up to straight arms'),
  chest_press: phases('Press the handles forward', 'Drive forward — chest up', 'Full press!', 'Back to your chest slowly'),
  chest_fly: phases('Bring your hands together', 'Hug a big tree — soft elbows', 'Squeeze your chest!', 'Open slowly — feel the stretch'),
  floor_fly: phases('Open your arms out to the sides', 'Slight elbow bend — lower slowly', 'Arms down — squeeze up!', 'Squeeze your chest — hands together'),
  dip: phases('Lower until your elbows reach 90°', 'Shoulders down — keep lowering', 'Good depth — push up!', 'Push up to straight arms'),
  lat_pulldown: phases('Pull down to your upper chest', 'Elbows down to your ribs', 'Squeeze your lats!', 'Arms up slowly — full stretch'),
  straight_arm_pulldown: phases('Sweep the bar down to your thighs', 'Arms straight — sweep down', 'Squeeze your lats!', 'Let the bar rise slowly'),
  bent_row: phases('Row the weight to your hip', 'Elbow back — back flat', 'Squeeze your back!', 'Lower slowly — arm straight'),
  seated_row: phases('Row the handle to your belly', 'Chest up — elbows back', 'Squeeze your shoulder blades!', 'Arms forward slowly'),
  inverted_row: {
    ...phases('Pull your chest to the bar', 'Body straight — pull', 'Chest to the bar!', 'Lower to straight arms'),
    measure: (pose) => ({ hip: hipLine(pose) }),
    fault: (m) => (m.hip != null && m.hip > 0.12 ? fb('Hips sagging — keep your body straight', YELLOW) : null)
  },
  leg_press: phases('Lower the sled — knees toward your chest', 'Knees in line with your toes', 'Good depth — push!', 'Press up — don\'t lock your knees'),
  lateral_lunge: phases('Step wide and sit back into one hip', 'Sit back — chest up', 'Good depth — push back!', 'Push back to standing'),
  step_up: phases('Step up onto the step', 'Drive through the front heel', 'Stand tall on top!', 'Step down with control'),
  calf_raise: phases('Rise up onto your toes', 'Push through the big toe', 'Squeeze at the top!', 'Lower your heels slowly'),
  single_leg_rdl: phases('Hinge forward on one leg', 'Back flat — reach the free leg back', 'Good hinge — stand up', 'Squeeze your glute to stand'),
  glute_bridge: phases('Drive your hips up', 'Push through your heels', 'Squeeze your glutes!', 'Lower slowly'),
  single_leg_bridge: phases('Drive your hips up', 'Hips level — push through the heel', 'Squeeze your glute!', 'Lower slowly'),
  hip_abduction: phases('Move your leg out', 'Slow and controlled', 'Squeeze your glute!', 'Return slowly'),
  lateral_walk: phases('Step sideways against the band', 'Stay low — knees out', 'Good step!', 'Bring the other foot in — keep tension'),
  leg_curl: phases('Curl your heel toward your glutes', 'Squeeze your hamstrings', 'Full curl!', 'Straighten slowly'),
  crunch: phases('Curl your shoulders off the floor', 'Ribs toward your hips', 'Squeeze your abs!', 'Lower slowly'),
  curl_up: phases('Lift your head and shoulders slightly', 'Spine neutral — small lift', 'Hold it 8–10 s', 'Lower and relax'),
  reverse_crunch: phases('Curl your hips off the floor', 'Knees toward your chest', 'Squeeze your abs!', 'Lower slowly — no swinging'),
  leg_raise: phases('Raise your legs up', 'Lower back pressed down', 'Legs up — now lower slowly', 'Lower slowly — don\'t drop them'),
  hanging_knee_raise: phases('Raise your knees toward your chest', 'No swinging — curl your hips', 'Squeeze your abs!', 'Lower slowly'),
  cable_crunch: phases('Crunch your ribs to your hips', 'Hips stay still', 'Squeeze your abs!', 'Rise slowly'),
  dead_bug: phases('Extend the opposite arm and leg', 'Lower back pressed down', 'Full reach — now return', 'Back to the start, then switch'),
  bird_dog: phases('Reach one leg back, opposite arm forward', 'Hips level — reach long', 'Hold the reach!', 'Return slowly — switch sides'),
  mountain_climber: phases('Drive your knees toward your chest', 'Hips low — keep driving', 'Keep the pace!', 'Switch legs'),
  ab_wheel: phases('Roll out slowly', 'Flat back — reach forward', 'Pull back with your abs!', 'Roll back to your knees'),
  pallof_press: phases('Press your hands straight out', 'Resist the twist', 'Hold it — no rotation', 'Back to your chest'),
  woodchop: phases('Start high — chop down across your body', 'Rotate through your hips', 'Good chop!', 'Back up slowly'),
  russian_twist: phases('Twist to one side', 'Rotate your chest, not just your arms', 'Good twist!', 'Now the other side'),
  clock_reach: phases('Reach your free foot out', 'Stand tall on the standing leg', 'Light touch — come back', 'Back to the centre'),
  cat_cow: phases('Round your back up, chin to chest', 'Move slowly with your breath', 'Now arch and look up', 'Arch slowly — look up'),
  worlds_greatest: phases('Reach your arm to the sky', 'Rotate your chest open', 'Arm to the sky — hold!', 'Hand back down'),
  open_book: phases('Open your top arm across', 'Follow your hand with your eyes', 'Hold the stretch', 'Close slowly'),
  ankle_rock: phases('Drive your knee over your toes', 'Keep your heel down', 'Good — hold briefly', 'Back to the start'),

  // Holds: green (counting) only in the position.
  wall_sit: {
    // p = knee bend (0 standing, 1 = 90 deg). Parallel ~0.9+.
    hold: (m, p) => {
      if (p == null) return fb('Slide down the wall', CYAN, false);
      if (p >= 0.75) return HOLD('Thighs level — hold it!');
      if (p >= 0.58) return fb('Slide a little lower — thighs level', YELLOW, true);
      return NOT_YET('Slide down until your thighs are level');
    }
  },
  side_plank: {
    // p = body bend at the hips (0 straight, 1 = 150 deg). Clips: side planks
    // 0.13-0.38; lying on the side propped on the elbow (hips on the floor,
    // getting ready) 0.57-0.85, which must not count as holding.
    hold: (m, p) => {
      if (p == null) return fb('Get into a side plank', CYAN, false);
      if (p <= 0.4) return HOLD('Straight line — hold it!');
      if (p <= 0.5) return fb('Lift your hips a little', YELLOW, true);
      return fb('Lift your hips off the floor — body straight', RED, false);
    }
  },
  hollow_hold: {
    // p = how high the feet are above the hips (1 = half a torso length).
    hold: (m, p) => {
      if (p == null) return fb('Lie on your back', CYAN, false);
      if (p >= 0.3) return HOLD('Legs up, low back down — hold!');
      return NOT_YET('Lift your legs and shoulders off the floor');
    }
  },
  carry: {
    // p = torso lean from vertical (1 = 30 deg).
    hold: (m, p) => {
      if (p == null) return fb('Stand tall with the weights', CYAN, false);
      if (p <= 0.5) return HOLD('Walk tall — great posture!');
      if (p <= 0.85) return fb('Don\'t lean — stand tall', YELLOW, true);
      return fb('Stand up straight', RED, false);
    }
  },
  single_leg_stand: {
    measure: (pose) => ({ lift: footLift(pose) }),
    // Measured standing on both feet: 0-0.03 m apart in height.
    hold: (m) => {
      if (m.lift == null) return fb('Show me your feet', CYAN, false);
      if (m.lift >= 0.06) return HOLD('Balance — hold it!');
      return NOT_YET('Lift one foot off the floor');
    }
  },
  tandem_stance: {
    measure: (pose) => ({ line: footLine(pose) }),
    hold: (m) => {
      if (m.line == null) return fb('Show me your feet', CYAN, false);
      if (m.line <= 0.6) return HOLD('Heel to toe — steady!');
      return NOT_YET('Put one foot right in front of the other');
    }
  },
  hip_flexor_stretch: {
    measure: (pose) => ({ hipExt: highest(...bothSides(pose, 'shoulder', 'hip', 'knee')) }),
    // p = knee bend; half-kneeling bends both knees ~90 deg; the back leg's hip
    // opens (shoulder-hip-knee) as the pelvis tucks.
    hold: (m, p) => {
      if (p == null) return fb('Half-kneel: one knee down', CYAN, false);
      if (p < 0.55) return NOT_YET('Kneel on one knee, the other foot in front');
      if (m.hipExt != null && m.hipExt < 140) return fb('Torso tall — tuck your pelvis', YELLOW, true);
      return HOLD('Squeeze the back glute — hold');
    }
  },
  childs_pose: {
    // p = knee bend (kneeling upright bends the knees just as much, so the
    // hip fold decides). Clips: the pose folds 36-44 deg; rising out of it
    // passes 50 deg within half a second, kneeling upright reads 100+.
    measure: (pose) => ({ fold: lowest(...bothSides(pose, 'shoulder', 'hip', 'knee')) }),
    hold: (m, p) => {
      if (p == null) return fb('Kneel down', CYAN, false);
      if (p < 0.7) return NOT_YET('Sit back on your heels, arms long');
      if (m.fold == null || m.fold <= 60) return HOLD('Breathe into your back');
      return NOT_YET('Fold forward — chest toward your thighs, arms long');
    }
  },
  hamstring_stretch: {
    measure: (pose) => ({ knee: highest(...bothSides(pose, 'hip', 'knee', 'ankle')) }),
    // p = hip fold (0 standing tall, 1 = 100 deg).
    hold: (m, p) => {
      if (p == null) return fb('Heel forward, leg straight', CYAN, false);
      if (p < 0.35) return NOT_YET('Hinge forward with a flat back');
      if (m.knee != null && m.knee < 150) return fb('Keep the front leg straight', YELLOW, true);
      return HOLD('Feel the stretch — hold');
    }
  },
  figure4_stretch: {
    measure: (pose) => ({ spread: thighSpread(pose) }),
    hold: (m, p) => {
      if (p == null) return fb('Sit down', CYAN, false);
      if (p < 0.6) return NOT_YET('Sit down, ankle on the opposite knee');
      if (m.spread != null && m.spread < 25) return NOT_YET('Cross your ankle over the opposite knee');
      return HOLD('Lean forward gently — hold');
    }
  },
  doorway_stretch: {
    measure: (pose) => ({ raise: armRaise(pose) }),
    hold: (m) => {
      if (m.raise == null) return fb('Show me your arms', CYAN, false);
      if (m.raise >= 65) return HOLD('Step through gently — hold');
      return NOT_YET('Forearm on the frame, elbow at shoulder height');
    }
  }
};

export const hasFormCoach = (exerciseId) => !!RULES[exerciseId];
/** Does this exercise have a hold rule (time counts only in position)? */
export const hasHoldRule = (exerciseId) => typeof RULES[exerciseId]?.hold === 'function';

/**
 * @param {string} exerciseId
 * @returns {{ update(f: { pose, progress: number|null, now: number }): object|null, reset(): void }}
 */
export function createFormCoach(exerciseId) {
  const rules = RULES[exerciseId];
  let inRep = false;
  let peak = 0;
  let rep = {};
  let verdict = null;
  let verdictUntil = 0;

  const resolve = (x, m) => (typeof x === 'function' ? x(m, rep) : x);

  return {
    reset() {
      inRep = false;
      peak = 0;
      rep = {};
      verdict = null;
      verdictUntil = 0;
    },

    /**
     * @param {object} f
     * @param {object} f.pose
     * @param {number|null} f.progress  reps: the counter's clean progress;
     *        holds: the hold cue's raw progress (null when not measured)
     * @param {number} f.now
     */
    update({ pose, progress, now }) {
      if (!rules) return null;
      const m = rules.measure ? rules.measure(pose) : {};
      if (rules.hold) return rules.hold(m, progress ?? null);
      if (progress == null) return null;
      const p = progress;

      if (!inRep && p >= REP_ON) {
        inRep = true;
        peak = p;
        rep = {};
        verdict = null;
      }
      if (inRep) {
        peak = Math.max(peak, p);
        if (rules.track) rules.track(rep, m, p);
        if (p < REP_OFF) {
          inRep = false;
          const v = rules.verdict ? rules.verdict(rep, peak) : null;
          if (v) {
            verdict = v;
            verdictUntil = now + VERDICT_MS;
          }
        }
      }

      const fault = rules.fault ? rules.fault(m, p, rep) : null;
      if (fault) return fault;
      if (!inRep) return verdict && now < verdictUntil ? verdict : rules.rest;
      if (p < peak - TURN) return resolve(rules.back, m);
      if (p >= TOP) return rules.top ? rules.top(m, rep) : rules.going;
      return rules.going;
    }
  };
}
