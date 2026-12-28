// Pose rig for "Bones", the skeleton coach. Pure geometry, no React.
//
// Every exercise has a REST pose (progress 0) and a WORK pose (progress 1).
// A pose is described by joint ANGLES, not points, so interpolating between
// two poses can never stretch a bone. Hands or feet that must stay put (feet
// on the floor in a squat, hands on the bar in a pull-up) are solved with
// two-bone inverse kinematics instead.
//
// Angles: degrees, 0 = pointing straight down, +90 = forward (facing
// direction, screen right), 180 = up, -90 = backward.
// Coordinates: SVG units in a 160 x 170 box; the floor is at y = 150.

export const BONE = { torso: 46, neck: 7, head: 13, upperArm: 26, forearm: 24, thigh: 34, shin: 32, foot: 10 };
export const FLOOR_Y = 150;
const SHOULDER_HALF = 15; // front view
const HIP_HALF = 8;

const rad = (d) => (d * Math.PI) / 180;
const dir = (deg) => ({ x: Math.sin(rad(deg)), y: Math.cos(rad(deg)) });
const add = (p, d, len) => ({ x: p.x + d.x * len, y: p.y + d.y * len });
const lerp = (a, b, t) => a + (b - a) * t;

/** Two-bone IK: root -> mid -> end reaching `target`; `bendDir` picks which way the joint bends. */
function solveIK(root, target, a, b, bendDir) {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const d = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.01, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const cands = [base + alpha, base - alpha].map((ang) => ({ x: root.x + a * Math.cos(ang), y: root.y + a * Math.sin(ang) }));
  const midX = (root.x + target.x) / 2;
  const midY = (root.y + target.y) / 2;
  const score = (c) => (c.x - midX) * bendDir[0] + (c.y - midY) * bendDir[1];
  const mid = score(cands[0]) >= score(cands[1]) ? cands[0] : cands[1];
  // end point: from mid toward target at length b
  const ex = target.x - mid.x;
  const ey = target.y - mid.y;
  const el = Math.hypot(ex, ey) || 1;
  return { mid, end: { x: mid.x + (ex / el) * b, y: mid.y + (ey / el) * b } };
}

/*
 * Pose fields
 *   hip: [x, y]           root position (side view) / pelvis centre (front)
 *   torso: deg            hip -> shoulder direction
 *   head: deg             extra head tilt
 *   arms: [upper, fore]   FK angles (both arms unless armsFar is given)
 *   legs: [thigh, shin]   FK angles (both legs unless legsFar is given)
 *   armsFar / legsFar     FK angles of the far limbs, when they move differently
 *   armLen / foreLen / thighLen / shinLen   drawn length factor (default 1;
 *                         a number, or [near, far]): a limb pointing at the
 *                         camera looks shorter. foreLen defaults to armLen
 *   torsoLen              the same for the torso and head (a torso leaning
 *                         toward the camera); shoulderW scales the front-view
 *                         shoulder width (a twisted torso)
 *   spineBend             bows the spine (+ rounds the back, - arches it)
 *   foot: [near, far]     foot direction (null = flat on the floor / flexed)
 *   feetAt / handsAt: [[x,y] | null, [x,y] | null]  IK targets that move
 *                         between rest and work (null = that limb uses FK)
 * Exercise fields
 *   view: 'side' | 'front'
 *   plantFeet / plantHands: [[x,y] | null near, [x,y] | null far]  fixed IK
 *                         targets (override FK; null = that limb uses FK)
 *   kneeBend / elbowBend: [dx, dy] preferred bend direction for IK (front
 *                         view: mirrored for the far limb), or [[near], [far]]
 *   prop: 'dumbbell' | 'barbell' | 'bar' | null
 *   prop: also 'handle' (a bar end seen side-on) and 'wheel'
 *   scenery: shapes drawn behind Bones: ['rect', x, y, w, h], ['line', x1,
 *            y1, x2, y2, width], ['dot', x, y, r], ['mat', x, y, w, h]
 *   anchors: [[x,y] | null, [x,y] | null]  a cable from that point to the hand
 *   band: 'hands' | 'knees' | 'ankles'     a band between the two limbs
 *   footPlate: true       a leg-press plate under the feet
 *   floor: false          no floor line (hanging, or seen from above)
 *   face: 'front'         a face-on head on a side-view body (side plank)
 *   headBehind: true      draw the near arm over the head (hands passing the face)
 *   hold: true            a timed hold: Bones breathes in the good position
 *                         instead of following the live progress
 *   walk: true            the breathing loop is a walking step (carries)
 */
const STAND = { hip: [78, 84], torso: 180, head: 0, arms: [3, 4], legs: [0, 0] };
// Lying face up (head to the left), face down (head to the right).
const SUPINE = { hip: [84, 138], torso: -90, head: 0, arms: [88, 90], legs: [0, 0] };
const PRONE = { hip: [72, 140], torso: 90, head: -15, arms: [60, 90], armLen: 0.7, legs: [-88, -88], foot: [-95, -95] };
// Hands and knees: knee under the hip, shin flat behind it.
const QUAD = { hip: [66, 114], torso: 107.7, head: 20, arms: [0, 0], legs: [0, 0] };
const BENCH = [['rect', 22, 108, 92, 7], ['line', 32, 115, 32, FLOOR_Y, 3], ['line', 104, 115, 104, FLOOR_Y, 3]];
const SEAT = [['rect', 50, 120, 44, 6], ['line', 72, 126, 72, FLOOR_Y, 3]];

export const COACH_POSES = {
  bicep_curl: {
    view: 'side', prop: 'dumbbell',
    rest: { ...STAND, arms: [3, 6] },
    work: { ...STAND, arms: [-8, 150] }
  },
  squat: {
    view: 'side', prop: null,
    plantFeet: [[82, FLOOR_Y], [87, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, arms: [6, 6] },
    work: { ...STAND, hip: [60, 116], torso: 142, head: -12, arms: [88, 90] }
  },
  lunge: {
    view: 'side', prop: null,
    plantFeet: [[106, FLOOR_Y], [50, FLOOR_Y]], kneeBend: [1, 0.25],
    rest: { ...STAND, hip: [78, 86], arms: [4, 4] },
    work: { ...STAND, hip: [76, 114], torso: 178, arms: [4, 4] }
  },
  pushup: {
    view: 'side', prop: null,
    plantFeet: [[6, 148], [10, 148]], kneeBend: [0, -1],
    plantHands: [[107, FLOOR_Y], [111, FLOOR_Y]], elbowBend: [-1, -0.2],
    rest: { hip: [66, 120], torso: 115, head: -20, arms: [0, 0], legs: [-65, -65] },
    work: { hip: [71, 136], torso: 100, head: -12, arms: [0, 0], legs: [-80, -80] }
  },
  plank: {
    view: 'side', prop: null, hold: true,
    plantFeet: [[8, 148], [12, 148]], kneeBend: [0, -1],
    rest: { hip: [72, 134], torso: 102, head: -14, arms: [0, 90], legs: [-77, -77] },
    work: { hip: [72, 131], torso: 103, head: -14, arms: [0, 90], legs: [-77, -77] }
  },
  situp: {
    view: 'side', prop: null,
    plantFeet: [[122, FLOOR_Y], [126, FLOOR_Y]], kneeBend: [0, -1],
    rest: { hip: [82, 146], torso: -95, head: 0, arms: [95, 80], legs: [0, 0], armsRel: true },
    // -210 (= 150) so the torso rotates UP through vertical, not down through the floor
    work: { hip: [82, 146], torso: -210, head: 15, arms: [55, 60], legs: [0, 0], armsRel: true }
  },
  shoulder_press: {
    view: 'front', prop: 'dumbbell',
    rest: { ...STAND, arms: [88, 178] },
    work: { ...STAND, arms: [168, 176] }
  },
  lateral_raise: {
    view: 'front', prop: 'dumbbell',
    rest: { ...STAND, arms: [10, 12] },
    work: { ...STAND, arms: [88, 92] }
  },
  deadlift: {
    view: 'side', prop: 'barbell',
    plantFeet: [[84, FLOOR_Y], [89, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [80, 85], arms: [2, 2] },
    work: { ...STAND, hip: [64, 96], torso: 102, head: -25, arms: [-2, -2] }
  },
  pullup: {
    view: 'side', prop: 'bar',
    plantHands: [[82, 16], [86, 16]], elbowBend: [0.6, 1],
    rest: { hip: [80, 112], torso: 180, head: 0, arms: [180, 180], legs: [8, -55] },
    work: { hip: [80, 70], torso: 176, head: -8, arms: [180, 180], legs: [15, -60] }
  },

  // ---------------- arms ----------------
  pushdown: {
    view: 'side', prop: 'handle', anchors: [[106, -12], null],
    rest: { ...STAND, torso: 174, arms: [-4, 100] },
    work: { ...STAND, torso: 174, arms: [-4, 4] }
  },
  kickback: {
    view: 'side', prop: 'dumbbell',
    plantFeet: [[84, FLOOR_Y], [89, FLOOR_Y]], kneeBend: [1, 0],
    rest: { hip: [68, 94], torso: 115, head: -18, arms: [-65, 25], legs: [0, 0] },
    work: { hip: [68, 94], torso: 115, head: -18, arms: [-65, -62], legs: [0, 0] }
  },
  overhead_extension: {
    view: 'side', prop: 'dumbbell', headBehind: true,
    plantFeet: [[80, FLOOR_Y], [84, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [78, 88], arms: [165, 176] },
    work: { ...STAND, hip: [78, 88], arms: [165, 287] } // 287 = -73: the forearm swings back over the head
  },
  skull_crusher: {
    view: 'side', prop: 'dumbbell', scenery: BENCH, headBehind: true,
    plantFeet: [[122, FLOOR_Y], [126, FLOOR_Y]], kneeBend: [0, -1],
    rest: { hip: [100, 102], torso: -90, head: 0, arms: [190, 185], legs: [0, 0] },
    work: { hip: [100, 102], torso: -90, head: 0, arms: [190, 300], legs: [0, 0] }
  },

  // ---------------- push ----------------
  pike_pushup: {
    view: 'side',
    plantFeet: [[38, FLOOR_Y], [42, FLOOR_Y]], kneeBend: [0.3, 1],
    plantHands: [[114, FLOOR_Y], [118, FLOOR_Y]], elbowBend: [-1, 0],
    rest: { hip: [68, 92], torso: 79, head: 40, arms: [0, 0], legs: [0, 0] },
    work: { hip: [72, 98], torso: 62, head: 30, arms: [0, 0], legs: [0, 0] }
  },
  wall_pushup: {
    view: 'side', scenery: [['line', 133, -12, 133, FLOOR_Y, 4]],
    plantFeet: [[60, FLOOR_Y], [64, FLOOR_Y]], kneeBend: [1, 0],
    plantHands: [[130, 48], [130, 52]], elbowBend: [0, 1],
    rest: { hip: [72, 90], torso: 168.7, head: 0, arms: [0, 0], legs: [0, 0] },
    work: { hip: [81, 93], torso: 159.8, head: -6, arms: [0, 0], legs: [0, 0] }
  },
  bench_press: {
    view: 'side', prop: 'barbell', scenery: BENCH,
    plantFeet: [[122, FLOOR_Y], [126, FLOOR_Y]], kneeBend: [0, -1],
    rest: { hip: [100, 102], torso: -90, head: 0, arms: [182, 178], legs: [0, 0] },
    work: { hip: [100, 102], torso: -90, head: 0, arms: [45, 175], legs: [0, 0] }
  },
  chest_press: {
    view: 'side', prop: 'handle', scenery: [['rect', 56, 62, 7, 58], ...SEAT],
    rest: { hip: [70, 118], torso: 180, head: 0, arms: [-30, 92], legs: [90, 0] },
    work: { hip: [70, 118], torso: 180, head: 0, arms: [88, 90], legs: [90, 0] }
  },
  chest_fly: {
    view: 'front', prop: 'handle', anchors: [[158, 4], [-2, 4]], elbowBend: [1, 0.4],
    rest: { ...STAND, handsAt: [[142, 50], [14, 50]] },
    work: { ...STAND, handsAt: [[83, 58], [73, 58]] }
  },
  floor_fly: {
    view: 'side', prop: 'dumbbell',
    plantFeet: [[118, FLOOR_Y], [122, FLOOR_Y]], kneeBend: [0, -1],
    rest: { ...SUPINE, arms: [180, 180] },
    work: { ...SUPINE, arms: [160, 150], armLen: 0.38 }
  },
  dip: {
    view: 'side', scenery: [['line', 56, 92, 124, 92, 4], ['line', 62, 92, 62, FLOOR_Y, 3], ['line', 118, 92, 118, FLOOR_Y, 3]],
    plantHands: [[84, 90], [88, 90]], elbowBend: [-1, 0],
    rest: { hip: [76, 88], torso: 170, head: 0, arms: [0, 0], legs: [10, -70] },
    work: { hip: [72, 98], torso: 160, head: -5, arms: [0, 0], legs: [10, -70] }
  },

  // ---------------- pull ----------------
  face_pull: {
    view: 'side', prop: 'handle', anchors: [[158, 26], null], elbowBend: [-0.6, -1], headBehind: true,
    rest: { ...STAND, hip: [72, 84], torso: 176, handsAt: [[124, 40], [124, 42]] },
    work: { ...STAND, hip: [72, 84], torso: 179, head: -4, handsAt: [[86, 22], [86, 24]] }
  },
  pull_apart: {
    view: 'front', band: 'hands',
    rest: { ...STAND, arms: [92, 92], armLen: 0.12 },
    work: { ...STAND, arms: [90, 90] }
  },
  reverse_fly: {
    view: 'front', prop: 'dumbbell',
    plantFeet: [[92, FLOOR_Y], [68, FLOOR_Y]], kneeBend: [0.3, 0],
    rest: { ...STAND, hip: [80, 88], torsoLen: 0.62, arms: [4, 4] },
    work: { ...STAND, hip: [80, 88], torsoLen: 0.62, arms: [82, 88] }
  },
  prone_ytw: {
    view: 'side', headBehind: true,
    rest: { ...PRONE, head: -15, arms: [78, 80], armLen: 0.82 },
    work: { ...PRONE, head: -22, arms: [100, 102], armLen: 0.82 }
  },
  lat_pulldown: {
    view: 'side', prop: 'handle', anchors: [[78, -14], null], elbowBend: [-0.3, 1], headBehind: true,
    scenery: [['rect', 54, 119, 40, 6], ['line', 74, 125, 74, FLOOR_Y, 3], ['rect', 98, 103, 16, 6]],
    rest: { hip: [76, 117], torso: 188, head: 0, arms: [0, 0], legs: [90, 0], handsAt: [[73, 24], [76, 24]] },
    work: { hip: [76, 117], torso: 192, head: -10, arms: [0, 0], legs: [90, 0], handsAt: [[86, 56], [89, 56]] }
  },
  straight_arm_pulldown: {
    view: 'side', prop: 'handle', anchors: [[158, -8], null],
    plantFeet: [[82, FLOOR_Y], [86, FLOOR_Y]], kneeBend: [1, 0],
    rest: { hip: [72, 88], torso: 160, head: -6, arms: [75, 78], legs: [0, 0] },
    work: { hip: [72, 88], torso: 160, head: -6, arms: [0, 3], legs: [0, 0] }
  },
  bent_row: {
    view: 'side', prop: 'dumbbell',
    plantFeet: [[84, FLOOR_Y], [89, FLOOR_Y]], kneeBend: [1, 0],
    rest: { hip: [66, 94], torso: 112, head: -20, arms: [0, 2], legs: [0, 0] },
    work: { hip: [66, 94], torso: 112, head: -20, arms: [-110, -10], legs: [0, 0] }
  },
  seated_row: {
    view: 'side', prop: 'handle', anchors: [[158, 130], null], scenery: [['rect', 121, 124, 7, 26]],
    plantFeet: [[118, 146], [120, 146]], kneeBend: [0, -1],
    rest: { hip: [54, 140], torso: 176, head: 0, arms: [88, 90], legs: [0, 0] },
    work: { hip: [54, 140], torso: 186, head: 0, arms: [-60, 95], legs: [0, 0] }
  },
  inverted_row: {
    view: 'side', scenery: [['line', 53, 66, 53, FLOOR_Y, 2], ['dot', 53, 66, 4]],
    plantFeet: [[140, 148], [144, 148]], kneeBend: [0, -1],
    plantHands: [[51, 64.6], [55, 64.6]], elbowBend: [0.2, 1],
    rest: { hip: [78, 125.4], torso: -110, head: 0, arms: [0, 0], legs: [0, 0] },
    work: { hip: [81.5, 117.5], torso: -117.5, head: 0, arms: [0, 0], legs: [0, 0] }
  },

  // ---------------- legs ----------------
  leg_press: {
    view: 'side', footPlate: true, scenery: [['line', 26, 94, 64, 132, 6], ['line', 58, 132, 92, 132, 6]],
    kneeBend: [-0.5, -1],
    rest: { hip: [70, 122], torso: -135, head: 10, arms: [20, 40], legs: [0, 0], feetAt: [[125, 90], [129, 90]] },
    work: { hip: [70, 122], torso: -135, head: 10, arms: [20, 40], legs: [0, 0], feetAt: [[108.6, 99.7], [112.6, 99.7]] }
  },
  wall_sit: {
    view: 'side', hold: true, scenery: [['line', 49, -12, 49, FLOOR_Y, 4]],
    plantFeet: [[92, FLOOR_Y], [96, FLOOR_Y]], kneeBend: [1, -0.2],
    rest: { hip: [58, 118], torso: 180, head: 0, arms: [10, 20], legs: [0, 0] },
    work: { hip: [58, 117], torso: 180, head: 0, arms: [10, 20], legs: [0, 0] }
  },
  lateral_lunge: {
    view: 'front',
    plantFeet: [[114, FLOOR_Y], [46, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [80, 90], arms: [-35, -100] },
    work: { ...STAND, hip: [96, 104], torsoLen: 0.9, arms: [-35, -100] }
  },
  step_up: {
    view: 'side', scenery: [['rect', 96, 130, 44, 20]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [84, 92], torso: 172, arms: [8, 10], feetAt: [[112, 130], [80, FLOOR_Y]] },
    work: { ...STAND, hip: [110, 64], torso: 180, arms: [-6, 4], feetAt: [[112, 130], [102, 104]] }
  },
  calf_raise: {
    view: 'side', kneeBend: [1, 0],
    rest: { ...STAND, feetAt: [[82, FLOOR_Y], [86, FLOOR_Y]], foot: [90, 90] },
    work: { ...STAND, hip: [78, 76], feetAt: [[80, 141], [84, 141]], foot: [42, 42] }
  },
  single_leg_rdl: {
    view: 'side', prop: 'dumbbell',
    plantFeet: [[82, FLOOR_Y], null], kneeBend: [1, 0],
    rest: { ...STAND, hip: [80, 85], arms: [2, 2], legsFar: [-8, -14] },
    work: { hip: [72, 90], torso: 110, head: -10, arms: [0, 0], legs: [0, 0], legsFar: [-70, -70] }
  },
  glute_bridge: {
    view: 'side',
    plantFeet: [[104, FLOOR_Y], [108, FLOOR_Y]], kneeBend: [0, -1],
    rest: { ...SUPINE },
    work: { ...SUPINE, hip: [77.8, 115], torso: -60, head: 30 }
  },
  single_leg_bridge: {
    view: 'side',
    plantFeet: [[104, FLOOR_Y], null], kneeBend: [0, -1],
    rest: { ...SUPINE, legsFar: [140, 140] },
    work: { ...SUPINE, hip: [77.8, 115], torso: -60, head: 30, legsFar: [120, 120] }
  },
  hip_abduction: {
    view: 'front',
    plantFeet: [null, [70, FLOOR_Y]],
    rest: { ...STAND, arms: [20, -40], legs: [2, 2] },
    work: { ...STAND, torso: 184, arms: [20, -40], legs: [38, 38] }
  },
  lateral_walk: {
    view: 'front', band: 'ankles', kneeBend: [1, 0],
    rest: { ...STAND, hip: [80, 92], arms: [-35, -100], feetAt: [[96, FLOOR_Y], [66, FLOOR_Y]] },
    work: { ...STAND, hip: [88, 92], arms: [-35, -100], feetAt: [[116, FLOOR_Y], [68, FLOOR_Y]] }
  },
  leg_curl: {
    view: 'side',
    rest: { ...PRONE },
    work: { ...PRONE, legs: [-88, -195], foot: [-105, -95] } // -195 = 165: the heel swings up, not through the floor
  },

  // ---------------- core ----------------
  side_plank: {
    view: 'side', face: 'front', hold: true,
    plantFeet: [[17.2, 147.2], [16.8, 144.8]], kneeBend: [0, -1],
    rest: { hip: [81.7, 132.4], torso: 102.9, head: 0, arms: [0, 90], armsFar: [180, 180], legs: [0, 0] },
    work: { hip: [81.7, 130.6], torso: 102.2, head: 0, arms: [0, 90], armsFar: [180, 180], legs: [0, 0] }
  },
  hollow_hold: {
    view: 'side', hold: true,
    rest: { hip: [82, 140], torso: -104, head: 14, arms: [100, 100], legs: [104, 104], foot: [104, 104] },
    work: { hip: [82, 140], torso: -106, head: 16, arms: [101, 101], legs: [102, 102], foot: [102, 102] }
  },
  crunch: {
    view: 'side',
    plantFeet: [[118, FLOOR_Y], [122, FLOOR_Y]], kneeBend: [0, -1],
    rest: { ...SUPINE, arms: [86, 88] },
    work: { ...SUPINE, torso: -120, head: 12, arms: [76, 80] }
  },
  curl_up: {
    view: 'side',
    plantFeet: [[118, FLOOR_Y], null], kneeBend: [0, -1],
    rest: { ...SUPINE, arms: [70, 105], legsFar: [92, 92] },
    work: { ...SUPINE, torso: -102, head: 4, arms: [66, 108], legsFar: [92, 92] }
  },
  reverse_crunch: {
    view: 'side',
    rest: { ...SUPINE, legs: [170, 80] },
    work: { ...SUPINE, hip: [82, 130], torso: -80, head: 10, legs: [215, 125] }
  },
  leg_raise: {
    view: 'side',
    rest: { ...SUPINE, legs: [94, 94] },
    work: { ...SUPINE, legs: [175, 175] }
  },
  hanging_knee_raise: {
    view: 'side', floor: false, headBehind: true, scenery: [['line', 30, 4, 140, 4, 4]],
    plantHands: [[82, 4], [86, 4]], elbowBend: [0.6, 1],
    rest: { hip: [80, 100], torso: 180, head: 0, arms: [180, 180], legs: [5, -30] },
    work: { hip: [80, 96], torso: 186, head: 6, arms: [180, 180], legs: [92, 2] }
  },
  cable_crunch: {
    view: 'side', anchors: [[158, -10], null],
    plantFeet: [[48, 148], [52, 148]], kneeBend: [0, 1],
    rest: { hip: [80, 114], torso: 148, head: 0, arms: [215, 100], armsRel: true, legs: [0, 0] },
    work: { hip: [71, 115], torso: 75, head: 20, arms: [215, 100], armsRel: true, legs: [0, 0] }
  },
  dead_bug: {
    view: 'side',
    rest: { ...SUPINE, arms: [180, 180], legs: [180, 90] },
    // 260 = -100: the far arm reaches back over the head
    work: { ...SUPINE, arms: [180, 180], armsFar: [260, 260], legs: [96, 96], legsFar: [180, 90] }
  },
  bird_dog: {
    view: 'side', kneeBend: [0, 1],
    plantHands: [[110, FLOOR_Y], null],
    rest: { ...QUAD, armsFar: [0, 0], feetAt: [[34, 148], [38, 148]] },
    work: { ...QUAD, hip: [66, 113], torso: 106, head: 8, armsFar: [90, 90], feetAt: [[0, 110], [38, 148]] }
  },
  mountain_climber: {
    view: 'side', kneeBend: [0.4, 1],
    plantHands: [[107, FLOOR_Y], [111, FLOOR_Y]], elbowBend: [-1, -0.2],
    rest: { hip: [66, 120], torso: 115, head: -20, arms: [0, 0], legs: [0, 0], feetAt: [[6, 148], [10, 148]] },
    work: { hip: [66, 116], torso: 113, head: -20, arms: [0, 0], legs: [0, 0], feetAt: [[64, 138], [10, 148]] }
  },
  ab_wheel: {
    view: 'side', prop: 'wheel', kneeBend: [0, 1],
    plantFeet: [[0, 140], [4, 140]],
    rest: { hip: [34, 114], torso: 112, head: 15, arms: [0, 0], legs: [0, 0], handsAt: [[80, 144], [82, 144]] },
    work: { hip: [60, 132], torso: 100, head: 0, arms: [0, 0], legs: [0, 0], handsAt: [[152, 138], [154, 138]] }
  },
  pallof_press: {
    view: 'side', prop: 'handle',
    plantFeet: [[84, FLOOR_Y], [72, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [78, 86], arms: [-30, 92] },
    work: { ...STAND, hip: [78, 86], arms: [88, 90] }
  },
  woodchop: {
    view: 'front', prop: 'handle', anchors: [[158, -12], null], kneeBend: [1, 0], elbowBend: [0.5, 1],
    plantFeet: [[104, FLOOR_Y], [56, FLOOR_Y]],
    rest: { ...STAND, hip: [82, 90], torso: 174, shoulderW: 0.45, handsAt: [[118, 12], [114, 14]] },
    work: { ...STAND, hip: [72, 104], torso: 188, shoulderW: 0.45, handsAt: [[50, 108], [48, 108]] }
  },
  russian_twist: {
    view: 'front', elbowBend: [0.6, 1],
    rest: { hip: [80, 138], torso: 180, torsoLen: 0.86, head: 0, arms: [0, 0], legs: [160, 10], thighLen: 0.6, shinLen: 0.92, handsAt: [[82, 108], [78, 108]] },
    work: { hip: [80, 138], torso: 176, torsoLen: 0.86, head: 0, arms: [0, 0], legs: [160, 10], thighLen: 0.6, shinLen: 0.92, shoulderW: 0.55, handsAt: [[112, 126], [108, 124]] }
  },
  carry: {
    view: 'side', prop: 'dumbbell', hold: true, walk: true,
    rest: { ...STAND, arms: [0, 0], legs: [16, 6], legsFar: [-14, -18] },
    work: { ...STAND, arms: [0, 0], legs: [-14, -18], legsFar: [16, 6] }
  },

  // ---------------- balance & mobility ----------------
  single_leg_stand: {
    view: 'side', hold: true,
    plantFeet: [null, [80, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, arms: [14, 16], legs: [70, -5] },
    work: { ...STAND, hip: [78, 85], arms: [15, 18], legs: [72, -4] }
  },
  tandem_stance: {
    view: 'front', hold: true,
    plantFeet: [[81, FLOOR_Y], [77, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, arms: [55, 70] },
    work: { ...STAND, arms: [57, 72] }
  },
  clock_reach: {
    view: 'front',
    plantFeet: [null, [72, FLOOR_Y]], kneeBend: [1, 0],
    rest: { ...STAND, hip: [76, 86], arms: [20, -40], legs: [4, 4] },
    work: { ...STAND, hip: [72, 90], torso: 184, arms: [20, -40], legs: [38, 40] }
  },
  cat_cow: {
    view: 'side', kneeBend: [0, 1],
    plantFeet: [[34, 148], [38, 148]],
    plantHands: [[110, FLOOR_Y], [114, FLOOR_Y]], elbowBend: [-1, 0],
    rest: { ...QUAD, head: -35, spineBend: -6 }, // cow: look up, belly drops
    work: { ...QUAD, hip: [66, 112], head: 55, spineBend: 9 } // cat: round up, chin down
  },
  worlds_greatest: {
    view: 'side', kneeBend: [1, -0.3], headBehind: true,
    plantFeet: [[110, FLOOR_Y], [22, 146]],
    plantHands: [null, [114, FLOOR_Y]], elbowBend: [-1, 0],
    rest: { hip: [72, 116], torso: 105, head: 10, arms: [12, 12], legs: [0, 0] },
    work: { hip: [72, 114], torso: 112, head: -40, arms: [180, 182], legs: [0, 0] }
  },
  open_book: {
    // seen from above: lying on the side, knees bent forward (down the picture)
    view: 'side', floor: false, scenery: [['mat', 2, 96, 156, 66]],
    rest: { hip: [62, 118], torso: 90, head: 0, arms: [30, 30], armsFar: [30, 30], legs: [0, -90] },
    work: { hip: [62, 118], torso: 90, head: 0, arms: [178, 180], armsFar: [30, 30], legs: [0, -90] }
  },
  ankle_rock: {
    view: 'side', kneeBend: [[0.4, -1], [0, 1]],
    plantFeet: [[100, FLOOR_Y], [14, 148]],
    rest: { hip: [58, 118], torso: 180, head: 0, arms: [30, 70], legs: [0, 0] },
    work: { hip: [70, 118], torso: 176, head: 0, arms: [30, 70], legs: [0, 0] }
  },
  hip_flexor_stretch: {
    view: 'side', hold: true, headBehind: true, kneeBend: [[0.3, -1], [0, 1]],
    plantFeet: [[106, FLOOR_Y], [12, 146]],
    rest: { hip: [66, 118], torso: 182, head: 0, arms: [176, 178], legs: [0, 0] },
    work: { hip: [67, 118], torso: 183, head: 0, arms: [177, 179], legs: [0, 0] }
  },
  childs_pose: {
    view: 'side', hold: true, kneeBend: [1, 0.6],
    plantFeet: [[48, 148], [52, 148]],
    rest: { hip: [50, 132], torso: 85, head: 10, arms: [88, 90], legs: [0, 0] },
    work: { hip: [50, 131], torso: 86, head: 10, arms: [88, 90], legs: [0, 0] }
  },
  hamstring_stretch: {
    view: 'side', hold: true, kneeBend: [1, 0],
    plantFeet: [[112, FLOOR_Y], [66, FLOOR_Y]],
    rest: { hip: [78, 96], torso: 110, head: 0, arms: [-15, -20], legs: [0, 0], foot: [160, null] },
    work: { hip: [78, 96], torso: 108, head: 0, arms: [-14, -19], legs: [0, 0], foot: [160, null] }
  },
  figure4_stretch: {
    view: 'side', hold: true,
    scenery: [['rect', 46, 122, 50, 6], ['line', 52, 128, 52, FLOOR_Y, 3], ['line', 90, 128, 90, FLOOR_Y, 3]],
    rest: { hip: [70, 118], torso: 150, head: -10, arms: [40, 60], legs: [85, 92], legsFar: [90, 0], thighLen: [0.45, 1] },
    work: { hip: [70, 118], torso: 148, head: -10, arms: [40, 60], legs: [85, 92], legsFar: [90, 0], thighLen: [0.45, 1] }
  },
  doorway_stretch: {
    view: 'side', hold: true, scenery: [['rect', 58, -12, 7, 162]], // the door jamb
    plantFeet: [[98, FLOOR_Y], [64, FLOOR_Y]], kneeBend: [1, 0],
    rest: { hip: [80, 87], torso: 176, head: 0, arms: [-95, 180], armLen: [0.55, 1], foreLen: 1, armsFar: [3, 4], legs: [0, 0] },
    work: { hip: [81, 87], torso: 175, head: 0, arms: [-95, 180], armLen: [0.55, 1], foreLen: 1, armsFar: [3, 4], legs: [0, 0] }
  }
};

export const hasCoachPose = (id) => !!COACH_POSES[id];

/** Plain-language coaching steps shown while Bones demonstrates. */
export const COACH_STEPS = {
  bicep_curl: ['Stand tall, arms by your sides', 'Pin your elbows to your ribs', 'Curl up, squeeze at the top', 'Lower slowly all the way down'],
  squat: ['Feet shoulder-width apart', 'Push your hips back, chest up', 'Sink until thighs are level', 'Drive up through your heels'],
  lunge: ['Stand tall, hands on hips', 'Step forward into a long stride', 'Drop the back knee toward the floor', 'Push back up to standing'],
  pushup: ['Hands under shoulders', 'Body in one straight line', 'Lower your chest to the floor', 'Press back up, arms straight'],
  plank: ['Elbows under shoulders', 'Squeeze glutes and core', 'Straight line head to heels', 'Breathe and hold steady'],
  situp: ['Lie back, knees bent', 'Feet flat on the floor', 'Curl up toward your knees', 'Lower back down with control'],
  shoulder_press: ['Weights at shoulder height', 'Brace your core', 'Press straight overhead', 'Lower back to your shoulders'],
  lateral_raise: ['Arms by your sides', 'Soft bend in the elbows', 'Raise out to shoulder height', 'Lower slowly, no swinging'],
  deadlift: ['Bar over mid-foot', 'Hinge at the hips, back flat', 'Stand up tall, hips through', 'Lower the bar along your legs'],
  pullup: ['Grip the bar, arms straight', 'Pull shoulders down and back', 'Pull your chin over the bar', 'Lower all the way to a hang'],
  pushdown: ['Elbows pinned to your sides', 'Hands start at chest height', 'Push down to straight arms', 'Let it rise back slowly'],
  kickback: ['Hinge forward, back flat', 'Upper arm along your body', 'Straighten your arm back', 'Lower the weight slowly'],
  overhead_extension: ['Weight overhead, arms straight', 'Elbows point at the ceiling', 'Lower it behind your head', 'Press back up to straight'],
  skull_crusher: ['Lie back, arms straight up', 'Keep your upper arms still', 'Bend your elbows to your forehead', 'Press back up to straight'],
  pike_pushup: ['Hands down, hips high', 'Make an upside-down V', 'Lower your head to the floor', 'Press back up'],
  wall_pushup: ['Hands on the wall, shoulder height', 'Body in one straight line', 'Bend your elbows, chest to the wall', 'Push back to straight arms'],
  bench_press: ['Lie back, feet on the floor', 'Arms straight over your chest', 'Lower the weight to your chest', 'Press back up'],
  chest_press: ['Sit tall, back on the pad', 'Handles at chest height', 'Press until your arms are straight', 'Bring them back slowly'],
  chest_fly: ['Face the camera', 'Arms wide, soft elbows', 'Hug the handles together', 'Open back out slowly'],
  floor_fly: ['Lie back, arms straight up', 'Soft bend in the elbows', 'Lower your arms out to the sides', 'Squeeze them back up'],
  dip: ['Arms straight, shoulders down', 'Lean slightly forward', 'Lower until your elbows reach 90°', 'Push back up to straight'],
  face_pull: ['Arms out at face height', 'Elbows high and wide', 'Pull the rope to your face', 'Return slowly, arms long'],
  pull_apart: ['Face the camera', 'Arms straight out in front', 'Pull the band wide to your chest', 'Return slowly'],
  reverse_fly: ['Face the camera, hinge forward', 'Arms hanging, soft elbows', 'Raise your arms out wide', 'Lower slowly'],
  prone_ytw: ['Lie face down', 'Arms out in a Y, thumbs up', 'Lift your arms off the floor', 'Lower with control'],
  lat_pulldown: ['Arms straight up on the bar', 'Chest up, lean back a little', 'Pull the bar to your upper chest', 'Let it rise slowly'],
  straight_arm_pulldown: ['Arms straight out in front', 'Hinge a little forward', 'Sweep the bar down to your thighs', 'Let it rise to eye level'],
  bent_row: ['Hinge forward, back flat', 'Arms hanging straight', 'Row the weight to your hip', 'Lower it all the way'],
  seated_row: ['Sit tall, arms straight', 'Shoulders down and back', 'Row the handle to your belly', 'Reach forward slowly'],
  inverted_row: ['Hang under the bar, body straight', 'Heels on the floor', 'Pull your chest to the bar', 'Lower to straight arms'],
  leg_press: ['Back flat against the seat', 'Feet hip-width on the plate', 'Lower until your knees reach 90°', 'Press to almost straight legs'],
  wall_sit: ['Back flat against the wall', 'Slide down, thighs level', 'Knees over your ankles', 'Breathe and hold'],
  lateral_lunge: ['Face the camera, feet wide', 'Sit back into one hip', 'Keep the other leg straight', 'Push back to the middle'],
  step_up: ['One foot up on the step', 'Drive through the top heel', 'Stand tall on the step', 'Step down with control'],
  calf_raise: ['Stand tall, feet hip-width', 'Rise high onto your toes', 'Pause at the top', 'Lower your heels slowly'],
  single_leg_rdl: ['Stand on one leg', 'Hinge forward, back flat', 'The other leg reaches back', 'Stand back up tall'],
  glute_bridge: ['Lie back, knees bent', 'Feet flat, hip-width', 'Drive your hips up', 'Lower slowly to the floor'],
  single_leg_bridge: ['Lie back, one foot planted', 'The other leg lifted', 'Drive your hips up', 'Lower slowly'],
  hip_abduction: ['Face the camera', 'Stand tall, core tight', 'Lift your leg out to the side', 'Lower it slowly'],
  lateral_walk: ['Face the camera, band on', 'Sit into a mini squat', 'Step wide to the side', 'Bring the other foot in'],
  leg_curl: ['Lie face down, legs long', 'Hips pressed down', 'Curl your heel to your glutes', 'Lower it slowly'],
  side_plank: ['Elbow under your shoulder', 'Stack your feet', 'Lift your hips into a line', 'Breathe and hold'],
  hollow_hold: ['Lie on your back', 'Press your lower back down', 'Lift shoulders and legs', 'Breathe and hold'],
  crunch: ['Lie back, knees bent', 'Reach toward your knees', 'Curl your shoulders up', 'Lower back down slowly'],
  curl_up: ['One knee bent, one leg long', 'Hands under your lower back', 'Lift head and shoulders slightly', 'Pause, then lower'],
  reverse_crunch: ['Lie back, knees up at 90°', 'Arms flat by your sides', 'Curl your knees to your chest', 'Lower slowly'],
  leg_raise: ['Lie back, legs straight', 'Lower back pressed down', 'Raise your legs up', 'Lower them slowly'],
  hanging_knee_raise: ['Hang from the bar', 'Shoulders active, no swinging', 'Raise your knees to your chest', 'Lower slowly'],
  cable_crunch: ['Kneel facing the cable', 'Rope beside your head', 'Crunch your ribs to your hips', 'Rise back up slowly'],
  dead_bug: ['Lie back, arms up', 'Knees up at 90°', 'Extend one leg and the other arm', 'Return and switch sides'],
  bird_dog: ['Hands and knees, back flat', 'Reach one leg back', 'And the other arm forward', 'Return and switch sides'],
  mountain_climber: ['High plank, arms straight', 'Hips level', 'Drive one knee to your chest', 'Switch legs quickly'],
  ab_wheel: ['Kneel, hands on the wheel', 'Brace your core', 'Roll out slowly', 'Pull back to your knees'],
  pallof_press: ['Stand side-on to the anchor', 'Hands at your chest', 'Press straight out', "Don't let it twist you"],
  woodchop: ['Face the camera, feet wide', 'Start high on one side', 'Chop down across your body', 'Return up slowly'],
  russian_twist: ['Face the camera, sit back', 'Lean back, chest up', 'Twist your hands to one side', 'Then to the other'],
  carry: ['Weights at your sides', 'Stand tall, shoulders back', 'Walk with small steps', "Don't lean or sway"],
  single_leg_stand: ['Stand tall', 'Lift one knee', 'Balance on one leg', 'Breathe and hold'],
  tandem_stance: ['Face the camera', 'One foot in front of the other', 'Heel to toe, in one line', 'Arms out, hold steady'],
  clock_reach: ['Face the camera', 'Stand on one leg', 'Reach the other foot out to the side', 'Bring it back in'],
  cat_cow: ['Hands and knees', 'Look up, let your belly drop', 'Round your back, chin to chest', 'Move slowly with your breath'],
  worlds_greatest: ['Step into a deep lunge', 'Hand on the floor by your foot', 'Rotate your arm to the sky', 'Return and repeat'],
  open_book: ['Lie on your side, knees bent', 'Arms straight out in front', 'Open the top arm over to the other side', 'Follow your hand with your eyes'],
  ankle_rock: ['Half-kneel, front foot flat', 'Keep the heel down', 'Drive your knee over your toes', 'Rock back and repeat'],
  hip_flexor_stretch: ['Half-kneel, back knee down', 'Tuck your pelvis under', 'Shift forward gently', 'Breathe and hold'],
  childs_pose: ['Kneel and sit back', 'Rest on your heels', 'Arms long, forehead down', 'Breathe and relax'],
  hamstring_stretch: ['Front leg straight, toes up', 'Hinge forward, back flat', 'Feel it behind your thigh', 'Breathe and hold'],
  figure4_stretch: ['Sit tall on a chair', 'Ankle on the other knee', 'Lean forward gently', 'Breathe and hold'],
  doorway_stretch: ['Forearm on the door frame', 'Elbow at shoulder height', 'Step through gently', 'Breathe and hold']
};

const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const lerpTargets = (a, b, t) => (a ? a.map((p, i) => (p && b[i] ? lerp2(p, b[i], t) : null)) : null);

const pair = (v) => (Array.isArray(v) ? v : [v ?? 1, v ?? 1]);
const lerpPair = (a, b, t) => lerp2(pair(a), pair(b), t);
const lerpOpt = (a, b, t) => (a == null || b == null ? null : lerp(a, b, t));

function blendPose(a, b, t) {
  const fa = a.foot || [null, null];
  const fb = b.foot || [null, null];
  return {
    hip: lerp2(a.hip, b.hip, t),
    torso: lerp(a.torso, b.torso, t),
    head: lerp(a.head || 0, b.head || 0, t),
    arms: lerp2(a.arms, b.arms, t),
    legs: lerp2(a.legs, b.legs, t),
    armsFar: lerp2(a.armsFar || a.arms, b.armsFar || b.arms, t),
    legsFar: lerp2(a.legsFar || a.legs, b.legsFar || b.legs, t),
    armLen: lerpPair(a.armLen, b.armLen, t),
    foreLen: lerpPair(a.foreLen ?? a.armLen, b.foreLen ?? b.armLen, t),
    thighLen: lerpPair(a.thighLen, b.thighLen, t),
    shinLen: lerpPair(a.shinLen, b.shinLen, t),
    torsoLen: lerp(a.torsoLen ?? 1, b.torsoLen ?? 1, t),
    shoulderW: lerp(a.shoulderW ?? 1, b.shoulderW ?? 1, t),
    spineBend: lerp(a.spineBend || 0, b.spineBend || 0, t),
    foot: [lerpOpt(fa[0], fb[0], t), lerpOpt(fa[1], fb[1], t)],
    feetAt: lerpTargets(a.feetAt, b.feetAt, t),
    handsAt: lerpTargets(a.handsAt, b.handsAt, t),
    armsRel: a.armsRel
  };
}

/**
 * Joint positions for an exercise at progress t (0 rest .. 1 work; may overshoot a little).
 * Returns { view, near: {shoulder, elbow, wrist, hip, knee, ankle, toe}, far: {...}, neck, head: {x,y,angle}, prop }
 */
export function solvePose(id, t) {
  const ex = COACH_POSES[id];
  if (!ex) return null;
  const p = blendPose(ex.rest, ex.work, Math.max(-0.1, Math.min(1.15, t)));
  const hip = { x: p.hip[0], y: p.hip[1] };
  const tDir = dir(p.torso);
  const neckBase = add(hip, tDir, BONE.torso * p.torsoLen);
  // Skull: sits along the neck direction (torso tilted by the head angle) and
  // is rotated so its top points that way; +head tips it forward (chin down).
  const headDir = p.torso - p.head;
  const headAngle = 180 - headDir;
  const headC = add(neckBase, dir(headDir), (BONE.neck + BONE.head) * Math.max(0.55, p.torsoLen));

  const armAbs = (a) => (p.armsRel ? p.torso - 180 + a : a);
  const limbs = (sign) => {
    // sign: +1 near/right, -1 far/left (front view mirrors angles)
    const front = ex.view === 'front';
    const which = sign > 0 ? 0 : 1;
    const arms = which === 0 ? p.arms : p.armsFar;
    const legs = which === 0 ? p.legs : p.legsFar;
    const sh = front ? { x: neckBase.x + sign * SHOULDER_HALF * p.shoulderW, y: neckBase.y + 3 } : neckBase;
    const hp = front ? { x: hip.x + sign * HIP_HALF, y: hip.y } : hip;
    const m = front ? sign : 1;
    const upperLen = BONE.upperArm * p.armLen[which];
    const foreLen = BONE.forearm * p.foreLen[which];
    const thighLen = BONE.thigh * p.thighLen[which];
    const shinLen = BONE.shin * p.shinLen[which];
    // per-side bend directions are used as given; a shared one is mirrored in front view
    const bend = (b) => (Array.isArray(b[0]) ? b[which] : front ? [b[0] * sign, b[1]] : b);
    let elbow = add(sh, dir(m * armAbs(arms[0])), upperLen);
    let wrist = add(elbow, dir(m * armAbs(arms[1])), foreLen);
    let knee = add(hp, dir(m * legs[0] + (front ? sign * 3 : 0)), thighLen);
    let ankle = add(knee, dir(m * legs[1] + (front ? sign * 2 : 0)), shinLen);
    const handT = (p.handsAt || ex.plantHands)?.[which];
    if (handT) {
      const s = solveIK(sh, { x: handT[0], y: handT[1] }, upperLen, foreLen, bend(ex.elbowBend || [0, 1]));
      elbow = s.mid; wrist = s.end;
    }
    const footT = (p.feetAt || ex.plantFeet)?.[which];
    if (footT) {
      const s = solveIK(hp, { x: footT[0], y: footT[1] }, thighLen, shinLen, bend(ex.kneeBend || [1, 0]));
      knee = s.mid; ankle = s.end;
    }
    const footDir = p.foot[which];
    const toe = front
      ? { x: ankle.x + sign * 5, y: ankle.y + 2 }
      : add(ankle, dir(footDir ?? (footT && ankle.y >= FLOOR_Y - 3 ? 90 : (legs[1] + 90))), BONE.foot);
    return { shoulder: sh, elbow, wrist, hip: hp, knee, ankle, toe };
  };

  // a bowed spine: quadratic control point off the middle, toward the back
  const spineCtrl = p.spineBend && ex.view !== 'front'
    ? add({ x: (hip.x + neckBase.x) / 2, y: (hip.y + neckBase.y) / 2 }, dir(p.torso + 90), p.spineBend * 2)
    : null;

  return {
    view: ex.view,
    prop: ex.prop,
    scenery: ex.scenery || null,
    anchors: ex.anchors || null,
    band: ex.band || null,
    footPlate: !!ex.footPlate,
    floor: ex.floor !== false && ex.prop !== 'bar',
    face: ex.face || (ex.view === 'front' ? 'front' : 'side'),
    headBehind: !!ex.headBehind,
    hold: !!ex.hold,
    walk: !!ex.walk,
    near: limbs(1),
    far: limbs(-1),
    neck: neckBase,
    pelvis: hip,
    spineCtrl,
    head: { x: headC.x, y: headC.y, angle: headAngle, facing: ex.view === 'front' ? 0 : 1 },
    torsoDir: p.torso
  };
}
