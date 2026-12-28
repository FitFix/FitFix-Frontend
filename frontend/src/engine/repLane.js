// One rep-detection lane: cleans a progress signal and finds complete
// down-and-back cycles in it. Pure; no DOM, no React. The workout tracker
// decides which cycles count as reps (amplitude, tempo, de-duplication).
//
// Cleaning, in order
// 1. Median of the last 3 samples: removes one-frame landmark glitches.
// 2. Jump gate: a change faster than any human joint can move is held back
//    until it persists for ~100 ms (then it is real and accepted).
// 3. One Euro filter: smooth when still, near-zero lag when moving fast.
//
// Cycle detection is RELATIVE (a Schmitt trigger that follows the person):
//   up   : track the most "rest-like" value seen (the top of this rep)
//   up -> down  once progress is ENTER above that top
//   down : track the deepest value (the bottom of this rep)
//   down -> up  once progress has come back EXIT_FRAC of the way to the top
// Because both switches are relative to this rep's own top and bottom, the
// counter works for a person's real range of motion rather than a fixed
// angle, and a bounce at the bottom or a wobble at the top can never cross
// both switches, so it can't double count.
//
// The top and bottom REPORTED for a cycle (used to judge range and depth)
// must have been held for ~100 ms, so a tracking glitch that slips through
// the cleaning can't make a shallow rep look deep.

import { OneEuroFilter } from '../vision/oneEuroFilter.js';

export const ENTER = 0.2;          // progress units (~20% of nominal range)
export const EXIT_FRAC = 0.6;      // must come back 60% of the rep's depth
export const EXIT_MIN = 0.2;
const MAX_STEP = 0.45;             // per-frame jump treated as a glitch ...
const MAX_RATE = 12;               // ... when also faster than this (progress/s)
const JUMP_CONFIRM_MS = 100;       // a jump must persist this long (and 2+ frames) to be real
export const GAP_RESET_MS = 2000;  // a longer tracking gap abandons the rep in progress
const HELD_MS = 80;                // window for the held (glitch-proof) top / bottom
// Wrong body position (detect = false): the rep in progress is frozen (it
// can't progress or finish) and only abandoned once this lasts longer, so a
// posture misread mid-rep (a pose glitch at the bottom of a dip) costs nothing.
export const POSTURE_GRACE_MS = 1500;

const median3 = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

export class RepLane {
  constructor() {
    this.filter = new OneEuroFilter({ minCutoff: 1.0, beta: 1.5, dCutoff: 1.0 });
    this.resetAll();
  }

  resetAll() {
    this.raw = [];
    this.filter.reset();
    this.value = null;       // latest clean progress
    this.valueAt = null;
    this.speed = 0;          // progress / s (smoothed)
    this.pendingJump = 0;
    this.pendingSince = null;
    this.lastMeasuredAt = null;
    this.offSince = null;    // wrong body position since (detect = false)
    this.resetCycle();
  }

  resetCycle() {
    this.phase = 'up';
    this.top = null;
    this.topAt = null;
    this.leftTopAt = null;   // last moment the signal was still at the top
    this.valley = null;
    this.valleyAt = null;
    this.heldTop = null;     // top / bottom held for HELD_MS (reported values)
    this.heldValley = null;
    this.recent = [];        // [t, y] within HELD_MS
    this.qSum = 0;
    this.qN = 0;
  }

  /** Restart the search for this rep's top from now, unless a rep is under way. */
  restartTop() {
    if (this.phase !== 'up' || this.value == null) return;
    this.top = this.value;
    this.topAt = this.valueAt;
    this.leftTopAt = this.valueAt;
    this.heldTop = this.value;
  }

  /**
   * Feed one frame.
   * @returns {null | { start, bottomAt, end, amp, top, valley, quality }} a completed cycle
   */
  push(now, progress, measured, quality = 1, detect = true) {
    if (!measured || !Number.isFinite(progress)) {
      if (this.lastMeasuredAt != null && now - this.lastMeasuredAt > GAP_RESET_MS) {
        this.resetAll();
      }
      return null;
    }
    // After a short gap, restart the smoothing (stale history) but keep the cycle.
    if (this.lastMeasuredAt != null && now - this.lastMeasuredAt > 300) {
      this.raw = [];
      this.filter.reset();
      this.pendingJump = 0;
    }
    this.lastMeasuredAt = now;

    const p = Math.max(-0.6, Math.min(1.6, progress));
    this.raw.push(p);
    if (this.raw.length > 3) this.raw.shift();
    let x = this.raw.length === 3 ? median3(this.raw[0], this.raw[1], this.raw[2]) : p;

    if (this.value != null) {
      const dt = Math.max((now - this.valueAt) / 1000, 1e-3);
      const step = Math.abs(x - this.value);
      if (step > MAX_STEP && step / dt > MAX_RATE) {
        if (this.pendingJump === 0) this.pendingSince = now;
        this.pendingJump += 1;
        if (this.pendingJump < 2 || now - this.pendingSince < JUMP_CONFIRM_MS) return null; // hold the glitch back
        this.filter.reset(); // it persisted: it's a real new position
      }
    }
    this.pendingJump = 0;

    const y = this.filter.filter(x, now);
    if (this.value != null) {
      const dt = Math.max((now - this.valueAt) / 1000, 1e-3);
      const v = (y - this.value) / dt;
      this.speed = this.speed * 0.7 + v * 0.3;
    }
    this.value = y;
    this.valueAt = now;

    if (!detect) {
      if (this.offSince == null) this.offSince = now;
      if (now - this.offSince > POSTURE_GRACE_MS) this.resetCycle();
      return null;
    }
    this.offSince = null;
    return this.step(now, y, quality);
  }

  step(now, y, quality) {
    // Values held over the last HELD_MS: the lowest is what the signal stayed
    // at or above, the highest what it stayed at or below.
    this.recent.push([now, y]);
    while (this.recent.length > 1 && now - this.recent[0][0] > HELD_MS) this.recent.shift();
    let heldLo = y;
    let heldHi = y;
    for (const [, v] of this.recent) {
      heldLo = Math.min(heldLo, v);
      heldHi = Math.max(heldHi, v);
    }

    if (this.phase === 'up') {
      if (this.top == null || y < this.top) {
        this.top = y;
        this.topAt = now;
      }
      if (this.heldTop == null || heldHi < this.heldTop) this.heldTop = heldHi;
      if (y - this.top <= 0.06) this.leftTopAt = now;
      if (y - this.top >= ENTER) {
        this.phase = 'down';
        this.valley = y;
        this.valleyAt = now;
        this.heldValley = heldLo;
        this.qSum = quality;
        this.qN = 1;
      }
      return null;
    }

    // phase === 'down'
    this.qSum += quality;
    this.qN += 1;
    if (y > this.valley) {
      this.valley = y;
      this.valleyAt = now;
    }
    if (heldLo > this.heldValley) this.heldValley = heldLo;
    const amp = this.valley - this.top;
    if (this.valley - y >= Math.max(EXIT_FRAC * amp, EXIT_MIN)) {
      const top = Math.min(this.heldTop ?? this.top, this.heldValley);
      const cycle = {
        start: this.leftTopAt ?? this.topAt,
        bottomAt: this.valleyAt,
        end: now,
        amp: this.heldValley - top,
        top,
        valley: this.heldValley,
        quality: this.qN ? this.qSum / this.qN : 1
      };
      this.phase = 'up';
      this.top = y;
      this.topAt = now;
      this.leftTopAt = now;
      this.heldTop = y;
      return cycle;
    }
    return null;
  }
}
