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
  }
};

export const hasFormCoach = (exerciseId) => !!RULES[exerciseId];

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

    update({ pose, progress, now }) {
      if (!rules) return null;
      const m = rules.measure ? rules.measure(pose) : {};
      if (rules.hold) return rules.hold(m);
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
