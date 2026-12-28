// What each camera tracker measures. Read by engine/exerciseSignals.js.
//
// One tracker serves every library exercise with the same movement (Hammer
// Curl, Band Curl and Cable Curl all use `bicep_curl`). progress 0 = the
// START position, 1 = the fully worked position; the counter adapts to each
// person's own range but a rep must still reach `minDepth` (default minAmp).
//
// mode
//   fused    one lane, both sides blended by visibility (squat, push-up)
//   perSide  one lane per side; a rep seen on both sides at once counts once
//            (curls, one-leg moves, alternating limbs)
//   either   one lane = whichever side is more worked (one leg works while the
//            other balances or stays straight: lateral lunge, one-leg RDL)
//
// cue kinds (see measureCue in exerciseSignals.js)
//   joints [a,b,c]               3D angle at b (deg)
//   incline: [a,b]               lean of a->b from vertical (deg)
//   rise                         wrist above elbow, in upper-arm lengths
//   spread: [a,b]                angle between left a->b and right a->b (deg)
//   reach: [a], to               side a to a centre point, in shoulder widths
//   level: [a,b], axis           height of a relative to b, in torso lengths
//                                (+ = a lower); axis 'body' or 'gravity'
//   twist: [a]                   hands' sideways offset from the hips, in hip widths
//   rotation                     shoulder line vs hip line, seen along the spine (deg)
//   scissor: ['knee']            knees' separation along the trunk, in torso
//                                lengths (unsigned; mountain climbers)
//   lift: [a], scale             how far a has risen above its own resting
//                                level, in torso or shin lengths (needs time)
//   weight 0                     shown as the angle, not used for counting
//
// posture: a body position the reps must happen in (counting pauses
// outside it, so other movements can't count): horizontal | lying | reclined
// | upright | hinged | pike | armsRaised | armsForward | armsOverhead |
// armsDown. `postureHint` is what the person is told when they're not in it.
// view: 'front' when the camera should face the person (arms or legs opening
// sideways); otherwise a side view is best.
// hold: true = timed while in position (formCoach.js decides what counts).

const angle = (a, b, c, rest, work, weight = 1, extra = {}) => ({ joints: [a, b, c], rest, work, weight, ...extra });
const ELBOW = ['shoulder', 'elbow', 'wrist'];
const KNEE = ['hip', 'knee', 'ankle'];
const HIP = ['shoulder', 'hip', 'knee'];
const ARM_UP = ['hip', 'shoulder', 'elbow'];
const elbow = (rest, work, weight = 1) => angle(...ELBOW, rest, work, weight);
const knee = (rest, work, weight = 1) => angle(...KNEE, rest, work, weight);
const hip = (rest, work, weight = 1) => angle(...HIP, rest, work, weight);
const armUp = (rest, work, weight = 1) => angle(...ARM_UP, rest, work, weight);
const show = (cue) => ({ ...cue, weight: 0 }); // display only

const LYING = 'Lie down on your back to start';

export const EXERCISE_SIGNALS = {
  // ---------------------------------------------------------------- arms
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
  // Triceps: the start is the BENT elbow, the work is straightening it.
  pushdown: {
    mode: 'perSide',
    cues: [elbow(80, 165)],
    posture: 'armsDown',
    postureHint: 'Elbows pinned to your sides, forearms up',
    minAmp: 0.45,
    minRepMs: 500
  },
  kickback: {
    mode: 'perSide',
    cues: [elbow(85, 165)],
    posture: 'hinged',
    postureHint: 'Hinge forward, upper arm level with your back',
    minAmp: 0.45,
    minRepMs: 500
  },
  overhead_extension: {
    mode: 'fused',
    cues: [elbow(165, 65)],
    posture: 'armsOverhead',
    postureHint: 'Raise the weight overhead, elbows pointing up',
    minAmp: 0.45,
    minRepMs: 600
  },
  skull_crusher: {
    mode: 'fused',
    cues: [elbow(165, 70)],
    posture: 'lying',
    postureHint: 'Lie on your back, arms straight up',
    minAmp: 0.45,
    minRepMs: 600
  },

  // ------------------------------------------------------------ shoulders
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
  lateral_raise: {
    mode: 'perSide',
    cues: [{ joints: ['hip', 'shoulder', 'elbow'], rest: 15, work: 90, weight: 1 }],
    minAmp: 0.5,
    minRepMs: 500
  },
  pike_pushup: {
    mode: 'fused',
    cues: [elbow(165, 85)],
    posture: 'pike',
    postureHint: 'Hips up high — body in an upside-down V',
    minAmp: 0.42,
    minRepMs: 600
  },
  // Face pull: elbows bend while the hands come back to the face, arms high.
  face_pull: {
    mode: 'fused',
    cues: [elbow(160, 75, 0.6), { joints: ['wrist'], reach: true, to: 'nose', rest: 1.6, work: 0.55, weight: 0.4 }],
    posture: 'armsRaised',
    postureHint: 'Arms up toward the anchor at eye level',
    minAmp: 0.45,
    minRepMs: 600
  },
  // Arms open from together in front to wide at the sides (rear delts).
  // Seen from the front the arms point at the camera, so the measured spread
  // is compressed: clips read 3-15 deg together and 50-75 deg fully open.
  pull_apart: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'wrist'], spread: true, rest: 15, work: 80, weight: 1 }],
    posture: 'armsRaised',
    postureHint: 'Arms straight out in front at chest height',
    view: 'front',
    minAmp: 0.45,
    minDepth: 0.4,
    minRepMs: 500
  },
  reverse_fly: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'wrist'], spread: true, rest: 20, work: 140, weight: 1 }],
    posture: 'hinged',
    postureHint: 'Hinge forward, flat back, arms hanging',
    view: 'front',
    minAmp: 0.5,
    minDepth: 0.55,
    minRepMs: 600
  },
  // Lying face-down, arms lift a little off the floor (small movement).
  prone_ytw: {
    mode: 'perSide',
    cues: [
      show(armUp(90, 160)),
      { joints: ['wrist', 'shoulder'], level: true, axis: 'gravity', rest: 0.05, work: -0.2, weight: 1 }
    ],
    posture: 'lying',
    postureHint: 'Lie face-down, arms on the floor',
    minAmp: 0.5,
    minRepMs: 700
  },

  // ----------------------------------------------------------------- chest
  pushup: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'elbow', 'wrist'], rest: 165, work: 75, weight: 1 }],
    minAmp: 0.4,
    minRepMs: 500,
    posture: 'horizontal'  // body roughly level, so standing arm bends don't count
  },
  wall_pushup: {
    mode: 'fused',
    cues: [elbow(165, 80)],
    posture: 'armsForward',
    postureHint: 'Hands on the wall at shoulder height',
    minAmp: 0.42,
    minRepMs: 500
  },
  bench_press: {
    mode: 'fused',
    cues: [elbow(165, 80)],
    posture: 'lying',
    postureHint: 'Lie back on the bench or floor',
    minAmp: 0.42,
    minRepMs: 600
  },
  // Pressing forward from the chest (machine / band chest press).
  chest_press: {
    mode: 'perSide',
    cues: [elbow(75, 165, 0.8), armUp(25, 85, 0.2)],
    minAmp: 0.42,
    minRepMs: 500
  },
  // Cable fly / pec deck: the start is OPEN, the work is hands together.
  chest_fly: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'wrist'], spread: true, rest: 145, work: 35, weight: 1 }],
    view: 'front',
    minAmp: 0.5,
    minDepth: 0.6,
    minRepMs: 600
  },
  // Floor fly: the start is arms UP together, the work is open to the floor
  // (a set starts and ends with the arms up, so the last rep still counts).
  floor_fly: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'wrist'], spread: true, rest: 35, work: 145, weight: 1 }],
    posture: 'lying',
    postureHint: 'Lie on your back, arms straight up',
    minAmp: 0.5,
    minDepth: 0.6,
    minRepMs: 600
  },
  // No posture gate: at the bottom of a dip the pose model can put the hips
  // at shoulder height for a second or two (a false "not upright"), and the
  // elbow range alone already separates dips from other movements.
  dip: {
    mode: 'fused',
    cues: [elbow(165, 90)],
    minAmp: 0.45,
    minRepMs: 600
  },

  // ------------------------------------------------------------------ back
  pullup: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'elbow', 'wrist'], rest: 165, work: 55, weight: 0.6 },
      { joints: ['hip', 'shoulder', 'elbow'], rest: 170, work: 45, weight: 0.4 }
    ],
    minAmp: 0.42,
    minRepMs: 700
  },
  lat_pulldown: {
    mode: 'fused',
    cues: [elbow(165, 55, 0.6), armUp(170, 45, 0.4)],
    minAmp: 0.42,
    minRepMs: 700
  },
  straight_arm_pulldown: {
    mode: 'fused',
    cues: [angle('hip', 'shoulder', 'wrist', 95, 20)],
    minAmp: 0.45,
    minRepMs: 600
  },
  bent_row: {
    mode: 'perSide',
    cues: [elbow(160, 80)],
    posture: 'hinged',
    postureHint: 'Hinge forward, chest toward the floor, back flat',
    minAmp: 0.45,
    minRepMs: 600
  },
  seated_row: {
    mode: 'perSide',
    cues: [elbow(160, 80)],
    posture: 'upright',
    postureHint: 'Sit tall, arms reaching forward',
    minAmp: 0.45,
    minRepMs: 600
  },
  inverted_row: {
    mode: 'fused',
    cues: [elbow(165, 85)],
    posture: 'horizontal',
    postureHint: 'Hang under the bar, body straight',
    minAmp: 0.42,
    minRepMs: 600
  },

  // ---------------------------------------------------------------- squats
  squat: {
    mode: 'fused',
    cues: [
      { joints: ['hip', 'knee', 'ankle'], rest: 172, work: 85, weight: 0.65 },
      { joints: ['shoulder', 'hip', 'knee'], rest: 172, work: 80, weight: 0.35 }
    ],
    minAmp: 0.42,
    minRepMs: 600
  },
  // The foot plate often hides the ankles from a side camera (no knee angle):
  // the hip closes with the knee (clips: 84-91 deg legs out, 45-66 at the
  // bottom), so it keeps the count going on its own.
  leg_press: {
    mode: 'fused',
    cues: [knee(160, 85, 0.6), hip(90, 50, 0.4)],
    minAmp: 0.42,
    minRepMs: 700
  },
  wall_sit: {
    mode: 'fused',
    hold: true,
    cues: [knee(175, 90)],
    posture: 'upright',
    postureHint: 'Back flat against the wall'
  },
  lunge: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'knee', 'ankle'], rest: 170, work: 95, weight: 1 }],
    minAmp: 0.42,
    minRepMs: 600
  },
  lateral_lunge: {
    mode: 'either',
    cues: [knee(170, 100, 0.7), hip(172, 110, 0.3)],
    minAmp: 0.42,
    minRepMs: 700
  },
  // Step-ups: the hips rise by the step height above where they rest when
  // standing on the floor. A knee angle can't count them: stepping down with
  // both feet bends a knee twice per rep.
  step_up: {
    mode: 'fused',
    cues: [show(knee(172, 95)), { joints: ['hip'], lift: true, scale: 'torso', rest: 0, work: 0.35, weight: 1 }],
    minAmp: 0.45,
    minDepth: 0.5,
    minRepMs: 900
  },
  calf_raise: {
    mode: 'perSide',
    cues: [
      angle('knee', 'ankle', 'foot_index', 112, 142, 0.35),
      { joints: ['heel', 'foot_index'], incline: true, rest: 92, work: 122, weight: 0.25 },
      { joints: ['knee'], lift: true, scale: 'shin', rest: 0, work: 0.12, weight: 0.4 }
    ],
    // Always done standing. Also guards the legs-only framing: with only the
    // shins in view the pose model invents a whole body lying across the
    // frame, whose jitter would otherwise count as reps.
    posture: 'upright',
    postureHint: 'Stand tall — step back so I can see you from head to feet',
    minAmp: 0.45,
    minRepMs: 600
  },

  // ----------------------------------------------------------------- hinge
  deadlift: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'hip', 'knee'], rest: 172, work: 95, weight: 0.8 },
      { joints: ['hip', 'knee', 'ankle'], rest: 172, work: 140, weight: 0.2 }
    ],
    minAmp: 0.42,
    minRepMs: 700
  },
  single_leg_rdl: {
    mode: 'either',
    cues: [hip(172, 100, 0.75), { joints: ['hip', 'shoulder'], incline: true, rest: 8, work: 70, weight: 0.25 }],
    minAmp: 0.42,
    minRepMs: 900
  },

  // ---------------------------------------------------------- glutes & hams
  glute_bridge: {
    mode: 'fused',
    cues: [hip(125, 170)],
    // Reclined, not lying: a hip thrust's shoulders rest on a bench.
    posture: 'reclined',
    postureHint: 'Lie on your back, knees bent, feet flat',
    minAmp: 0.5,
    minDepth: 0.75,     // hips really extended (~159 deg+) at the top
    minRepMs: 700
  },
  single_leg_bridge: {
    mode: 'perSide',
    cues: [hip(125, 170)],
    posture: 'reclined',
    postureHint: 'Lie on your back, one foot planted',
    minAmp: 0.5,
    minDepth: 0.75,
    minRepMs: 700
  },
  // Legs opening: side-lying raises, clamshells, abduction machine, kickbacks.
  hip_abduction: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'knee'], spread: true, rest: 8, work: 40, weight: 1 }],
    view: 'front',
    minAmp: 0.5,
    minDepth: 0.55,
    minRepMs: 600
  },
  lateral_walk: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'ankle'], spread: true, rest: 18, work: 34, weight: 1 }],
    view: 'front',
    minAmp: 0.5,
    minDepth: 0.5,
    minRepMs: 450
  },
  leg_curl: {
    mode: 'perSide',
    cues: [knee(165, 75)],
    minAmp: 0.45,
    minRepMs: 600
  },

  // ------------------------------------------------------------------ core
  plank: {
    mode: 'fused',
    hold: true,
    cues: [{ joints: ['shoulder', 'hip', 'ankle'], rest: 180, work: 150, weight: 1 }],
    posture: 'horizontal'
  },
  side_plank: {
    mode: 'fused',
    hold: true,
    cues: [angle('shoulder', 'hip', 'ankle', 180, 150)],
    posture: 'horizontal',
    postureHint: 'Get into a side plank — body straight'
  },
  // Hollow hold: how high the feet are above the hips (1 = half a torso).
  hollow_hold: {
    mode: 'fused',
    hold: true,
    cues: [show(hip(180, 140)), { joints: ['ankle', 'hip'], level: true, axis: 'gravity', rest: 0, work: -0.5, weight: 1 }],
    posture: 'lying',
    postureHint: LYING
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
  // A real crunch lifts the shoulder blades only: clips show the torso
  // rising 13-18 deg off the floor and the hip closing 11-13 deg.
  crunch: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'shoulder'], incline: true, rest: 90, work: 70, weight: 0.6 }, hip(128, 108, 0.4)],
    posture: 'lying',
    postureHint: 'Lie on your back, knees bent',
    minAmp: 0.45,
    minDepth: 0.5,
    minRepMs: 600
  },
  // McGill curl-up: head and shoulders lift only a little, held 8-10 s.
  curl_up: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'shoulder'], incline: true, rest: 88, work: 72, weight: 1 }],
    posture: 'lying',
    postureHint: 'Lie on your back, one knee bent',
    minAmp: 0.5,
    minDepth: 0.5,
    minRepMs: 1200
  },
  reverse_crunch: {
    mode: 'fused',
    cues: [hip(100, 55)],
    posture: 'lying',
    postureHint: 'Lie on your back, knees bent at 90°',
    minAmp: 0.45,
    minRepMs: 600
  },
  leg_raise: {
    mode: 'fused',
    cues: [hip(170, 95)],
    posture: 'lying',
    postureHint: 'Lie on your back, legs straight',
    minAmp: 0.45,
    minRepMs: 700
  },
  // Upright, not arms-overhead: in a captain's chair (knee-raise station) the
  // forearms rest on pads and the arms point down.
  hanging_knee_raise: {
    mode: 'fused',
    cues: [hip(165, 85)],
    posture: 'upright',
    postureHint: 'Hang from the bar (or sit in the knee-raise station), body upright',
    minAmp: 0.45,
    minRepMs: 700
  },
  cable_crunch: {
    mode: 'fused',
    cues: [hip(125, 60)],
    minAmp: 0.45,
    minRepMs: 700
  },
  dead_bug: {
    mode: 'perSide',
    cues: [knee(95, 165, 0.5), hip(95, 160, 0.5)],
    posture: 'lying',
    postureHint: 'Lie on your back, knees over hips',
    minAmp: 0.45,
    minDepth: 0.55,
    minRepMs: 800,
    mergeOverlap: 0.75
  },
  bird_dog: {
    mode: 'perSide',
    cues: [hip(95, 170, 0.6), knee(95, 165, 0.4)],
    posture: 'lying',
    postureHint: 'On hands and knees, back flat',
    minAmp: 0.45,
    minRepMs: 800,
    mergeOverlap: 0.75
  },
  // Knee drives, alternating fast: every drive (either leg) is a rep. The
  // knees' separation along the trunk peaks at each drive and passes ~0 as the
  // legs switch; it needs no per-leg view, so the far leg hidden behind the
  // body in a side view (half the drives with a per-leg hip angle) is no
  // problem. The hip angle is shown (and used by the cloud fallback).
  mountain_climber: {
    mode: 'fused',
    cues: [show(hip(165, 90)), { joints: ['knee'], scissor: true, rest: 0.1, work: 0.85, weight: 1 }],
    posture: 'horizontal',
    postureHint: 'Get into a high plank',
    minAmp: 0.42,
    relAmp: 0.3,        // the near leg's drives read smaller than the far leg's
    minRepMs: 250,
    refractoryMs: 120
  },
  ab_wheel: {
    mode: 'fused',
    cues: [hip(100, 165, 0.6), armUp(70, 150, 0.4)],
    minAmp: 0.45,
    minRepMs: 900
  },
  pallof_press: {
    mode: 'perSide',
    cues: [elbow(75, 165, 0.8), armUp(25, 85, 0.2)],
    minAmp: 0.42,
    minRepMs: 600
  },
  woodchop: {
    mode: 'fused',
    cues: [
      show(angle('hip', 'shoulder', 'wrist', 150, 20)),
      { joints: ['wrist', 'shoulder'], level: true, axis: 'body', both: true, rest: -0.35, work: 0.95, weight: 1 }
    ],
    minAmp: 0.5,
    minRepMs: 700
  },
  // Every twist to either side is a rep (unsigned rotation). Clips: the
  // trunk turns 16-32 deg each way around the spine; the hands travel 0.5-1.2
  // hip widths (hidden behind the body on one side in a side view).
  russian_twist: {
    mode: 'fused',
    cues: [
      { joints: ['shoulder', 'hip'], rotation: true, rest: 4, work: 26, weight: 0.6 },
      { joints: ['wrist'], twist: true, rest: 0.1, work: 0.9, weight: 0.4 }
    ],
    minAmp: 0.45,
    minRepMs: 350,
    refractoryMs: 150
  },
  carry: {
    mode: 'fused',
    hold: true,
    cues: [{ joints: ['hip', 'shoulder'], incline: true, rest: 0, work: 30, weight: 1 }],
    posture: 'upright',
    postureHint: 'Stand tall with the weights at your sides'
  },

  // ------------------------------------------------------ balance & mobility
  single_leg_stand: { mode: 'fused', hold: true, cues: [knee(175, 90)], posture: 'upright', postureHint: 'Stand tall' },
  tandem_stance: { mode: 'fused', hold: true, cues: [knee(175, 90)], posture: 'upright', postureHint: 'Stand tall', view: 'front' },
  clock_reach: {
    mode: 'fused',
    cues: [{ joints: ['hip', 'ankle'], spread: true, rest: 8, work: 35, weight: 1 }],
    view: 'front',
    minAmp: 0.5,
    minRepMs: 800
  },
  cat_cow: {
    mode: 'fused',
    cues: [
      show(angle('hip', 'shoulder', 'nose', 165, 120)),
      { joints: ['nose', 'shoulder'], level: true, axis: 'gravity', rest: -0.2, work: 0.3, weight: 1 }
    ],
    posture: 'lying',
    postureHint: 'On hands and knees',
    minAmp: 0.45,
    minRepMs: 1500
  },
  worlds_greatest: {
    mode: 'perSide',
    cues: [
      show(angle('hip', 'shoulder', 'wrist', 60, 170)),
      { joints: ['wrist', 'shoulder'], level: true, axis: 'gravity', rest: 0.8, work: -0.8, weight: 1 }
    ],
    minAmp: 0.5,
    minRepMs: 1500
  },
  open_book: {
    mode: 'fused',
    cues: [{ joints: ['shoulder', 'wrist'], spread: true, rest: 20, work: 140, weight: 1 }],
    posture: 'lying',
    postureHint: 'Lie on your side, knees stacked',
    minAmp: 0.5,
    minRepMs: 1200
  },
  ankle_rock: {
    mode: 'perSide',
    cues: [angle('knee', 'ankle', 'foot_index', 105, 75)],
    minAmp: 0.5,
    minRepMs: 800
  },
  hip_flexor_stretch: { mode: 'fused', hold: true, cues: [knee(175, 90)], posture: 'upright', postureHint: 'Half-kneel, torso tall' },
  childs_pose: { mode: 'fused', hold: true, cues: [knee(175, 40)] },
  hamstring_stretch: { mode: 'fused', hold: true, cues: [hip(175, 100)] },
  figure4_stretch: { mode: 'fused', hold: true, cues: [hip(175, 90)], view: 'front' },
  doorway_stretch: { mode: 'fused', hold: true, cues: [armUp(20, 90)], posture: 'upright', postureHint: 'Stand tall in the doorway' }
};
