// Camera-placement warnings: tells the person how to fix the view when the
// counter can't see the joints it needs. Pure; no DOM, no React.
//
// Two failure patterns seen in real workout clips:
// - Out of frame: the camera is too close, so elbows or hands sit past the
//   edge of the picture. MediaPipe still guesses where they are, often with
//   high confidence, so the guesses look "measured" but barely move and no
//   rep is ever counted. Fix: step back.
// - Hidden joint: the forearm points at the camera at the top of a curl, so
//   the elbow is hidden behind it (confidence ~0.4-0.6). Fix: turn sideways.
//
// Hands cropped for a moment at the bottom of each curl is normal when the
// camera is close and reps still count, so a warning needs all three:
// the view is poor in a good part of the last few seconds, the person is
// moving, and no rep has counted for a while. A rejected rep whose joints
// were poorly seen gets the same advice instead of "not deep enough".

import { POSE_INDEX } from '../vision/landmarks.js';
import { sidedName } from './exerciseSignals.js';

const WINDOW_MS = 4000;     // look-back for the stalled check
const KEEP_MS = 10000;      // history kept (rejected reps can be long)
const STALL_MS = 6000;      // no rep counted for this long (4.5 s warned
                            // on good clips with slow reps)
const POOR_FRAC = 0.3;      // share of poorly seen frames that warns
const CLEAR_FRAC = 0.15;    // ... and that clears a warning already up
const MOVE_MIN = 0.5;       // movement (in limb-segment lengths) that counts as exercising
const LOW_VIS = 0.6;        // a joint seen with less confidence is "hidden"
const REJECT_LEAD_MS = 1000; // a rejected rep: also look this far before it started
const REJECT_POOR_FRAC = 0.45; // measured: view-caused misses 0.45-0.6, others <= 0.35

const PLURAL = {
  wrist: 'hands', elbow: 'elbows', shoulder: 'shoulders', hip: 'hips', knee: 'knees', ankle: 'feet',
  heel: 'feet', foot_index: 'feet', nose: 'head'
};
const SINGULAR = {
  wrist: 'hand', elbow: 'elbow', shoulder: 'shoulder', hip: 'hip', knee: 'knee', ankle: 'foot',
  heel: 'foot', foot_index: 'foot', nose: 'face'
};
const outMessage = (joint) => (PLURAL[joint] === 'head'
  ? 'Step back — your head is out of the frame'
  : `Step back — your ${PLURAL[joint] || joint} are out of the frame`);

const SIDES = ['left', 'right'];

function frameSide(pose, side, joints) {
  const a = pose.aspect || 1;
  const out = [];
  const low = [];
  const pos = [];
  let visSum = 0;
  for (const j of joints) {
    const p = pose.image?.[POSE_INDEX[sidedName(side, j)]];
    if (!p) {
      low.push(j);
      pos.push(null);
      continue;
    }
    const v = typeof p.visibility === 'number' ? p.visibility : 0;
    visSum += v;
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) out.push(j);
    else if (v < LOW_VIS) low.push(j);
    pos.push({ x: p.x * a, y: p.y });
  }
  return { out, low, pos, poor: out.length + low.length > 0, issues: out.length + low.length, vis: visSum / joints.length };
}

/** The better-seen side of a frame: fewer problem joints, then higher visibility. */
const betterSide = (f) => {
  const [l, r] = [f.left, f.right];
  if (l.issues !== r.issues) return l.issues < r.issues ? 'left' : 'right';
  return l.vis >= r.vis ? 'left' : 'right';
};

/** How far the side's joints moved over these frames, in limb-segment lengths. */
function motion(frames, side, nJoints) {
  let range = 0;
  const segs = [];
  for (let j = 0; j < nJoints; j++) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const f of frames) {
      const p = f[side].pos[j];
      if (!p) continue;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    if (maxX >= minX) range = Math.max(range, Math.hypot(maxX - minX, maxY - minY));
  }
  for (const f of frames) {
    const ps = f[side].pos;
    for (let j = 0; j + 1 < nJoints; j++) {
      if (ps[j] && ps[j + 1]) segs.push(Math.hypot(ps[j + 1].x - ps[j].x, ps[j + 1].y - ps[j].y));
    }
  }
  if (!segs.length) return 0;
  segs.sort((x, y) => x - y);
  const seg = segs[Math.floor(segs.length / 2)];
  return seg > 1e-6 ? range / seg : 0;
}

/**
 * @param {object|null} config  signal config (engine/exerciseSignals.js)
 */
export function createPlacementMonitor(config) {
  const enabled = !!config && !config.hold;
  // The joints the counter can't do without: the primary cue's, plus any
  // required cue's.
  const joints = enabled
    ? [...new Set([...config.cues[0].joints, ...config.cues.filter((c) => c.required).flatMap((c) => c.joints)])]
    : [];
  const perSide = enabled && config.mode === 'perSide';
  // Arms or legs opening sideways are seen from the front, not the side.
  const turnHint = enabled && config.view === 'front'
    ? (joint) => `Face the camera so I can see your ${SINGULAR[joint] || joint}`
    : (joint) => `Turn a little to the side so I can see your ${SINGULAR[joint] || joint}`;
  let frames = [];
  let since = null;        // when the current stretch in view began
  let lastRepAt = null;
  let warning = null;

  /** Which side to judge in a frame: the moving arm (per side) or the better-seen side. */
  const judgedSide = (f, active) => (perSide && active ? active : betterSide(f));

  /** Advice for the most common problem across these frames. */
  function advise(list, active, minFrac, prefer = null) {
    if (!list.length) return null;
    let poor = 0;
    const out = {};
    const low = {};
    for (const f of list) {
      const s = f[judgedSide(f, active)];
      if (!s.poor) continue;
      poor += 1;
      for (const j of s.out) out[j] = (out[j] || 0) + 1;
      for (const j of s.low) low[j] = (low[j] || 0) + 1;
    }
    const frac = poor / list.length;
    if (frac < minFrac) return { frac, advice: null };
    // The joint that is out of frame (or hidden) most often; out of frame wins
    // a tie (stepping back also fixes most hidden joints).
    const top = (o) => Object.entries(o).sort((x, y) => y[1] - x[1])[0] || [null, 0];
    const [jo, no] = top(out);
    const [jl, nl] = top(low);
    let kind = no >= nl ? 'out' : 'low';
    let joint = kind === 'out' ? jo : jl;
    // Keep the advice already on screen while its cause is still common, so
    // the message doesn't flip between e.g. "elbow" and "hand" every frame.
    if (prefer) {
      const n = (prefer.kind === 'out' ? out : low)[prefer.joint] || 0;
      if (n >= 0.5 * Math.max(no, nl)) ({ kind, joint } = prefer);
    }
    return { frac, advice: { kind, joint } };
  }

  const activeSide = (list) => {
    if (!perSide) return null;
    const ml = motion(list, 'left', joints.length);
    const mr = motion(list, 'right', joints.length);
    return ml >= mr ? 'left' : 'right';
  };

  return {
    /** Forget everything (person left the frame, camera stopped). */
    reset() {
      frames = [];
      since = null;
      warning = null;
    },

    /**
     * Call every frame with a pose, after the workout tracker.
     * @returns {{ message, color, kind, joint }|null} a placement warning to show
     */
    update(now, pose, { counted = false } = {}) {
      if (!enabled || !pose) return null;
      if (since == null) since = now;
      if (counted) {
        lastRepAt = now;
        warning = null;
      }
      const f = { t: now };
      for (const side of SIDES) f[side] = frameSide(pose, side, joints);
      frames.push(f);
      while (frames.length && frames[0].t < now - KEEP_MS) frames.shift();

      const recent = frames.filter((x) => x.t >= now - WINDOW_MS);
      if (recent.length < 10) return null;
      const stalled = now - Math.max(since, lastRepAt ?? -Infinity) >= STALL_MS;
      const active = activeSide(recent);
      const moving = perSide
        ? motion(recent, active, joints.length) >= MOVE_MIN
        : Math.max(motion(recent, 'left', joints.length), motion(recent, 'right', joints.length)) >= MOVE_MIN;
      const r = advise(recent, active, warning ? CLEAR_FRAC : POOR_FRAC, warning);

      if (!stalled || !moving || !r || !r.advice) {
        // Keep a warning that is up until the view is good again.
        if (warning && r && r.frac >= CLEAR_FRAC && stalled) return warning;
        warning = null;
        return null;
      }
      const { kind, joint } = r.advice;
      if (warning && warning.kind === kind && warning.joint === joint) return warning;
      warning = kind === 'out'
        ? { message: outMessage(joint), color: 'yellow', kind, joint }
        : { message: turnHint(joint), color: 'yellow', kind, joint };
      return warning;
    },

    /**
     * Was a rejected rep poorly seen? Then say how to fix the view instead of
     * blaming the rep. `rej` = workoutTracker.lastReject.
     * @returns {string|null}
     */
    explainReject(rej, minFrac = REJECT_POOR_FRAC) {
      if (!enabled || !rej || rej.start == null || rej.end == null) return null;
      const list = frames.filter((x) => x.t >= rej.start - REJECT_LEAD_MS && x.t <= rej.end);
      const side = rej.lane === 'left' || rej.lane === 'right' ? rej.lane : null;
      const r = advise(list, side, minFrac, warning);
      if (!r || !r.advice) return null;
      const { kind, joint } = r.advice;
      if (kind === 'out') {
        return PLURAL[joint] === 'head'
          ? 'Your head left the frame on that rep — step back'
          : `Your ${PLURAL[joint] || joint} left the frame on that rep — step back`;
      }
      return config.view === 'front'
        ? `I lost sight of your ${SINGULAR[joint] || joint} on that rep — face the camera`
        : `I lost sight of your ${SINGULAR[joint] || joint} on that rep — turn a little to the side`;
    }
  };
}
