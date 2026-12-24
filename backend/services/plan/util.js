// Small numeric helpers shared by the plan engine.
const round = (x) => Math.round(x);
const r1 = (x) => Math.round(x * 10) / 10;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const roundTo = (x, step) => Math.round(x / step) * step;
const sum = (arr, f = (v) => v) => arr.reduce((t, v) => t + f(v), 0);

// Deterministic pseudo-random in [0, 1) from a string — keeps plans stable
// (same profile → same plan) while still spreading variety across the week.
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

module.exports = { round, r1, clamp, roundTo, sum, hash01, DAY_NAMES };
