// Synthetic tests for the rep counter: noise, glitches, bounces, tracking
// dropouts, fatigue, half reps, one/both/alternating arms, and a simulated 3D
// body seen from many camera positions. Run: npm run test:reps
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const imp = (p) => import(pathToFileURL(path.join(src, p)).href);
const { createWorkoutTracker } = await imp('engine/workoutTracker.js');
const { measureSignals, getSignalConfig } = await imp('engine/exerciseSignals.js');
const { POSE_INDEX } = await imp('vision/landmarks.js');
const rules = (await imp('engine/ExerciseLogic.js')).default;
const { createFormCoach } = await imp('engine/formCoach.js');
const { createPlacementMonitor } = await imp('engine/placement.js');

let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// One rep shape: 0 -> amp -> 0 over `period`, with hold at top fraction.
function repShape(t, period, amp, holdTop = 0.15) {
  const ph = (t % period) / period;
  if (ph < holdTop) return 0;
  const q = (ph - holdTop) / (1 - holdTop);
  return amp * (1 - Math.cos(2 * Math.PI * q)) / 2;
}

function run(id, frames) {
  const tr = createWorkoutTracker(rules[id], id);
  const rejects = {};
  for (const f of frames) {
    const r = tr.update(f);
    if (r.rejected) rejects[r.rejected] = (rejects[r.rejected] || 0) + 1;
  }
  return { reps: tr.reps, rejects, log: tr.repLog };
}

// Build lane frames: lead-in still 1.2s, then reps.
function laneFrames({ fps = 30, reps = 10, period = 2, amps = null, noise = 0.03, extra = () => 0,
  drop = 0, spikes = 0, spikeLen = 1, lanes = ['main'], laneFn = null, leadIn = 1.2, tail = 1.5 }) {
  const frames = [];
  const dt = 1000 / fps;
  const total = leadIn + reps * period + tail;
  let spikeLeft = 0, spikeVal = 0, dropLeft = 0;
  for (let t = 0; t < total * 1000; t += dt) {
    const s = t / 1000 - leadIn;
    const k = Math.floor(s / period);
    const lanesOut = {};
    if (dropLeft <= 0 && rnd() < drop) dropLeft = Math.round((0.15 + rnd() * 0.35) * fps);
    if (spikeLeft <= 0 && rnd() < spikes) { spikeLeft = spikeLen; spikeVal = (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.4); }
    for (const ln of lanes) {
      let p = 0;
      if (s >= 0 && k < reps) {
        const amp = amps ? amps[k] : 1;
        p = laneFn ? laneFn(ln, s, period, amp) : repShape(s, period, amp);
      }
      p += extra(s, k) + noise * gauss();
      if (spikeLeft > 0) p += spikeVal;
      lanesOut[ln] = { progress: p, measured: dropLeft <= 0, quality: 0.9 };
    }
    if (spikeLeft > 0) spikeLeft -= 1;
    if (dropLeft > 0) dropLeft -= 1;
    frames.push({ now: t, lanes: lanesOut, angle: 120 });
  }
  return frames;
}

const results = [];
const check = (name, got, want) => {
  const ok = got.reps === want;
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got.reps}/${want}${Object.keys(got.rejects).length ? '  rejected ' + JSON.stringify(got.rejects) : ''}`);
};

for (let trial = 0; trial < 3; trial++) {
  seed = 1000 + trial * 77;
  console.log(`\n--- trial ${trial + 1} ---`);
  check('squat clean', run('squat', laneFrames({})), 10);
  check('squat noisy 0.06', run('squat', laneFrames({ noise: 0.06 })), 10);
  check('squat bounce at bottom', run('squat', laneFrames({
    extra: (s) => { const ph = ((s % 2) / 2); return ph > 0.5 && ph < 0.65 ? -0.15 * Math.sin((ph - 0.5) / 0.15 * Math.PI) : 0; } })), 10);
  check('squat 1-frame spikes', run('squat', laneFrames({ spikes: 0.03 })), 10);
  check('squat 2-frame glitches', run('squat', laneFrames({ spikes: 0.02, spikeLen: 2 })), 10);
  check('squat tracking dropouts', run('squat', laneFrames({ drop: 0.02 })), 10);
  check('squat small range (55%)', run('squat', laneFrames({ amps: Array(10).fill(0.55) })), 10);
  check('squat fatigue 1.0 -> 0.6', run('squat', laneFrames({ amps: Array.from({ length: 10 }, (_, i) => 1 - i * 0.045) })), 10);
  check('squat 8 full + 2 quarter reps', run('squat', laneFrames({ amps: [1, 1, 1, 0.22, 1, 1, 0.25, 1, 1, 1] })), 8);
  check('squat slow 6s reps', run('squat', laneFrames({ period: 6, reps: 5 })), 5);
  check('squat 15 fps', run('squat', laneFrames({ fps: 15 })), 10);
  check('curl fast 0.9s reps', run('bicep_curl', laneFrames({ period: 0.9, lanes: ['left'] })), 10);
  check('curl 12 fps fast', run('bicep_curl', laneFrames({ fps: 12, period: 1.1, lanes: ['left'] })), 10);
  check('standing still, noise only 20s', run('squat', laneFrames({ reps: 0, tail: 20, noise: 0.05 })), 0);
  // Both arms together (right lags 150 ms): one rep each time.
  check('curl both arms together', run('bicep_curl', laneFrames({ lanes: ['left', 'right'],
    laneFn: (ln, s, per, amp) => repShape(Math.max(0, s - (ln === 'right' ? 0.15 : 0)), per, amp) })), 10);
  // Alternating arms: left on even reps, right on odd -> 10 reps total.
  check('curl alternating arms', run('bicep_curl', laneFrames({ lanes: ['left', 'right'],
    laneFn: (ln, s, per, amp) => { const k = Math.floor(s / per); return (k % 2 === 0) === (ln === 'left') ? repShape(s, per, amp) : 0; } })), 10);
  // Moving around before getting still (setup): must not count.
  const setup = laneFrames({ leadIn: 3, extra: (s) => (s < -0.8 ? 0.5 * Math.sin(s * 9) : 0) });
  check('setup wobble then 10 reps', run('squat', setup), 10);
  // Legacy angle input (cloud fallback)
  const legacy = laneFrames({}).map((f) => ({ now: f.now, angle: 172 - f.lanes.main.progress * 87, measured: true }));
  check('legacy angle input', run('squat', legacy), 10);
}

/* ---------- End-to-end: synthetic 3D body, any camera angle ---------- */
// Minimal 3D skeleton (metres, y up), facing +z.
function body(exercise, p) {
  const P = {};
  const set = (n, x, y, z) => { P[n] = { x, y, z }; };
  const sh = 0.2, hipW = 0.12;
  if (exercise === 'squat') {
    const knee = (172 - p * 87) * Math.PI / 180; // knee interior angle
    const thighA = (Math.PI - knee) * 0.55;       // thigh tilt from vertical
    const shinA = (Math.PI - knee) - thighA;
    for (const [side, sx] of [['left', hipW], ['right', -hipW]]) {
      const ankle = { x: sx, y: 0, z: 0 };
      const kneeP = { x: sx, y: 0.45 * Math.cos(shinA), z: 0.45 * Math.sin(shinA) };
      const hipP = { x: sx, y: kneeP.y + 0.45 * Math.cos(thighA), z: kneeP.z - 0.45 * Math.sin(thighA) };
      const lean = thighA * 0.9;
      const shP = { x: side === 'left' ? sh : -sh, y: hipP.y + 0.5 * Math.cos(lean), z: hipP.z + 0.5 * Math.sin(lean) };
      set(`${side}_ankle`, ankle.x, ankle.y, ankle.z);
      set(`${side}_knee`, kneeP.x, kneeP.y, kneeP.z);
      set(`${side}_hip`, hipP.x, hipP.y, hipP.z);
      set(`${side}_shoulder`, shP.x, shP.y, shP.z);
      set(`${side}_elbow`, shP.x, shP.y - 0.28, shP.z + 0.05);
      set(`${side}_wrist`, shP.x, shP.y - 0.5, shP.z + 0.1);
    }
  } else { // bicep curl, both arms, standing
    const elbowAng = (160 - p * 115) * Math.PI / 180;
    for (const [side, sx] of [['left', sh], ['right', -sh]]) {
      set(`${side}_ankle`, sx * 0.6, 0, 0); set(`${side}_knee`, sx * 0.6, 0.45, 0); set(`${side}_hip`, sx * 0.6, 0.9, 0);
      set(`${side}_shoulder`, sx, 1.4, 0);
      set(`${side}_elbow`, sx, 1.12, 0);
      const fa = Math.PI - elbowAng; // forearm rotation forward from straight down
      set(`${side}_wrist`, sx, 1.12 - 0.26 * Math.cos(fa), 0.26 * Math.sin(fa));
    }
  }
  return P;
}

function rotate(pt, yaw, pitch, roll) {
  let { x, y, z } = pt;
  [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
  [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)];
  [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
  return { x, y, z };
}

function poseFrames(exercise, yawDeg, pitchDeg, rollDeg, { reps = 8, period = 2.2, fps = 30, worldNoise = 0.012, occludeFar = true } = {}) {
  const frames = [];
  const cfg = getSignalConfig(exercise);
  const total = 1.2 + reps * period + 1.5;
  const [yaw, pitch, roll] = [yawDeg, pitchDeg, rollDeg].map((d) => d * Math.PI / 180);
  for (let t = 0; t < total * 1000; t += 1000 / fps) {
    const s = t / 1000 - 1.2;
    const p = s >= 0 && s < reps * period ? repShape(s, period, 1) : 0;
    const B = body(exercise, p);
    const world = Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0, visibility: 0.1 }));
    const image = Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
    for (const [name, pt] of Object.entries(B)) {
      const r = rotate(pt, yaw, pitch, roll);
      const i = POSE_INDEX[name];
      // MediaPipe world: y down. Camera at z=+3 looking -z.
      world[i] = { x: r.x + worldNoise * gauss(), y: -r.y + worldNoise * gauss(), z: -r.z + worldNoise * 2 * gauss() };
      const depth = 3 - r.z;
      // far side less visible when turned sideways
      const sideSign = name.startsWith('left') ? 1 : -1;
      const facing = Math.sin(yaw) * sideSign; // >0: this side turned away
      const vis = occludeFar && facing > 0.5 ? 0.55 + 0.1 * rnd() : 0.92;
      image[i] = { x: 0.5 + r.x / depth, y: 0.5 - (r.y - 0.8) / depth, z: 0, visibility: vis };
    }
    const sig = measureSignals(cfg, { image, world, aspect: 16 / 9 });
    frames.push({ now: t, lanes: sig.lanes, angle: sig.displayAngle, posture: sig.posture });
  }
  return frames;
}

console.log('\n--- end-to-end 3D, varied camera placement ---');
for (const ex of ['squat', 'bicep_curl']) {
  for (const [yaw, pitch, roll] of [[0, 0, 0], [45, 0, 0], [90, 0, 0], [-60, 20, 0], [30, -25, 0], [0, 0, 90], [135, 10, 15]]) {
    seed = 999 + yaw + pitch * 3 + roll * 7;
    check(`${ex} yaw ${yaw} pitch ${pitch} roll ${roll}`, run(ex, poseFrames(ex, yaw, pitch, roll)), 8);
  }
}

// ---------------------------------------------------------------------------
// Form coach: posture checks give the right verdict (thresholds measured on
// real clips, see engine/formCoach.js).
console.log('\n--- form coach ---');
// pts: { name: [x, y, z] } used for both world (metres, y down) and image
// (x, y in 0..1, y down); unlisted landmarks are invisible.
function makePose(pts) {
  const image = Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  const world = Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0 }));
  for (const [name, [x, y, z = 0]] of Object.entries(pts)) {
    image[POSE_INDEX[name]] = { x, y, z: 0, visibility: 0.95 };
    world[POSE_INDEX[name]] = { x, y, z };
  }
  return { image, world, aspect: 1 };
}
const both = (name, x, y, z = 0, dx = 0.04) => ({ [`left_${name}`]: [x - dx, y, z], [`right_${name}`]: [x + dx, y, z] });
const formCheck = (name, got, want) => {
  const ok = !!got && got.color === want.color && (want.ok === undefined || (got.ok ?? true) === want.ok) && (!want.has || got.message.includes(want.has));
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got ? `${got.message} [${got.color}${got.ok === false ? ', not ok' : ''}]` : 'null'}`);
};
// Side-view plank, hips offset from the shoulder-ankle line (body length 0.6).
const plankPose = (hipOffset) => makePose({ ...both('shoulder', 0.2, 0.5), ...both('hip', 0.5, 0.5 + hipOffset * 0.6), ...both('ankle', 0.8, 0.5) });
for (const [off, want] of [[0, { color: 'green' }], [-0.06, { color: 'yellow', ok: true }], [-0.13, { color: 'red', ok: false }], [0.13, { color: 'red', ok: false }]]) {
  formCheck(`plank hips ${off > 0 ? 'sag' : off < 0 ? 'pike' : 'level'} ${off}`, createFormCoach('plank').update({ pose: plankPose(off), progress: null, now: 0 }), want);
}
// Squat: one rep to a given thigh angle (deg below horizontal at the bottom).
function squatRep(bottomThigh) {
  const coach = createFormCoach('squat');
  const out = {};
  const frames = 60;
  for (let i = 0; i <= frames; i++) {
    const p = Math.sin((Math.PI * i) / frames);
    const thigh = 80 - p * (80 - bottomThigh);
    const r = (thigh * Math.PI) / 180;
    const pose = makePose({ ...both('shoulder', 0.5, 0.2, 0.05), ...both('hip', 0.5, 0.5), ...both('knee', 0.5, 0.5 + 0.4 * Math.sin(r), -0.4 * Math.cos(r)) });
    const f = coach.update({ pose, progress: p, now: i * 33 });
    if (i === frames / 2) out.bottom = f;
    if (i === frames) out.after = f;
  }
  return out;
}
const half = squatRep(40);
formCheck('half squat: at the bottom', half.bottom, { color: 'yellow', has: 'parallel' });
formCheck('half squat: after the rep', half.after, { color: 'yellow', has: 'deeper' });
const deep = squatRep(5);
formCheck('deep squat: at the bottom', deep.bottom, { color: 'green', has: 'depth' });
// Pull-up: chin over the bar or not (wrists at y 0.2).
function pullupTop(mouthY) {
  const coach = createFormCoach('pullup');
  const pose = makePose({ ...both('wrist', 0.5, 0.2, 0, 0.15), mouth_left: [0.49, mouthY], mouth_right: [0.51, mouthY] });
  coach.update({ pose, progress: 0.5, now: 0 });
  return coach.update({ pose, progress: 0.95, now: 33 });
}
formCheck('pull-up chin over the bar', pullupTop(0.15), { color: 'green' });
formCheck('pull-up chin below the bar', pullupTop(0.3), { color: '#00E5FF', has: 'higher' });
// Lateral raise: arms far above shoulder height.
const raisePose = (deg) => {
  const r = (deg * Math.PI) / 180;
  return makePose({ ...both('hip', 0.5, 0.8, 0, 0.1), ...both('shoulder', 0.5, 0.4, 0, 0.1),
    left_elbow: [0.4 - 0.3 * Math.sin(r), 0.4 + 0.3 * Math.cos(r)], right_elbow: [0.6 + 0.3 * Math.sin(r), 0.4 + 0.3 * Math.cos(r)] });
};
formCheck('lateral raise to 145 deg', createFormCoach('lateral_raise').update({ pose: raisePose(145), progress: 1.3, now: 0 }), { color: 'yellow', has: 'Too high' });
formCheck('lateral raise to 95 deg', createFormCoach('lateral_raise').update({ pose: raisePose(95), progress: 1, now: 0 }), { color: 'green' });

// ---------------------------------------------------------------------------
// Placement warnings: only when the view is poor, the person is moving and
// no rep is counting; the advice names the right fix.
console.log('\n--- placement warnings ---');
// Front-view curls with both arms. dy shifts the body down (camera too
// close: elbows/hands past the bottom edge); elbowVis hides the elbows.
function curlPose(t, { dy = 0, elbowVis = 0.95, move = true, cropEvery = 0 } = {}) {
  const th = move ? ((1 - Math.cos((2 * Math.PI * t) / 2.5)) / 2) * 2.4 : 0;
  const crop = cropEvery && (t % cropEvery) < 0.3 ? 0.5 : 0; // wrists dip out of frame briefly
  const pts = {};
  for (const [side, x] of [['left', 0.6], ['right', 0.4]]) {
    pts[`${side}_shoulder`] = [x, 0.3 + dy];
    pts[`${side}_elbow`] = [x, 0.55 + dy];
    pts[`${side}_wrist`] = [x + 0.05 * Math.sin(th), 0.55 + dy + 0.25 * Math.cos(th) + crop];
  }
  const pose = makePose(pts);
  for (const side of ['left', 'right']) pose.image[POSE_INDEX[`${side}_elbow`]].visibility = elbowVis;
  return pose;
}
function placementRun(opts, { seconds = 9, repEvery = 0 } = {}) {
  const mon = createPlacementMonitor(getSignalConfig('bicep_curl'));
  let first = null;
  for (let i = 0; i < seconds * 30; i++) {
    const t = i / 30;
    const counted = repEvery > 0 && i > 0 && i % Math.round(repEvery * 30) === 0;
    const w = mon.update(t * 1000, curlPose(t, opts), { counted });
    if (w && !first) first = { t, message: w.message };
  }
  return { first, mon };
}
const placeCheck = (name, got, want) => {
  const ok = want ? !!got && got.message.includes(want) : !got;
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got ? `"${got.message}" at ${got.t.toFixed(1)}s` : 'no warning'}`);
};
placeCheck('camera too close (elbows, hands out of frame)', placementRun({ dy: 0.45 }).first, 'Step back');
placeCheck('elbows hidden (forearm toward camera)', placementRun({ elbowVis: 0.4 }).first, 'see your elbow');
placeCheck('clear view, reps not counting', placementRun({}).first, null);
placeCheck('hands cropped briefly at each bottom', placementRun({ cropEvery: 2.5 }).first, null);
placeCheck('camera too close but reps counting', placementRun({ dy: 0.45 }, { repEvery: 2.5 }).first, null);
placeCheck('camera too close, standing still', placementRun({ dy: 0.45, move: false }).first, null);
{
  const { mon } = placementRun({ elbowVis: 0.4 }, { seconds: 5 });
  const why = mon.explainReject({ lane: 'left', start: 2500, end: 4800 });
  const ok = !!why && why.includes('elbow');
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  rejected rep with the elbow hidden: ${why}`);
  const clear = placementRun({}, { seconds: 5 }).mon.explainReject({ lane: 'left', start: 2500, end: 4800 });
  results.push(clear === null);
  console.log(`${clear === null ? 'PASS' : 'FAIL'}  rejected rep in a clear view: ${clear ?? 'not blamed on the camera'}`);
}

// ---------------------------------------------------------------------------
// Trunk rotation, mountain-climber knee scissor and the posture lapse (values
// measured on internet clips; see signalConfigs.js and repLane.js).
console.log('\n--- twist, climbers, posture lapse ---');

// A body (metres, y up) seen by a camera at z = +3 after turning it by
// yaw / pitch; vis(name) = landmark visibility. Same model as poseFrames.
function project(B, yawDeg, pitchDeg, vis = () => 0.92, worldNoise = 0.01) {
  const [yaw, pitch] = [yawDeg, pitchDeg].map((d) => d * Math.PI / 180);
  const world = Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0, visibility: 0.1 }));
  const image = Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  for (const [name, pt] of Object.entries(B)) {
    const r = rotate(pt, yaw, pitch, 0);
    const i = POSE_INDEX[name];
    world[i] = { x: r.x + worldNoise * gauss(), y: -r.y + worldNoise * gauss(), z: -r.z + worldNoise * 2 * gauss() };
    const depth = 3 - r.z;
    image[i] = { x: 0.5 + r.x / depth, y: 0.5 - (r.y - 0.5) / depth, z: 0, visibility: vis(name) };
  }
  return { image, world, aspect: 16 / 9 };
}
const at = (o, ...terms) => terms.reduce((q, [k, d]) => ({ x: q.x + k * d.x, y: q.y + k * d.y, z: q.z + k * d.z }), o);

// Seated Russian twist: trunk leaning back `lean` deg, shoulders (and the
// hands in front of the chest) turned `turn` deg around the spine.
function twistBody(turn, lean = 35) {
  const L = lean * Math.PI / 180, th = turn * Math.PI / 180;
  const u = { x: 0, y: Math.cos(L), z: -Math.sin(L) };                                     // spine
  const v = { x: Math.cos(th), y: -Math.sin(th) * Math.sin(L), z: -Math.sin(th) * Math.cos(L) }; // shoulder line
  const f = { x: Math.sin(th), y: Math.cos(th) * Math.sin(L), z: Math.cos(th) * Math.cos(L) };   // chest forward
  const hipC = { x: 0, y: 0.1, z: 0 };
  const shC = at(hipC, [0.5, u]);
  const P = { nose: at(shC, [0.25, u], [0.08, f]) };
  for (const [side, sg] of [['left', 1], ['right', -1]]) {
    P[`${side}_hip`] = { x: 0.12 * sg, y: 0.1, z: 0 };
    P[`${side}_knee`] = { x: 0.12 * sg, y: 0.35, z: 0.35 };
    P[`${side}_ankle`] = { x: 0.12 * sg, y: 0.1, z: 0.65 };
    P[`${side}_shoulder`] = at(shC, [0.2 * sg, v]);
    P[`${side}_elbow`] = at(shC, [0.17 * sg, v], [-0.2, u], [0.18, f]);
    P[`${side}_wrist`] = at(shC, [0.05 * sg, v], [-0.15, u], [0.35, f]);
  }
  return P;
}
const twistCfg = getSignalConfig('russian_twist');
for (const [lean, yaw, pitch] of [[35, 0, 0], [35, 40, 10], [45, -30, 0], [0, 20, 0]]) {
  const read = (turn) => measureSignals(twistCfg, project(twistBody(turn, lean), yaw, pitch, () => 0.92, 0)).displayAngle;
  const [a, b] = [read(25), read(-25)];
  const ok = Math.abs(a - 25) < 2 && Math.abs(b - 25) < 2;
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  trunk turn 25 deg each way, leaning back ${lean}, camera yaw ${yaw}: reads ${a.toFixed(1)} / ${b.toFixed(1)}`);
}

// Frames from a body function of time s (seconds into the set; < 0 = lead-in).
function bodyFrames(cfg, bodyAt, { seconds, yaw = 0, pitch = 0, vis, fps = 30, leadIn = 1.2, tail = 1.5 }) {
  const frames = [];
  for (let t = 0; t < (leadIn + seconds + tail) * 1000; t += 1000 / fps) {
    const s = t / 1000 - leadIn;
    const sig = measureSignals(cfg, project(bodyAt(s >= 0 && s < seconds ? s : null), yaw, pitch, vis));
    frames.push({ now: t, lanes: sig.lanes, angle: sig.displayAngle, posture: sig.posture });
  }
  return frames;
}
// Twists every second (one touch per side per 2 s): every touch is a rep.
for (const [yaw, pitch] of [[0, 0], [45, 15], [-35, 0]]) {
  seed = 4242 + yaw;
  check(`russian twist 16 touches, camera yaw ${yaw} pitch ${pitch}`, run('russian_twist', bodyFrames(twistCfg,
    (s) => twistBody(s == null ? 0 : 25 * Math.sin(Math.PI * s), 35), { seconds: 16, yaw, pitch })), 16);
}

// High plank, head toward -x; dL / dR = how far each knee is driven in
// (0 = leg back, 1 = knee under the chest). upright: standing high knees.
function climberBody(dL, dR, upright = false) {
  const P = {};
  const mix = (a, b, k) => a + (b - a) * k;
  P.nose = upright ? { x: -0.1, y: 1.6, z: 0 } : { x: -0.8, y: 0.6, z: 0 };
  for (const [side, sg, d] of [['left', 1, dL], ['right', -1, dR]]) {
    if (upright) {
      P[`${side}_shoulder`] = { x: 0, y: 1.4, z: 0.18 * sg };
      P[`${side}_elbow`] = { x: 0, y: 1.12, z: 0.2 * sg };
      P[`${side}_wrist`] = { x: -0.1, y: 0.9, z: 0.2 * sg };
      P[`${side}_hip`] = { x: 0, y: 0.9, z: 0.12 * sg };
      P[`${side}_knee`] = { x: mix(0, -0.4, d), y: mix(0.45, 0.85, d), z: 0.12 * sg };
      P[`${side}_ankle`] = { x: mix(0, -0.4, d), y: mix(0, 0.45, d), z: 0.12 * sg };
    } else {
      P[`${side}_shoulder`] = { x: -0.55, y: 0.55, z: 0.18 * sg };
      P[`${side}_elbow`] = { x: -0.55, y: 0.3, z: 0.18 * sg };
      P[`${side}_wrist`] = { x: -0.55, y: 0.05, z: 0.18 * sg };
      P[`${side}_hip`] = { x: 0.25, y: 0.45, z: 0.12 * sg };
      P[`${side}_knee`] = { x: mix(0.7, -0.15, d), y: mix(0.28, 0.25, d), z: 0.12 * sg };
      P[`${side}_ankle`] = { x: mix(1.15, 0.15, d), y: mix(0.05, 0.1, d), z: 0.12 * sg };
    }
  }
  return P;
}
const climbCfg = getSignalConfig('mountain_climber');
// Alternating drives, 0.6 s each: 20 in 12 s.
const drives = (upright) => (s) => {
  if (s == null) return climberBody(0, 0, upright);
  const w = Math.sin(2 * Math.PI * s / 1.2);
  return climberBody(Math.max(0, w), Math.max(0, -w), upright);
};
const farHidden = (name) => (name.startsWith('right') ? 0.35 : 0.95); // far leg half hidden
// yaw 0 = camera at the person's left side (the right leg is the far one).
for (const [name, yaw, vis] of [['side view', 0, undefined], ['side view, far leg half hidden', 0, farHidden],
  ['three-quarter view', 35, undefined], ['other side, far leg half hidden', 180, (n) => (n.startsWith('left') ? 0.35 : 0.95)]]) {
  seed = 777 + yaw;
  check(`mountain climbers 20 drives, ${name}`, run('mountain_climber', bodyFrames(climbCfg, drives(false), { seconds: 12, yaw, vis })), 20);
}
check('high knees standing up (not a plank): no climber reps',
  run('mountain_climber', bodyFrames(climbCfg, drives(true), { seconds: 12, yaw: 0 })), 0);

// Posture lapse mid-rep (pose glitch at the bottom of a dip / push-up): a
// short one keeps the rep, a long one abandons only that rep.
const lapse = (from, to) => laneFrames({ period: 4 }).map((f) => ({ ...f, posture: !(f.now >= from && f.now < to) }));
check('push-up: posture misread 0.6 s at a rep bottom', run('pushup', lapse(14000, 14600)), 10);
check('push-up: posture lost 1.8 s mid-rep (that rep only)', run('pushup', lapse(14000, 15800)), 9);
check('push-up movement while standing (posture never right)',
  run('pushup', laneFrames({ period: 4 }).map((f) => ({ ...f, posture: false }))), 0);

// ---------------------------------------------------------------------------
// Every tracker is complete: config, rule of the same kind, hold rule, coach
// pose and steps; the plan library only points at trackers that exist, and
// the backend's tracker list matches.
console.log('\n--- tracker catalogue ---');
{
  const { EXERCISE_SIGNALS } = await imp('engine/exerciseSignals.js');
  const { hasHoldRule } = await imp('engine/formCoach.js');
  const { COACH_POSES, COACH_STEPS } = await imp('components/workout/coachRig.js');
  const POSTURES = ['horizontal', 'lying', 'reclined', 'upright', 'hinged', 'pike', 'armsRaised', 'armsForward', 'armsOverhead', 'armsDown'];
  const problems = [];
  const ids = Object.keys(EXERCISE_SIGNALS);
  for (const id of ids) {
    const c = EXERCISE_SIGNALS[id];
    const r = rules[id];
    if (!r) { problems.push(`${id}: no ExerciseLogic rule`); continue; }
    if ((r.type === 'hold') !== !!c.hold) problems.push(`${id}: rule type ${r.type} vs config hold ${!!c.hold}`);
    if (c.hold && !hasHoldRule(id)) problems.push(`${id}: hold without a formCoach hold rule`);
    if (!['fused', 'perSide', 'either'].includes(c.mode)) problems.push(`${id}: mode ${c.mode}`);
    if (!c.cues?.length || !c.cues.some((q) => q.weight > 0)) problems.push(`${id}: no counting cue`);
    for (const q of c.cues || []) {
      if (!Number.isFinite(q.rest) || !Number.isFinite(q.work) || q.rest === q.work) problems.push(`${id}: cue rest/work ${q.rest}/${q.work}`);
      if (!(q.weight >= 0)) problems.push(`${id}: cue weight ${q.weight}`);
    }
    if (c.posture && !POSTURES.includes(c.posture)) problems.push(`${id}: unknown posture ${c.posture}`);
    if (!c.hold && !(c.minAmp > 0)) problems.push(`${id}: no minAmp`);
    if (!COACH_POSES[id]) problems.push(`${id}: no coach pose`);
    if (!COACH_STEPS[id]?.length) problems.push(`${id}: no coach steps`);
  }
  let backendChecked = 0;
  const backend = path.join(src, '..', '..', 'backend');
  if (fs.existsSync(backend)) {
    const require = createRequire(import.meta.url);
    const { EXERCISES } = require(path.join(backend, 'data', 'exerciseLibrary.js'));
    for (const e of EXERCISES) {
      if (e.cam && !EXERCISE_SIGNALS[e.cam]) problems.push(`library ${e.id}: cam ${e.cam} has no tracker`);
      backendChecked += 1;
    }
    const warn = console.warn;
    console.warn = () => {}; // the registry's own load-time notes (hand_detection) are not test output
    const { exerciseRegistry } = require(path.join(backend, 'utils', 'exerciseRegistry.js'));
    console.warn = warn;
    for (const id of ids) {
      const b = exerciseRegistry[id];
      if (!b) { problems.push(`${id}: missing from the backend registry`); continue; }
      if ((b.type === 'hold') !== (rules[id].type === 'hold')) problems.push(`${id}: backend type ${b.type}`);
    }
  }
  const ok = problems.length === 0;
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${ids.length} trackers complete; ${backendChecked} library exercises point at real trackers${ok ? '' : '\n      ' + problems.join('\n      ')}`);
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
