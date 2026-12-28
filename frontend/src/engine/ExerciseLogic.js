// Frontend exercise rules: name, type and live form feedback.
// Rep COUNTING no longer uses these thresholds: it reads the multi-joint,
// both-sides progress signal defined in engine/exerciseSignals.js (see
// engine/workoutTracker.js). `thresholds {min,max}` still describe the primary
// joint's range and must match the backend's exerciseRegistry.js, which the
// mobile app and the cloud fallback use.
// `type`: 'rep' (counted) | 'hold' (isometric, timed) | 'detect' (hand count).
// `depthAt` (optional): 'max' when the hardest point of the movement is the
// LARGEST angle (lateral raise); otherwise the smallest angle is the "depth".
// `formCorrection(angle, ctx)` mirrors the backend's getFeedback; the web app
// uses it only for the cloud fallback (on-device feedback: engine/formCoach.js).
// `ctx` = { side, jointAngle(n1, n2, n3) } for secondary-joint checks.

const exerciseRules = {
  'bicep_curl': {
    name: 'Bicep Curls',
    description: 'Build your biceps with controlled curls.',
    targetJoints: ['shoulder', 'elbow', 'wrist'],
    thresholds: { min: 45, max: 160 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle > 170) return { message: 'Hyperextension! Keep slight bend.', color: 'red' };
      if (angle < 45) return { message: 'Good flex!', color: 'green' };
      if (angle > 140) return { message: 'Lower all the way', color: 'yellow' };
      return { message: 'Good Form', color: '#00E5FF' };
    }
  },
  'squat': {
    name: 'Squats',
    description: 'Lower body strength builder.',
    targetJoints: ['hip', 'knee', 'ankle'],
    thresholds: { min: 70, max: 170 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle > 170) return { message: 'Good Form', color: '#00E5FF' };
      if (angle < 75) return { message: 'Great Depth!', color: 'green' };
      if (angle > 120 && angle < 150) return { message: 'Lower your hips', color: 'yellow' };
      return { message: 'Good Form', color: '#00E5FF' };
    }
  },
  'pushup': {
    name: 'Push-ups',
    description: 'Classic upper body and core exercise.',
    targetJoints: ['shoulder', 'elbow', 'wrist'],
    thresholds: { min: 70, max: 160 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle > 160) return { message: 'Good Form', color: '#00E5FF' };
      if (angle < 80) return { message: 'Great Depth!', color: 'green' };
      return { message: 'Lower your chest', color: 'yellow' };
    }
  },
  'lunge': {
    name: 'Lunges',
    description: 'Leg strength and balance.',
    targetJoints: ['hip', 'knee', 'ankle'],
    thresholds: { min: 90, max: 170 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle < 70) return { message: 'Too deep — keep front knee near 90°', color: 'yellow' };
      if (angle <= 105) return { message: 'Perfect depth!', color: 'green' };
      if (angle < 150) return { message: 'Lower into the lunge', color: 'yellow' };
      return { message: 'Stand tall, then lunge', color: '#00E5FF' };
    }
  },
  'plank': {
    name: 'Plank',
    description: 'Core stabilization.',
    targetJoints: ['shoulder', 'hip', 'ankle'],
    thresholds: { min: 160, max: 180 },
    type: 'hold',
    formCorrection: (angle) => {
      if (angle >= 165) return { message: 'Solid plank — hold it!', color: 'green' };
      if (angle >= 150) return { message: 'Level your hips', color: 'yellow' };
      return { message: 'Straighten up — no sag or pike', color: 'red' };
    }
  },
  'situp': {
    name: 'Sit-ups',
    description: 'Core strength builder.',
    targetJoints: ['shoulder', 'hip', 'knee'],
    thresholds: { min: 55, max: 130 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle < 70) return { message: 'Full contraction!', color: 'green' };
      if (angle <= 110) return { message: 'Good — stay controlled', color: '#00E5FF' };
      return { message: 'Curl up toward your knees', color: 'yellow' };
    }
  },
  'shoulder_press': {
    name: 'Shoulder Press',
    description: 'Overhead shoulder strength.',
    targetJoints: ['shoulder', 'elbow', 'wrist'],
    thresholds: { min: 70, max: 175 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle > 165) return { message: 'Locked out — strong!', color: 'green' };
      if (angle >= 95) return { message: 'Keep driving to lockout', color: '#00E5FF' };
      if (angle >= 70) return { message: 'Good start — press up', color: '#00E5FF' };
      return { message: 'Ease off — elbows level with shoulders', color: 'yellow' };
    }
  },
  'deadlift': {
    name: 'Deadlift',
    description: 'Posterior chain builder.',
    targetJoints: ['shoulder', 'hip', 'knee'],
    thresholds: { min: 80, max: 175 },
    type: 'rep',
    // Secondary check: at lockout the knees should also be extended.
    formCorrection: (angle, ctx) => {
      if (angle > 165) {
        const knee = ctx && ctx.jointAngle ? ctx.jointAngle(`${ctx.side}_hip`, `${ctx.side}_knee`, `${ctx.side}_ankle`) : 0;
        if (knee && knee < 150) return { message: 'Extend hips AND knees together', color: 'yellow' };
        return { message: 'Full lockout!', color: 'green' };
      }
      if (angle >= 95) return { message: 'Drive your hips forward', color: '#00E5FF' };
      return { message: 'Hinge — keep your back flat', color: '#00E5FF' };
    }
  },
  'pullup': {
    name: 'Pull-ups',
    description: 'Back and bicep builder.',
    targetJoints: ['shoulder', 'elbow', 'wrist'],
    thresholds: { min: 45, max: 160 },
    type: 'rep',
    formCorrection: (angle) => {
      if (angle < 60) return { message: 'Chin over bar — great!', color: 'green' };
      if (angle <= 150) return { message: 'Pull higher', color: 'yellow' };
      return { message: 'Full dead hang — now pull', color: '#00E5FF' };
    }
  },
  'lateral_raise': {
    name: 'Lateral Raises',
    description: 'Shoulder isolation.',
    targetJoints: ['hip', 'shoulder', 'elbow'],
    thresholds: { min: 20, max: 95 },
    type: 'rep',
    depthAt: 'max', // the working end is arms RAISED, so "depth" is the highest angle
    // Secondary check: elbows should stay softly bent, not locked straight.
    formCorrection: (angle, ctx) => {
      if (angle > 110) return { message: 'Too high — stop at shoulder height', color: 'yellow' };
      if (angle >= 80) {
        const elbow = ctx && ctx.jointAngle ? ctx.jointAngle(`${ctx.side}_shoulder`, `${ctx.side}_elbow`, `${ctx.side}_wrist`) : 0;
        if (elbow && elbow > 178) return { message: 'Soften your elbows slightly', color: 'yellow' };
        return { message: 'Shoulder height — perfect!', color: 'green' };
      }
      if (angle >= 30) return { message: 'Raise to shoulder height', color: '#00E5FF' };
      return { message: 'Arms at your sides — begin', color: '#00E5FF' };
    }
  },
  'hand_detection': {
    name: 'Hand Tracking',
    description: 'Track 21 hand landmarks and count hands in the frame.',
    targetJoints: ['hand_wrist', 'fingers'],
    thresholds: { min: 0, max: 2 },
    type: 'detect',
    formCorrection: (count) => {
      if (count === 0) return { message: 'Show your hands to the camera', color: 'yellow' };
      if (count === 1) return { message: '1 Hand Detected', color: 'green' };
      return { message: `${count} Hands Detected`, color: 'green' };
    }
  }
};

// ---------------------------------------------------------------------------
// Trackers for the rest of the plan library (one tracker serves every library
// exercise with the same movement). Live counting and coaching come from
// signalConfigs.js and formCoach.js; these rules give the name, the type and
// the cloud-fallback angle, and must match backend/utils/exerciseRegistry.js.
//   cloud: false   the movement isn't one joint angle the server can measure
//                  (band spreads, twists, feet), so the cloud fallback can't
//                  count it
//   timed: true    a drill the plan prescribes in seconds: reps are counted
//                  and the active time is shown too
const GOOD = '#00E5FF';
function repFeedback({ min, max }, workAtMax, start) {
  const range = max - min;
  return (angle) => {
    const toWork = workAtMax ? (max - angle) / range : (angle - min) / range;
    if (toWork <= 0.15) return { message: 'Full range — great!', color: 'green' };
    if (toWork >= 0.85) return { message: start, color: GOOD };
    return { message: 'Keep going — full range', color: GOOD };
  };
}
function holdFeedback({ min, max }) {
  return (angle) => (angle >= min && angle <= max
    ? { message: 'Hold it!', color: 'green' }
    : { message: 'Get into position', color: 'yellow' });
}
const ELBOW = ['shoulder', 'elbow', 'wrist'];
const KNEE = ['hip', 'knee', 'ankle'];
const HIP = ['shoulder', 'hip', 'knee'];
const SHOULDER = ['hip', 'shoulder', 'elbow'];
const ARM_LINE = ['hip', 'shoulder', 'wrist'];
// [id, name, description, targetJoints, min, max, options]
const TRACKERS = [
  ['pushdown', 'Triceps Pushdown', 'Straighten the elbows, upper arms still.', ELBOW, 80, 165, { work: 'max', start: 'Push down to straight arms' }],
  ['kickback', 'Triceps Kickback', 'Hinged forward, straighten the arm back.', ELBOW, 85, 165, { work: 'max', start: 'Extend your arm straight back' }],
  ['overhead_extension', 'Overhead Triceps Extension', 'Lower the weight behind your head and press up.', ELBOW, 65, 165, { start: 'Lower the weight behind your head' }],
  ['skull_crusher', 'Skull Crusher', 'Lying, bend the elbows toward your forehead.', ELBOW, 70, 165, { start: 'Bend your elbows to lower the weight' }],
  ['pike_pushup', 'Pike Push-up', 'Hips high, lower your head toward the floor.', ELBOW, 85, 165, { start: 'Lower your head toward the floor' }],
  ['face_pull', 'Face Pull', 'Pull the rope to your face, elbows high.', ELBOW, 75, 160, { start: 'Pull the rope to your face' }],
  ['pull_apart', 'Band Pull-apart', 'Arms straight, pull the band apart.', ['shoulder', 'wrist'], 20, 150, { work: 'max', cloud: false }],
  ['reverse_fly', 'Reverse Fly', 'Hinged forward, raise the arms out wide.', ['shoulder', 'wrist'], 20, 140, { work: 'max', cloud: false }],
  ['prone_ytw', 'Prone Y-T-W Raise', 'Face-down, lift the arms off the floor.', SHOULDER, 90, 160, { work: 'max', cloud: false }],
  ['wall_pushup', 'Wall Push-up', 'Hands on the wall, bend the elbows.', ELBOW, 80, 165, { start: 'Bend your elbows — chest to the wall' }],
  ['bench_press', 'Chest Press (lying)', 'Lower the weight to your chest and press.', ELBOW, 80, 165, { start: 'Lower the weight to your chest' }],
  ['chest_press', 'Chest Press', 'Press the handles forward from your chest.', ELBOW, 75, 165, { work: 'max', start: 'Press forward' }],
  ['chest_fly', 'Chest Fly', 'Arms open, then bring the hands together.', ['shoulder', 'wrist'], 35, 145, { cloud: false }],
  ['floor_fly', 'Floor Fly', 'Lying, open the arms to the floor and squeeze up.', ['shoulder', 'wrist'], 35, 145, { work: 'max', cloud: false }],
  ['dip', 'Dips', 'Lower until the elbows reach 90°, then push up.', ELBOW, 90, 165, { start: 'Lower until your elbows reach 90°' }],
  ['lat_pulldown', 'Lat Pulldown', 'Pull the bar or band down to your chest.', ELBOW, 55, 165, { start: 'Pull down to your upper chest' }],
  ['straight_arm_pulldown', 'Straight-arm Pulldown', 'Arms straight, sweep the bar down to your thighs.', ARM_LINE, 20, 95, { start: 'Sweep the bar down to your thighs' }],
  ['bent_row', 'Bent-over Row', 'Hinged forward, row the weight to your hip.', ELBOW, 80, 160, { start: 'Row the weight to your hip' }],
  ['seated_row', 'Seated Row', 'Sit tall, row the handle to your belly.', ELBOW, 80, 160, { start: 'Row the handle to your belly' }],
  ['inverted_row', 'Inverted Row', 'Body straight under the bar, pull your chest up.', ELBOW, 85, 165, { start: 'Pull your chest to the bar' }],
  ['leg_press', 'Leg Press', 'Lower the sled, then press to almost straight legs.', KNEE, 85, 160, { start: 'Lower the sled' }],
  ['wall_sit', 'Wall Sit', 'Back on the wall, thighs level.', KNEE, 80, 125, { type: 'hold' }],
  ['lateral_lunge', 'Lateral Lunge', 'Step wide and sit back into one hip.', KNEE, 100, 170, { start: 'Step wide and sit back' }],
  ['step_up', 'Step-up', 'Step up onto the step, stand tall, step down.', KNEE, 95, 172, { start: 'Step up onto the step' }],
  ['calf_raise', 'Calf Raise', 'Rise onto your toes, lower slowly.', ['knee', 'ankle', 'foot_index'], 100, 145, { work: 'max', cloud: false }],
  ['single_leg_rdl', 'Single-leg RDL', 'Hinge forward on one leg, back flat.', HIP, 100, 172, { start: 'Hinge forward on one leg' }],
  ['glute_bridge', 'Glute Bridge', 'Drive the hips up until straight.', HIP, 125, 170, { work: 'max', start: 'Drive your hips up' }],
  ['single_leg_bridge', 'Single-leg Bridge', 'One foot planted, drive the hips up.', HIP, 125, 170, { work: 'max', start: 'Drive your hips up' }],
  ['hip_abduction', 'Hip Abduction', 'Move the leg out (side raise, clamshell, kickback, machine).', ['hip', 'knee'], 5, 50, { work: 'max', cloud: false }],
  ['lateral_walk', 'Banded Lateral Walk', 'Stay low, step sideways against the band.', ['hip', 'ankle'], 10, 55, { work: 'max', cloud: false }],
  ['leg_curl', 'Leg Curl', 'Curl the heel toward the glutes.', KNEE, 75, 165, { start: 'Curl your heel toward your glutes' }],
  ['side_plank', 'Side Plank', 'On one forearm, body in a straight line.', ['shoulder', 'hip', 'ankle'], 155, 180, { type: 'hold' }],
  ['hollow_hold', 'Hollow Body Hold', 'Lower back down, legs and shoulders lifted.', HIP, 120, 175, { type: 'hold' }],
  ['crunch', 'Crunch', 'Curl the shoulders off the floor.', HIP, 95, 140, { start: 'Curl your shoulders up' }],
  ['curl_up', 'McGill Curl-up', 'Lift the head and shoulders slightly, hold.', HIP, 50, 95, { cloud: false }],
  ['reverse_crunch', 'Reverse Crunch', 'Curl the hips off the floor, knees to chest.', HIP, 55, 100, { start: 'Curl your knees toward your chest' }],
  ['leg_raise', 'Lying Leg Raise', 'Legs straight, raise them and lower slowly.', HIP, 95, 170, { start: 'Raise your legs' }],
  ['hanging_knee_raise', 'Hanging Knee Raise', 'Hang from the bar and raise your knees.', HIP, 85, 165, { start: 'Raise your knees toward your chest' }],
  ['cable_crunch', 'Cable Crunch', 'Kneeling, crunch the ribs to the hips.', HIP, 60, 125, { start: 'Crunch your ribs to your hips' }],
  ['dead_bug', 'Dead Bug', 'On your back, extend the opposite arm and leg.', KNEE, 95, 165, { work: 'max', start: 'Extend one leg' }],
  ['bird_dog', 'Bird Dog', 'On hands and knees, reach one leg back.', HIP, 95, 170, { work: 'max', start: 'Reach one leg back' }],
  ['mountain_climber', 'Mountain Climbers', 'High plank, drive the knees in fast.', HIP, 90, 165, { timed: true, start: 'Drive your knees in' }],
  ['ab_wheel', 'Ab Wheel Rollout', 'From your knees, roll out with a flat back.', HIP, 100, 165, { work: 'max', start: 'Roll out slowly' }],
  ['pallof_press', 'Pallof Press', 'Press the band straight out, resist the twist.', ELBOW, 75, 165, { work: 'max', start: 'Press your hands out' }],
  ['woodchop', 'Woodchop', 'Start high, chop down across your body.', ARM_LINE, 30, 150, { start: 'Chop down across your body' }],
  ['russian_twist', 'Russian Twist', 'Seated, lean back and twist side to side.', ['shoulder', 'hip'], 0, 45, { work: 'max', cloud: false }],
  ['carry', 'Loaded Carry', 'Walk tall holding the weights.', HIP, 150, 180, { type: 'hold' }],
  ['single_leg_stand', 'Single-leg Stand', 'Balance on one leg.', KNEE, 90, 180, { type: 'hold' }],
  ['tandem_stance', 'Heel-to-toe Walk', 'Walk heel to toe, feet in one line.', KNEE, 150, 180, { type: 'hold' }],
  ['clock_reach', 'Clock Reach', 'On one leg, reach the other foot out and back.', ['hip', 'ankle'], 5, 50, { work: 'max', cloud: false }],
  ['cat_cow', 'Cat-Cow', 'On hands and knees, round and arch slowly.', ['hip', 'shoulder', 'nose'], 120, 165, { timed: true, cloud: false }],
  ['worlds_greatest', 'World’s Greatest Stretch', 'Lunge, then rotate the arm to the sky.', ARM_LINE, 60, 170, { work: 'max', timed: true, start: 'Reach your arm to the sky' }],
  ['open_book', 'Open Book', 'Lying on your side, open the top arm.', ['shoulder', 'wrist'], 20, 140, { work: 'max', timed: true, cloud: false }],
  ['ankle_rock', 'Ankle Rocks', 'Drive the knee over the toes, heel down.', ['knee', 'ankle', 'foot_index'], 70, 115, { timed: true, cloud: false }],
  ['hip_flexor_stretch', 'Hip-flexor Stretch', 'Half-kneeling, tuck the pelvis, torso tall.', KNEE, 60, 130, { type: 'hold' }],
  ['childs_pose', 'Child’s Pose', 'Sit back on your heels, arms long.', KNEE, 20, 80, { type: 'hold' }],
  ['hamstring_stretch', 'Hamstring Stretch', 'Front leg straight, hinge forward.', HIP, 60, 150, { type: 'hold' }],
  ['figure4_stretch', 'Figure-4 Stretch', 'Seated, ankle on the opposite knee, lean forward.', HIP, 40, 120, { type: 'hold' }],
  ['doorway_stretch', 'Doorway Chest Stretch', 'Forearm on the door frame, step through.', SHOULDER, 65, 120, { type: 'hold' }]
];
for (const [id, name, description, targetJoints, min, max, o = {}] of TRACKERS) {
  const type = o.type || 'rep';
  const thresholds = { min, max };
  exerciseRules[id] = {
    name,
    description,
    targetJoints,
    thresholds,
    type,
    ...(o.work === 'max' ? { depthAt: 'max' } : {}),
    ...(o.timed ? { timed: true } : {}),
    ...(o.cloud === false ? { cloud: false } : {}),
    formCorrection: type === 'hold'
      ? holdFeedback(thresholds)
      : repFeedback(thresholds, o.work === 'max', o.start || 'Begin the movement')
  };
}

// Validation function to ensure exercise configurations are valid
function validateExerciseRules() {
  for (const [id, rule] of Object.entries(exerciseRules)) {
    // For rep exercises, ensure min and max are > 40 apart for meaningful hysteresis
    if (rule.type === 'rep') {
      const range = rule.thresholds.max - rule.thresholds.min;
      if (range <= 40) {
        console.warn(`Exercise ${id}: threshold range (${range}°) is too small for rep counting. ` +
                     `Should be > 40 degrees for effective hysteresis.`);
      }
    }

    // Ensure min < max
    if (rule.thresholds.min >= rule.thresholds.max) {
      console.error(`Exercise ${id}: min threshold (${rule.thresholds.min}) ` +
                    `must be less than max threshold (${rule.thresholds.max})`);
    }
  }
}

// Validate on module load
validateExerciseRules();

export default exerciseRules;