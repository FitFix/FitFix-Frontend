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
 *   arms: [upper, fore]   FK angles (both arms; far arm copies near arm)
 *   legs: [thigh, shin]   FK angles
 * Exercise fields
 *   view: 'side' | 'front'
 *   plantFeet / plantHands: [[x,y] near, [x,y] far]  IK targets (override FK)
 *   kneeBend / elbowBend: [dx, dy] preferred bend direction for IK
 *   prop: 'dumbbell' | 'barbell' | 'bar' | null
 */
const STAND = { hip: [78, 84], torso: 180, head: 0, arms: [3, 4], legs: [0, 0] };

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
    view: 'side', prop: null,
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
  pullup: ['Grip the bar, arms straight', 'Pull shoulders down and back', 'Pull your chin over the bar', 'Lower all the way to a hang']
};

function blendPose(a, b, t) {
  return {
    hip: [lerp(a.hip[0], b.hip[0], t), lerp(a.hip[1], b.hip[1], t)],
    torso: lerp(a.torso, b.torso, t),
    head: lerp(a.head || 0, b.head || 0, t),
    arms: [lerp(a.arms[0], b.arms[0], t), lerp(a.arms[1], b.arms[1], t)],
    legs: [lerp(a.legs[0], b.legs[0], t), lerp(a.legs[1], b.legs[1], t)],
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
  const neckBase = add(hip, tDir, BONE.torso);
  // Skull: sits along the neck direction (torso tilted by the head angle) and
  // is rotated so its top points that way; +head tips it forward (chin down).
  const headDir = p.torso - p.head;
  const headAngle = 180 - headDir;
  const headC = add(neckBase, dir(headDir), BONE.neck + BONE.head);

  const armAbs = (a) => (p.armsRel ? p.torso - 180 + a : a);
  const limbs = (sign) => {
    // sign: +1 near/right, -1 far/left (front view mirrors angles)
    const front = ex.view === 'front';
    const sh = front ? { x: neckBase.x + sign * SHOULDER_HALF, y: neckBase.y + 3 } : neckBase;
    const hp = front ? { x: hip.x + sign * HIP_HALF, y: hip.y } : hip;
    const m = front ? sign : 1;
    let elbow = add(sh, dir(m * armAbs(p.arms[0])), BONE.upperArm);
    let wrist = add(elbow, dir(m * armAbs(p.arms[1])), BONE.forearm);
    let knee = add(hp, dir(m * p.legs[0] + (front ? sign * 3 : 0)), BONE.thigh);
    let ankle = add(knee, dir(m * p.legs[1] + (front ? sign * 2 : 0)), BONE.shin);
    const which = sign > 0 ? 0 : 1;
    if (ex.plantHands) {
      const [x, y] = ex.plantHands[which];
      const s = solveIK(sh, { x, y }, BONE.upperArm, BONE.forearm, ex.elbowBend || [0, 1]);
      elbow = s.mid; wrist = s.end;
    }
    if (ex.plantFeet) {
      const [x, y] = ex.plantFeet[which];
      const s = solveIK(hp, { x, y }, BONE.thigh, BONE.shin, ex.kneeBend || [1, 0]);
      knee = s.mid; ankle = s.end;
    }
    const toe = front
      ? { x: ankle.x + sign * 5, y: ankle.y + 2 }
      : add(ankle, dir(ex.plantFeet && ankle.y >= FLOOR_Y - 3 ? 90 : (p.legs[1] + 90)), BONE.foot);
    return { shoulder: sh, elbow, wrist, hip: hp, knee, ankle, toe };
  };

  return {
    view: ex.view,
    prop: ex.prop,
    near: limbs(1),
    far: limbs(-1),
    neck: neckBase,
    pelvis: hip,
    head: { x: headC.x, y: headC.y, angle: headAngle, facing: ex.view === 'front' ? 0 : 1 },
    torsoDir: p.torso
  };
}
