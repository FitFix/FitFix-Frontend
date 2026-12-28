// Workout tracking: rep counting, isometric hold timing and the per-session
// metrics we save. Framework-free (no React state) so a frame is processed
// exactly once.
//
// Pipeline per frame
//   exerciseSignals.measureSignals(pose)  ->  lanes { progress, measured, quality }
//   RepLane (per lane): de-glitch + smooth + find down-and-back cycles
//   this file: decide which cycles are reps
//
// A cycle counts as a rep only if ALL hold:
//   - the tracker is "ready": the person was seen and still for a moment, or
//     seen continuously for a little longer (someone who starts moving right
//     away), so walking in / picking up weights can't count. A rep already in
//     progress when the tracker becomes ready still counts when it finishes.
//   - range: at least the exercise's minimum (minAmp of nominal range) AND at
//     least half of this person's recent typical range (rejects half reps,
//     bounces and twitches, but adapts to people who move less)
//   - depth: the deepest point really reaches the worked position (minDepth,
//     absolute), so a wobble around the start position can't count however
//     large it looks
//   - tempo: not faster than humanly sensible (minRepMs), not within 300 ms of
//     the previous rep
//   - per-side exercises: a cycle on the other arm that overlaps a rep already
//     counted is the SAME rep (both arms together) and is not counted again;
//     alternating arms don't overlap, so each is counted
//   - posture: the body position the exercise is done in (level for
//     push-ups, bent over for rows, lying for bridges ...), so other
//     movements can't count
//
// update() also accepts a single legacy angle (cloud fallback), mapped to
// progress with the exercise's primary cue.

import { RepLane } from './repLane.js';
import { getSignalConfig, cueProgress, legacyCue } from './exerciseSignals.js';

const READY_STILL_MS = 500;      // visible and still this long before counting starts ...
const READY_SEEN_MS = 1500;      // ... or visible (moving) this long
const STILL_SPEED = 0.8;         // progress/s below which the person counts as still
const LOST_MS = 2000;            // nobody measured this long -> need to get ready again
const REFRACTORY_MS = 300;
const MERGE_OVERLAP = 0.4;       // fraction of the shorter rep's duration
const REL_AMP = 0.5;             // range vs. median of recent reps (config.relAmp overrides)
const MIN_LANE_QUALITY = 0.45;   // per-side lanes: the arm must be clearly seen
const ACTIVE_GAP_MS = 1500;      // timed drills: pauses shorter than this still count as active

const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function createWorkoutTracker(rule, exerciseId) {
  const isHold = rule?.type === 'hold';
  const config = getSignalConfig(exerciseId) || null;
  const depthAtMax = rule?.depthAt === 'max';
  // Per-exercise overrides: alternating limbs that never move together
  // (mountain climbers) are never merged; fast drills get a shorter gap.
  const mergeOverlap = config?.merge === false ? Infinity : (config?.mergeOverlap ?? MERGE_OVERLAP);
  const refractoryMs = config?.refractoryMs ?? REFRACTORY_MS;
  // Cloud fallback: one joint angle, mapped with this cue (none: can't count).
  const angleCue = rule?.cloud === false ? null : legacyCue(config);

  const lanes = new Map();
  const laneOf = (key) => {
    if (!lanes.has(key)) lanes.set(key, new RepLane());
    return lanes.get(key);
  };

  let status = 'setup';            // 'setup' -> 'ready'
  let stillSince = null;
  let seenSince = null;            // measured continuously (right posture) since
  let lastSeenAt = null;
  let reps = 0;
  let holdSeconds = 0;
  let lastHoldAt = null;
  let minAngle = null;
  let maxAngle = null;
  let lastCountAt = -Infinity;
  const repLog = [];               // counted reps (for metrics and charts)
  let lastReject = null;           // { reason, at, amp, lane, start, end }
  let lastCounted = null;
  let progress = null;             // current clean progress (deepest lane)
  let activeMs = 0;                // timed drills: time spent doing reps
  let activeUntil = null;

  const validate = (cycle, laneKey, now) => {
    if (!config) return 'nocfg';
    const dur = cycle.end - cycle.start;
    // Same rep seen on the other arm?
    if (config.mode === 'perSide') {
      for (let i = repLog.length - 1; i >= 0 && i >= repLog.length - 3 && mergeOverlap !== Infinity; i -= 1) {
        const r = repLog[i];
        if (r.lane === laneKey) continue;
        const overlap = Math.min(r.end, cycle.end) - Math.max(r.start, cycle.start);
        const shorter = Math.max(1, Math.min(r.end - r.start, dur));
        if (overlap > mergeOverlap * shorter) return 'duplicate';
      }
      if (cycle.quality < MIN_LANE_QUALITY) return 'unclear';
    }
    if (cycle.amp < config.minAmp) return 'shallow';
    if (cycle.valley < (config.minDepth ?? config.minAmp)) return 'shallow';
    const recent = repLog.slice(-5).map((r) => r.amp);
    if (recent.length >= 2 && cycle.amp < (config.relAmp ?? REL_AMP) * median(recent)) return 'partial';
    if (dur < (config.minRepMs || 400)) return 'fast';
    if (now - lastCountAt < refractoryMs) return 'fast';
    return null;
  };

  return {
    /**
     * Feed one analysed frame.
     * @param {object} f
     * @param {number} f.now                      timestamp in ms
     * @param {object} [f.lanes]                  from measureSignals(): { key: { progress, measured, quality } }
     * @param {number} [f.angle]                  displayed primary angle (deg); alone = legacy/cloud input
     * @param {boolean} [f.measured]              legacy: was the angle measured
     * @param {boolean} [f.goodForm]              feedback says form OK (holds)
     * @param {boolean|null} [f.posture]          false = wrong body position
     * @returns {{ status, progress, counted: object|null, rejected: string|null }}
     */
    update({ now, lanes: laneInput, angle, measured = true, goodForm = false, posture = null }) {
      let input = laneInput;
      if (!input) {
        const ok = measured && angle > 0 && angleCue;
        input = { main: { progress: ok ? cueProgress(angleCue, angle) : 0, measured: !!ok, quality: 1 } };
      }

      const anyMeasured = Object.values(input).some((l) => l.measured);
      if (anyMeasured && Number.isFinite(angle) && angle > 0) {
        minAngle = minAngle == null ? angle : Math.min(minAngle, angle);
        maxAngle = maxAngle == null ? angle : Math.max(maxAngle, angle);
      }

      // Hold exercises: time spent in good form.
      if (isHold) {
        if (anyMeasured && goodForm && posture !== false) {
          if (lastHoldAt != null) holdSeconds += Math.min(now - lastHoldAt, 500) / 1000;
          lastHoldAt = now;
        } else {
          lastHoldAt = null;
        }
        status = anyMeasured ? 'ready' : 'setup';
        return { status, progress: null, counted: null, rejected: null };
      }

      // Readiness: seen and still for a moment (or seen for longer).
      if (anyMeasured) {
        lastSeenAt = now;
      } else if (lastSeenAt != null && now - lastSeenAt > LOST_MS && status === 'ready') {
        status = 'setup';
        stillSince = null;
      }
      if (anyMeasured && posture !== false) {
        if (seenSince == null) seenSince = now;
      } else if (posture === false || now - lastSeenAt > 300) {
        seenSince = null; // brief dropouts (< 300 ms) don't restart it
      }

      const detect = status === 'ready';
      let counted = null;
      let rejected = null;
      let deepest = null;

      for (const [key, l] of Object.entries(input)) {
        const lane = laneOf(key);
        // Cycles are followed during setup too (so a rep that is under way when
        // the tracker becomes ready is counted), but only counted once ready.
        // Wrong body position (e.g. standing during push-ups): never a cycle
        // (a brief lapse freezes the rep in progress, see repLane.js).
        const cycle = lane.push(now, l.progress, l.measured, l.quality, posture !== false);
        if (lane.value != null && l.measured) deepest = deepest == null ? lane.value : Math.max(deepest, lane.value);
        if (!cycle || !detect) continue;
        const reason = validate(cycle, key, now);
        if (reason === 'duplicate') continue; // already counted on the other arm: silent
        if (reason) {
          // Only report attempts that look like a real try (not a glitch blip).
          if (cycle.amp >= 0.25 || reason === 'fast') {
            rejected = reason;
            lastReject = { reason, at: now, amp: cycle.amp, lane: key, start: cycle.start, end: cycle.end };
          }
          continue;
        }
        reps += 1;
        lastCountAt = now;
        // Active time: this rep, plus the pause before it when it was short
        // (alternating legs overlap: only the new part is added).
        if (activeUntil == null || cycle.start - activeUntil >= ACTIVE_GAP_MS) activeMs += cycle.end - cycle.start;
        else activeMs += Math.max(0, cycle.end - activeUntil);
        activeUntil = activeUntil == null ? cycle.end : Math.max(activeUntil, cycle.end);
        const rep = {
          n: reps,
          lane: key,
          start: cycle.start,
          bottomAt: cycle.bottomAt,
          end: cycle.end,
          amp: cycle.amp,
          top: cycle.top,
          valley: cycle.valley,
          downMs: cycle.bottomAt - cycle.start,
          upMs: cycle.end - cycle.bottomAt
        };
        repLog.push(rep);
        lastCounted = rep;
        counted = rep;
      }
      progress = deepest;

      if (status === 'setup') {
        const still = anyMeasured && Object.entries(input)
          .filter(([, l]) => l.measured)
          .every(([key]) => Math.abs(laneOf(key).speed) < STILL_SPEED);
        if (still && posture !== false) {
          if (stillSince == null) stillSince = now;
        } else {
          stillSince = null;
        }
        const stillLongEnough = stillSince != null && now - stillSince >= READY_STILL_MS;
        const seenLongEnough = seenSince != null && now - seenSince >= READY_SEEN_MS;
        if (stillLongEnough || seenLongEnough) {
          status = 'ready';
          // Forget setup movement before the start position, but keep a rep
          // that is already under way.
          for (const ln of lanes.values()) ln.restartTop();
        }
      }

      return { status, progress, counted, rejected };
    },

    /** Call when the person leaves the frame or the camera stops. */
    pause() {
      lastHoldAt = null;
    },

    get reps() { return reps; },
    get holdSeconds() { return holdSeconds; },
    /** Timed drills (mountain climbers, cat-cow ...): seconds spent doing reps. */
    get activeSeconds() { return activeMs / 1000; },
    get status() { return status; },
    get progress() { return progress; },
    get repLog() { return repLog; },
    get lastReject() { return lastReject; },
    get lastCounted() { return lastCounted; },

    /** Values for POST /api/workouts/sessions. */
    summary() {
      if (isHold) {
        return { reps: Math.floor(holdSeconds), maxDepthAngle: undefined, avgSpeed: null };
      }
      const depth = depthAtMax ? maxAngle : minAngle;
      const avgSpeed = repLog.length
        ? Math.round(repLog.reduce((s, r) => s + (r.end - r.start), 0) / repLog.length / 100) / 10
        : null;
      return { reps, maxDepthAngle: depth == null ? undefined : Math.round(depth), avgSpeed };
    }
  };
}
