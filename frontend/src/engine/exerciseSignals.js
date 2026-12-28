// Turns a MediaPipe pose into the "progress" signal(s) the rep counter reads.
// No DOM, no React. Pure apart from an optional per-session `state` (recent
// baselines and posture smoothing; see createSignalState).
//
// Why a progress signal instead of one raw angle
// - Several cues per exercise. A squat bends the knee AND the hip; a pull-up
//   bends the elbow AND closes the shoulder. Blending them means one badly
//   estimated joint can't fake or hide a rep.
// - Both body sides, blended by visibility. The old code measured one side
//   and switched sides when the other looked better, so the angle could jump
//   20-30 degrees mid-rep and cross a threshold twice (a double count). Here
//   each side's weight fades smoothly with its visibility, so there is no jump.
// - 3D world landmarks. A joint angle measured in 3D does not depend on where
//   the camera is, how it is tilted or rotated, or how far away it is.
// - Normalised. progress 0 = the start position, 1 = the fully worked
//   position (nominal), for every exercise, so the counter has one set of
//   rules. People who move less than the nominal range still produce clean
//   cycles; the counter adapts to their own range.
//
// What each exercise measures is in signalConfigs.js.

import { POSE_INDEX } from '../vision/landmarks.js';
import { angle2D, angle3D } from '../vision/poseMath.js';
import { EXERCISE_SIGNALS } from './signalConfigs.js';

export { EXERCISE_SIGNALS };

/** Visibility below this: a joint isn't measured at all. */
export const VIS_GATE = 0.5;
/** Visibility at or above this: a joint counts fully. In between it fades in. */
const VIS_FULL = 0.8;

// `lift` cues: the resting level is a high percentile of the joint's height
// over this window, so a brief glitch can't move it.
const LIFT_WINDOW_MS = 8000;
const LIFT_PCT = 0.9;
// Posture: wrong for this long before reps stop counting, right for this long
// before they start again (one bad frame mid-rep must not cancel the rep).
const POSTURE_OFF_MS = 400;
const POSTURE_ON_MS = 150;

const DEG = 180 / Math.PI;

export const getSignalConfig = (exerciseId) => EXERCISE_SIGNALS[exerciseId] || null;

/** Per-session memory for measureSignals: one per workout, reset with it. */
export const createSignalState = () => ({ lift: {}, posture: null });

/** Landmark name of a joint on a side ('nose' has no side). */
export const sidedName = (side, joint) => (POSE_INDEX[joint] != null ? joint : `${side}_${joint}`);

const visOf = (lm) => (lm && typeof lm.visibility === 'number' ? lm.visibility : 0);
const visWeight = (v) => Math.max(0, Math.min(1, (v - VIS_GATE) / (VIS_FULL - VIS_GATE)));

/** progress (0 = rest, 1 = nominal full range) for one cue's value. */
export const cueProgress = (cue, angle) => (cue.rest - angle) / (cue.rest - cue.work);
/** Inverse of cueProgress (used to show an angle for a progress value). */
export const progressToAngle = (cue, p) => cue.rest - p * (cue.rest - cue.work);

/**
 * The cue a single joint angle maps to (the cloud fallback measures one
 * angle at the middle of three joints): the first plain angle cue, or null
 * when the movement isn't a joint angle (spreads, twists, heights).
 */
export const legacyCue = (config) => config?.cues.find((c) => !(c.spread || c.twist || c.rotation || c.scissor
  || c.reach || c.level || c.lift || c.rise || c.incline)) || null;

/** Cues measured from both sides at once (the same value for each side). */
const isBilateral = (cue) => !!(cue.spread || cue.twist || cue.rotation || cue.scissor || cue.both);

// ------------------------------------------------------------ vector helpers
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });
const dot = (u, v) => u.x * v.x + u.y * v.y + u.z * v.z;
const norm = (v) => Math.hypot(v.x, v.y, v.z);
function between(u, v) {
  const nu = norm(u);
  const nv = norm(v);
  if (nu < 1e-6 || nv < 1e-6) return null;
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (nu * nv)))) * DEG;
}

/**
 * Landmarks by name: visibility (the lowest), 3D world points when available
 * and aspect-corrected image points (z = 0). Null if any is missing.
 */
function points(pose, names) {
  const idx = names.map((n) => POSE_INDEX[n]);
  if (idx.some((i) => i == null)) return null;
  const im = idx.map((i) => pose.image?.[i]);
  if (im.some((p) => !p)) return null;
  const a = pose.aspect || 1;
  const world = pose.world && idx.every((i) => pose.world[i]) ? idx.map((i) => pose.world[i]) : null;
  return {
    vis: Math.min(...im.map(visOf)),
    world,
    flat: im.map((p) => ({ x: p.x * a, y: p.y, z: 0 }))
  };
}

/** Shoulder->hip length of the better-seen side (world or image units). */
function torsoLength(pose, useWorld) {
  let best = null;
  let bestVis = -1;
  for (const side of ['left', 'right']) {
    const P = points(pose, [`${side}_shoulder`, `${side}_hip`]);
    if (!P) continue;
    const S = useWorld && P.world ? P.world : P.flat;
    const L = norm(sub(S[0], S[1]));
    if (L > 1e-6 && P.vis > bestVis) {
      best = L;
      bestVis = P.vis;
    }
  }
  return best;
}

/** Angle (deg) of the segment a->b from straight up (0 = upright, 90 = level). */
function inclineFromUp(a, b, { aspect = 1, use3D = false } = {}) {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;              // image and MediaPipe world: y points down
  const dz = use3D ? b.z - a.z : 0;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  return Math.acos(Math.max(-1, Math.min(1, -dy / len))) * DEG;
}

/**
 * The body's "down" in the image: shoulders -> hips, so a tilted or rotated
 * camera doesn't matter and a bent-over torso is recognised. MediaPipe
 * estimates the hips even when they are hidden or out of frame, which is
 * good enough for a direction.
 */
export function bodyDown(pose) {
  const g = (n) => pose.image[POSE_INDEX[n]];
  const a = pose.aspect || 1;
  const [ls, rs, lh, rh] = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'].map(g);
  if ([ls, rs, lh, rh].every(Boolean)) {
    const dx = ((lh.x + rh.x) - (ls.x + rs.x)) / 2 * a;
    const dy = ((lh.y + rh.y) - (ls.y + rs.y)) / 2;
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) return { x: dx / len, y: dy / len };
  }
  return { x: 0, y: 1 };
}

/**
 * How far the wrist has risen above the elbow, in upper-arm lengths, along
 * the body's down direction (shoulder, elbow, wrist in the image). Null when
 * the upper arm isn't hanging down enough to give a stable scale.
 */
function wristRise(s, e, w, aspect, down) {
  const along = (p, q) => (q.x - p.x) * aspect * down.x + (q.y - p.y) * down.y;
  const upper = along(s, e);
  const upperLen = Math.hypot((e.x - s.x) * aspect, e.y - s.y);
  if (upperLen < 1e-6 || upper < 0.5 * upperLen) return null;
  return -along(e, w) / upper;
}

// ------------------------------------------------------------------ cues
// Each returns { angle (the cue's value), vis } or null (landmarks missing).

/** Angle between the left and right a->b segments (deg). */
function spreadCue(pose, cue) {
  const [a, b] = cue.joints;
  const P = points(pose, [`left_${a}`, `left_${b}`, `right_${a}`, `right_${b}`]);
  if (!P) return null;
  if (P.vis < VIS_GATE) return { angle: null, vis: P.vis };
  const S = P.world || P.flat;
  return { angle: between(sub(S[1], S[0]), sub(S[3], S[2])), vis: P.vis };
}

/** Hands' sideways offset from the hips' centre, in hip widths (unsigned). */
function twistCue(pose, cue) {
  const j = cue.joints[0];
  const P = points(pose, [`left_${j}`, `right_${j}`, 'left_hip', 'right_hip']);
  if (!P) return null;
  if (P.vis < VIS_GATE) return { angle: null, vis: P.vis };
  const S = P.world || P.flat;
  const axis = sub(S[3], S[2]);
  const w2 = dot(axis, axis);
  if (w2 < 1e-9) return { angle: null, vis: P.vis };
  return { angle: Math.abs(dot(sub(mid(S[0], S[1]), mid(S[2], S[3])), axis) / w2), vis: P.vis };
}

/**
 * Trunk rotation (deg, unsigned): the shoulder line vs the hip line, both seen
 * along the spine. Measuring around the spine (not around the vertical) keeps
 * it true when leaning back 30-45 deg as in a Russian twist; around the
 * vertical, one side read half the other.
 */
function rotationCue(pose) {
  const P = points(pose, ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip']);
  if (!P) return null;
  if (P.vis < VIS_GATE || !P.world) return { angle: null, vis: P.vis };
  const S = P.world;
  const spine = sub(mid(S[0], S[1]), mid(S[2], S[3]));
  const len = norm(spine);
  if (len < 1e-6) return { angle: null, vis: P.vis };
  const n = { x: spine.x / len, y: spine.y / len, z: spine.z / len };
  const across = (v) => {
    const k = dot(v, n);
    return { x: v.x - k * n.x, y: v.y - k * n.y, z: v.z - k * n.z };
  };
  return { angle: between(across(sub(S[1], S[0])), across(sub(S[3], S[2]))), vis: P.vis };
}

/**
 * Knees' separation along the trunk, in torso lengths (unsigned): one knee
 * driven toward the chest while the other leg is back (mountain climbers).
 * ~0 with both legs back, ~0.8-1.2 at each drive, back through ~0 as the legs
 * switch, so every drive is one cycle whichever leg it is, and a left/right
 * mix-up of the legs can't break a rep. In a side view the far knee is half
 * hidden but MediaPipe still places it well, so the two knees' mean
 * visibility gates it (one clearly seen knee is not enough on its own).
 */
function scissorCue(pose) {
  const names = ['left_knee', 'right_knee', 'left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];
  const P = points(pose, names);
  if (!P) return null;
  const v = names.map((n) => visOf(pose.image[POSE_INDEX[n]]));
  const vis = Math.min((v[0] + v[1]) / 2, Math.max(v[2], v[3]), Math.max(v[4], v[5]));
  if (vis < VIS_GATE) return { angle: null, vis };
  const S = P.world || P.flat;
  const axis = sub(mid(S[2], S[3]), mid(S[4], S[5]));
  const len2 = dot(axis, axis);
  if (len2 < 1e-9) return { angle: null, vis };
  return { angle: Math.abs(dot(sub(S[0], S[1]), axis)) / len2, vis };
}

/** Distance from joint a to `to` (same side, or 'nose'), in torso lengths. */
function reachCue(pose, side, cue) {
  const P = points(pose, [sidedName(side, cue.joints[0]), sidedName(side, cue.to)]);
  if (!P) return null;
  if (P.vis < VIS_GATE) return { angle: null, vis: P.vis };
  const useWorld = !!P.world;
  const scale = torsoLength(pose, useWorld);
  if (!scale) return { angle: null, vis: P.vis };
  const S = P.world || P.flat;
  return { angle: norm(sub(S[0], S[1])) / scale, vis: P.vis };
}

/** Height of a relative to b (+ = a lower), in torso lengths, image-based. */
function levelCue(pose, side, cue) {
  const [a, b] = cue.joints;
  const names = cue.both
    ? [`left_${a}`, `right_${a}`, `left_${b}`, `right_${b}`]
    : [sidedName(side, a), sidedName(side, b)];
  const P = points(pose, names);
  if (!P) return null;
  if (P.vis < VIS_GATE) return { angle: null, vis: P.vis };
  const F = P.flat;
  const pa = cue.both ? mid(F[0], F[1]) : F[0];
  const pb = cue.both ? mid(F[2], F[3]) : F[1];
  const down = cue.axis === 'body' ? bodyDown(pose) : { x: 0, y: 1 };
  const scale = torsoLength(pose, false);
  if (!scale) return { angle: null, vis: P.vis };
  return { angle: ((pa.x - pb.x) * down.x + (pa.y - pb.y) * down.y) / scale, vis: P.vis };
}

/**
 * How far a joint has risen above its own resting level (in torso or shin
 * lengths, image-based). The resting level is where it has mostly been over
 * the last few seconds, so it needs `ctx.state` and `ctx.now`; without them
 * it reads 0 (no rep can be seen).
 */
function liftCue(pose, side, cue, ctx, key) {
  const name = sidedName(side, cue.joints[0]);
  const P = points(pose, [name]);
  if (!P) return null;
  if (P.vis < VIS_GATE) return { angle: null, vis: P.vis };
  let scale;
  if (cue.scale === 'shin') {
    const S = points(pose, [`${side}_knee`, `${side}_ankle`]);
    scale = S ? norm(sub(S.flat[0], S.flat[1])) : null;
  } else {
    scale = torsoLength(pose, false);
  }
  if (!scale) return { angle: null, vis: P.vis };
  const y = P.flat[0].y;
  if (!ctx?.state || !Number.isFinite(ctx.now)) return { angle: 0, vis: P.vis };
  const lift = ctx.state.lift || (ctx.state.lift = {});
  const buf = lift[key] || (lift[key] = []);
  buf.push({ t: ctx.now, y });
  while (buf.length > 1 && buf[0].t < ctx.now - LIFT_WINDOW_MS) buf.shift();
  const ys = buf.map((s) => s.y).sort((p, q) => p - q);
  const base = ys[Math.floor(LIFT_PCT * (ys.length - 1))];
  return { angle: Math.max(0, (base - y) / scale), vis: P.vis };
}

/**
 * The cue's value and its visibility, or null when not visible.
 * Default: the angle (deg) at the middle of three joints. Other kinds: see
 * signalConfigs.js.
 */
function measureCue(pose, side, cue, ctx, key) {
  if (cue.spread) return spreadCue(pose, cue);
  if (cue.twist) return twistCue(pose, cue);
  if (cue.rotation) return rotationCue(pose);
  if (cue.scissor) return scissorCue(pose);
  if (cue.reach) return reachCue(pose, side, cue);
  if (cue.level) return levelCue(pose, side, cue);
  if (cue.lift) return liftCue(pose, side, cue, ctx, key);

  const idx = cue.joints.map((j) => POSE_INDEX[sidedName(side, j)]);
  const img = idx.map((i) => pose.image[i]);
  if (img.some((p) => !p)) return null;
  const vis = Math.min(...img.map(visOf));
  if (vis < VIS_GATE) return { angle: null, vis };
  const world = pose.world ? idx.map((i) => pose.world[i]) : null;
  const useWorld = world && world.every(Boolean);
  let angle;
  if (cue.rise) {
    angle = wristRise(img[0], img[1], img[2], pose.aspect || 1, bodyDown(pose));
  } else if (cue.incline) {
    angle = useWorld
      ? inclineFromUp(world[0], world[1], { use3D: true })
      : inclineFromUp(img[0], img[1], { aspect: pose.aspect || 1 });
  } else {
    angle = useWorld
      ? angle3D(world[0], world[1], world[2])
      : angle2D(img[0], img[1], img[2], pose.aspect || 1);
  }
  return { angle, vis };
}

// --------------------------------------------------------------- postures

/**
 * Is the body roughly level (plank / push-up)? Uses the shoulder->ankle line
 * in the (aspect-corrected) image. Generous: up to 50 deg from horizontal.
 * Returns null when it can't be judged.
 */
function bodyIsHorizontal(pose) {
  const pick = (name) => {
    const l = pose.image[POSE_INDEX[`left_${name}`]];
    const r = pose.image[POSE_INDEX[`right_${name}`]];
    const lv = visOf(l);
    const rv = visOf(r);
    if (lv < VIS_GATE && rv < VIS_GATE) return null;
    return lv >= rv ? l : r;
  };
  const sh = pick('shoulder');
  const low = pick('ankle') || pick('knee') || pick('hip');
  if (!sh || !low) return null;
  const dx = Math.abs(sh.x - low.x) * (pose.aspect || 1);
  const dy = Math.abs(sh.y - low.y);
  return Math.atan2(dy, dx) * DEG < 50;
}

/**
 * Hips -> shoulders direction from straight up (deg): 0 standing, 90 lying
 * or bent level, 180 upside down. 3D (sees a lean toward the camera too),
 * image as a fallback. Null when the torso isn't seen.
 */
export function torsoAngle(pose) {
  const P = points(pose, ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip']);
  if (!P) return null;
  const v = (n) => visOf(pose.image[POSE_INDEX[n]]);
  if (Math.max(v('left_shoulder'), v('right_shoulder')) < VIS_GATE) return null;
  if (Math.max(v('left_hip'), v('right_hip')) < VIS_GATE) return null;
  const S = P.world || P.flat;
  const t = sub(mid(S[0], S[1]), mid(S[2], S[3]));
  const len = norm(t);
  if (len < 1e-6) return null;
  return Math.acos(Math.max(-1, Math.min(1, -t.y / len))) * DEG;
}

/** Best (max, or min) angle over the seen sides at the shoulder. */
function shoulderAngle(pose, far, pick) {
  let best = null;
  for (const side of ['left', 'right']) {
    const P = points(pose, [`${side}_hip`, `${side}_shoulder`, `${side}_${far}`]);
    if (!P || P.vis < VIS_GATE) continue;
    const S = P.world || P.flat;
    const a = between(sub(S[0], S[1]), sub(S[2], S[1]));
    if (a == null) continue;
    best = best == null ? a : pick(best, a);
  }
  return best;
}

const POSTURES = {
  horizontal: bodyIsHorizontal,
  // Torso within 50 deg of level: on the back, front or side, on hands and
  // knees, or on an incline bench.
  lying: (pose) => { const a = torsoAngle(pose); return a == null ? null : a >= 40 && a <= 140; },
  // Lying or leaning back on a bench (hip thrust): anything but upright.
  reclined: (pose) => { const a = torsoAngle(pose); return a == null ? null : a >= 30 && a <= 150; },
  upright: (pose) => { const a = torsoAngle(pose); return a == null ? null : a <= 40; },
  hinged: (pose) => { const a = torsoAngle(pose); return a == null ? null : a >= 25 && a <= 120; },
  pike: (pose) => { const a = torsoAngle(pose); return a == null ? null : a >= 105; },
  // Arms raised in front (pull-aparts, face pulls). Front-view clips read 40-60
  // deg with the arms straight out in front (depth is compressed), 15-32
  // hanging down.
  armsRaised: (pose) => { const a = shoulderAngle(pose, 'elbow', Math.max); return a == null ? null : a >= 40; },
  armsForward: (pose) => { const a = shoulderAngle(pose, 'wrist', Math.max); return a == null ? null : a >= 55; },
  armsOverhead: (pose) => { const a = shoulderAngle(pose, 'elbow', Math.max); return a == null ? null : a >= 125; },
  armsDown: (pose) => { const a = shoulderAngle(pose, 'elbow', Math.min); return a == null ? null : a <= 45; }
};

/** Is the pose in this body position? true / false / null (can't tell). */
export const postureOf = (kind, pose) => (POSTURES[kind] ? POSTURES[kind](pose) : null);

/** Posture with hysteresis (see POSTURE_OFF_MS). Raw when there is no state. */
function steadyPosture(raw, ctx) {
  if (!ctx?.state || !Number.isFinite(ctx.now)) return raw;
  const now = ctx.now;
  let s = ctx.state.posture;
  if (!s) s = ctx.state.posture = { value: raw, raw, since: now };
  if (raw !== s.raw) {
    s.raw = raw;
    s.since = now;
  }
  if (s.value !== s.raw) {
    const need = s.raw === false ? POSTURE_OFF_MS : POSTURE_ON_MS;
    if (now - s.since >= need) s.value = s.raw;
  }
  return s.value;
}

const JOINT_LABEL = {
  shoulder: 'shoulders', elbow: 'elbows', wrist: 'wrists', hip: 'hips', knee: 'knees', ankle: 'ankles',
  heel: 'feet', foot_index: 'feet', nose: 'face'
};

/**
 * Measure every lane of an exercise for one frame.
 *
 * @param {object} config   from getSignalConfig()
 * @param {object} pose     { image, world, aspect }
 * @param {{ state?: object, now?: number }} [ctx]  per-session memory
 *        (createSignalState) and the frame time in ms; needed by `lift` cues
 *        and for steady posture
 * @returns {{
 *   lanes: Record<string, { progress: number, measured: boolean, quality: number }>,
 *   displayAngle: number|null,   primary-cue value, blended like the lanes
 *   side: 'left'|'right',        better-seen (or working) side
 *   posture: boolean|null,       false = wrong body position for this exercise
 *   missing: string|null         body part we can't see (for "step back" hints)
 * }}
 */
export function measureSignals(config, pose, ctx = null) {
  const sides = ['left', 'right'];
  // m[side][cueIndex] = { angle, vis } | null
  const m = { left: [], right: [] };
  config.cues.forEach((c, i) => {
    if (isBilateral(c)) {
      const r = measureCue(pose, 'left', c, ctx, `b${i}`);
      m.left[i] = r;
      m.right[i] = r;
    } else {
      for (const side of sides) m[side][i] = measureCue(pose, side, c, ctx, `${side}${i}`);
    }
  });
  for (const side of sides) {
    // A required cue that can't be measured: nothing on this side is.
    if (config.cues.some((c, i) => c.required && m[side][i]?.angle == null)) {
      m[side] = config.cues.map(() => null);
    }
  }

  const lanes = {};
  const laneFor = (laneSides) => {
    let wSum = 0;
    let pSum = 0;
    let wTotal = 0;
    for (const side of laneSides) {
      config.cues.forEach((cue, i) => {
        wTotal += cue.weight;
        const r = m[side][i];
        if (!r || r.angle == null) return;
        const w = cue.weight * visWeight(r.vis);
        if (w <= 0) return;
        wSum += w;
        pSum += w * cueProgress(cue, r.angle);
      });
    }
    const quality = wTotal > 0 ? wSum / (wTotal / laneSides.length) : 0; // ~1 = one side fully seen
    const measured = wSum > 0 && quality >= 0.35;
    return { progress: measured ? pSum / wSum : 0, measured, quality: Math.min(1, quality) };
  };

  // Better-seen side by the primary cue (used for side-specific feedback).
  const primary = config.cues[0];
  const vL = m.left[0]?.vis ?? 0;
  const vR = m.right[0]?.vis ?? 0;
  let side = vL >= vR ? 'left' : 'right';

  if (config.mode === 'perSide') {
    lanes.left = laneFor(['left']);
    lanes.right = laneFor(['right']);
  } else if (config.mode === 'either') {
    // One leg works while the other balances or stays straight: follow the
    // more-worked side. Both sides are near rest when the lead changes, so
    // the signal doesn't jump.
    const L = laneFor(['left']);
    const R = laneFor(['right']);
    const useLeft = L.measured && (!R.measured || L.progress >= R.progress);
    lanes.main = useLeft ? L : R;
    if (L.measured || R.measured) side = useLeft ? 'left' : 'right';
  } else {
    lanes.main = laneFor(sides);
  }

  // Displayed value: primary cue, visibility-weighted across sides (fused) or
  // the better-seen / working side.
  let displayAngle;
  if (config.mode === 'perSide' || config.mode === 'either') {
    displayAngle = m[side][0]?.angle ?? m[side === 'left' ? 'right' : 'left'][0]?.angle ?? null;
  } else {
    let w = 0;
    let a = 0;
    for (const s of sides) {
      const r = m[s][0];
      if (r && r.angle != null) {
        const ww = Math.max(visWeight(r.vis), 0.01);
        w += ww;
        a += ww * r.angle;
      }
    }
    displayAngle = w > 0 ? a / w : null;
  }

  // Which body part blocks measuring (for a helpful hint).
  let missing = null;
  if (!Object.values(lanes).some((l) => l.measured)) {
    for (const j of primary.joints) {
      const v = Math.max(
        visOf(pose.image[POSE_INDEX[sidedName('left', j)]]),
        visOf(pose.image[POSE_INDEX[sidedName('right', j)]])
      );
      if (v < VIS_GATE) { missing = JOINT_LABEL[j] || j; break; }
    }
  }

  const posture = config.posture ? steadyPosture(postureOf(config.posture, pose), ctx) : null;
  return { lanes, displayAngle, side, posture, missing };
}
