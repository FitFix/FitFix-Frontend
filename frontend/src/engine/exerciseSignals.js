// Turns a MediaPipe pose into the "progress" signal(s) the rep counter reads.
// Pure; no DOM, no React.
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
// `mode`:
//   'fused'   one lane: both sides move together (squat, push-up, ...)
//   'perSide' one lane per side, merged later (curls, raises, presses can be
//             done one arm at a time or alternating)

import { POSE_INDEX } from '../vision/landmarks.js';
import { angle2D, angle3D } from '../vision/poseMath.js';

/** Visibility below this: a joint isn't measured at all. */
export const VIS_GATE = 0.5;
/** Visibility at or above this: a joint counts fully. In between it fades in. */
const VIS_FULL = 0.8;

export const EXERCISE_SIGNALS = {
  bicep_curl: {
    mode: 'perSide',
    cues: [
      { joints: ['shoulder', 'elbow', 'wrist'], rest: 160, work: 45, weight: 0.35 },
      // How high the wrist rises above the elbow, in upper-arm lengths
      // (-0.85 = hanging, 0 = forearm level, ~0.8 = curled). Seen from the
      // front, the 3D elbow angle at the top of a curl is often read as ~95
      // deg instead of ~45; the wrist rising past the elbow is not ambiguous.
      // Required: with the upper arm not hanging along the body (bent over to
      // put the weights down, arms up in a flex) nothing is measured.
      { joints: ['shoulder', 'elbow', 'wrist'], rise: true, rest: -0.85, work: 0.8, weight: 0.65, required: true }
    ],
    minAmp: 0.5,
    minDepth: 0.6,      // wrist clearly above the elbow: forearm only to level
                        // (e.g. putting the bar down) is a half rep
    minRepMs: 450
  },
  squat: {
    mode: 'fused',
    cues: [
      { joints: ['hip', 'knee', 'ankle'], rest: 172, work: 85, weight: 0.65 },
      { joints: ['shoulder', 'hip', 'knee'], rest: 172, work: 80, weight: 0.35 }
    ],
    minAmp: 0.42,
    minRepMs: 600
  },
  pushup: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'elbow', 'wrist'], rest: 165, work: 75, weight: 1 }],
    minAmp: 0.4,
    minRepMs: 500,
    posture: 'horizontal'  // body roughly level, so standing arm bends don't count
  },
  lunge: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'knee', 'ankle'], rest: 170, work: 95, weight: 1 }],
    minAmp: 0.42,
    minRepMs: 600
  },
  plank: {
    mode: 'fused',
    hold: true,
    cues: [{ joints: ['shoulder', 'hip', 'ankle'], rest: 180, work: 150, weight: 1 }],
    posture: 'horizontal'
  },
  situp: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'hip', 'knee'], rest: 130, work: 60, weight: 0.6 },
      // Torso lean from vertical (90 = lying flat). Needs no knees, so it
      // still works when the legs are hidden or out of frame.
      { joints: ['hip', 'shoulder'], incline: true, rest: 85, work: 35, weight: 0.4 }
    ],
    minAmp: 0.45,
    minRepMs: 600
  },
  shoulder_press: {
    mode: 'perSide',
    // Pressing straightens the elbow and raises the upper arm.
    cues: [
      { joints: ['shoulder', 'elbow', 'wrist'], rest: 85, work: 168, weight: 0.65 },
      { joints: ['hip', 'shoulder', 'elbow'], rest: 95, work: 165, weight: 0.35 }
    ],
    minAmp: 0.45,
    minRepMs: 500
  },
  deadlift: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'hip', 'knee'], rest: 172, work: 95, weight: 0.8 },
      { joints: ['hip', 'knee', 'ankle'], rest: 172, work: 140, weight: 0.2 }
    ],
    minAmp: 0.42,
    minRepMs: 700
  },
  pullup: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'elbow', 'wrist'], rest: 165, work: 55, weight: 0.6 },
      { joints: ['hip', 'shoulder', 'elbow'], rest: 170, work: 45, weight: 0.4 }
    ],
    minAmp: 0.42,
    minRepMs: 700
  },
  lateral_raise: {
    mode: 'perSide',
    cues: [{ joints: ['hip', 'shoulder', 'elbow'], rest: 15, work: 90, weight: 1 }],
    minAmp: 0.5,
    minRepMs: 500
  }
};

export const getSignalConfig = (exerciseId) => EXERCISE_SIGNALS[exerciseId] || null;

const visOf = (lm) => (lm && typeof lm.visibility === 'number' ? lm.visibility : 0);
const visWeight = (v) => Math.max(0, Math.min(1, (v - VIS_GATE) / (VIS_FULL - VIS_GATE)));

/** progress (0 = rest, 1 = nominal full range) for one cue's angle. */
export const cueProgress = (cue, angle) => (cue.rest - angle) / (cue.rest - cue.work);
/** Inverse of cueProgress (used to show an angle for a progress value). */
export const progressToAngle = (cue, p) => cue.rest - p * (cue.rest - cue.work);

/** Angle (deg) of the segment a->b from straight up (0 = upright, 90 = level). */
function inclineFromUp(a, b, { aspect = 1, use3D = false } = {}) {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;              // image and MediaPipe world: y points down
  const dz = use3D ? b.z - a.z : 0;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  return Math.acos(Math.max(-1, Math.min(1, -dy / len))) * (180 / Math.PI);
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

/**
 * The cue's value and its visibility, or null when not visible.
 * Default: the angle (deg) at the middle of three joints. `incline`: the lean
 * of the first->second segment from vertical (deg). `rise`: wristRise().
 */
function measureCue(pose, side, cue) {
  const idx = cue.joints.map((j) => POSE_INDEX[`${side}_${j}`]);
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
  return Math.atan2(dy, dx) * (180 / Math.PI) < 50;
}

const JOINT_LABEL = {
  shoulder: 'shoulders', elbow: 'elbows', wrist: 'wrists', hip: 'hips', knee: 'knees', ankle: 'ankles'
};

/**
 * Measure every lane of an exercise for one frame.
 *
 * @returns {{
 *   lanes: Record<string, { progress: number, measured: boolean, quality: number }>,
 *   displayAngle: number|null,   primary-cue angle, blended like the lanes
 *   side: 'left'|'right',        better-seen side (for feedback rules)
 *   posture: boolean|null,       false = wrong body position for this exercise
 *   missing: string|null         body part we can't see (for "step back" hints)
 * }}
 */
export function measureSignals(config, pose) {
  const sides = ['left', 'right'];
  // m[side][cueIndex] = { angle, vis } | null
  const m = {};
  for (const side of sides) {
    m[side] = config.cues.map((c) => measureCue(pose, side, c));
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

  if (config.mode === 'perSide') {
    lanes.left = laneFor(['left']);
    lanes.right = laneFor(['right']);
  } else {
    lanes.main = laneFor(sides);
  }

  // Better-seen side by the primary cue (used for side-specific feedback).
  const primary = config.cues[0];
  const vL = m.left[0]?.vis ?? 0;
  const vR = m.right[0]?.vis ?? 0;
  const side = vL >= vR ? 'left' : 'right';

  // Displayed angle: primary cue, visibility-weighted across sides (fused) or
  // the better-seen side (per side).
  let displayAngle;
  if (config.mode === 'perSide') {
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
        visOf(pose.image[POSE_INDEX[`left_${j}`]]),
        visOf(pose.image[POSE_INDEX[`right_${j}`]])
      );
      if (v < VIS_GATE) { missing = JOINT_LABEL[j] || j; break; }
    }
  }

  const posture = config.posture === 'horizontal' ? bodyIsHorizontal(pose) : null;
  return { lanes, displayAngle, side, posture, missing };
}
