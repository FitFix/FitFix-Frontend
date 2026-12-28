// Exercise form-analysis registry.
//
// The backend measures ONE primary angle per exercise: the interior angle at the
// MIDDLE joint of `targetJoints`, on whichever body side is better detected
// (see aiController.analyzeExercise). getFeedback(angle, ctx) turns that angle
// into a coaching message. `ctx` (optional) exposes the detected side and helpers
// to read secondary joint angles for richer form checks:
//   ctx.side                         -> 'left' | 'right'
//   ctx.point(name)                  -> keypoint {x,y,score} or undefined
//   ctx.jointAngle(n1, n2, n3)       -> interior angle at n2 (0 if a point is missing)
//
// Buffers: each getFeedback uses graded angle BANDS with clear gaps so the live
// message doesn't flicker at a boundary. `thresholds {min,max}` describe the
// primary joint's usable range of motion; the frontend rep counter (which reads
// its own copy in ExerciseLogic.js) treats [min, min+20] as the contracted end
// and [max-20, max] as the extended end, so min and max are kept > 40 apart.
// `type`: 'rep' (counted) or 'hold' (isometric — timed, not counted).

const GOOD = '#00E5FF'; // on-track
const GREAT = 'green';  // peak / target reached
const WARN = 'yellow';  // correct this
const BAD = 'red';      // stop / injury risk

class Exercise {
  constructor(id, name, description, targetJoints, thresholds, type = 'rep') {
    this.id = id;
    this.name = name;
    this.description = description;
    this.targetJoints = targetJoints;
    this.thresholds = thresholds;
    this.type = type;

    // Validate configuration
    this._validate();
  }

  _validate() {
    // For rep exercises, ensure min and max are > 40 apart for meaningful hysteresis
    if (this.type === 'rep') {
      const range = this.thresholds.max - this.thresholds.min;
      if (range <= 40) {
        console.warn(`Exercise ${this.id}: threshold range (${range}°) is too small for rep counting. ` +
                     `Should be > 40 degrees for effective hysteresis.`);
      }
    }

    // Ensure min < max
    if (this.thresholds.min >= this.thresholds.max) {
      throw new Error(`Exercise ${this.id}: min threshold (${this.thresholds.min}) ` +
                      `must be less than max threshold (${this.thresholds.max})`);
    }
  }

  getFeedback() {
    throw new Error('getFeedback(angle, ctx) must be implemented');
  }
}

/* ============================================================
 * WORKING MODELS (unchanged) — bicep curl, squat, push-up
 * ============================================================ */

class BicepCurl extends Exercise {
  constructor() {
    super('bicep_curl', 'Bicep Curls', 'Build your biceps with controlled curls.', ['shoulder', 'elbow', 'wrist'], { min: 45, max: 160 });
  }

  getFeedback(angle) {
    if (angle > 170) return { message: 'Hyperextension! Keep slight bend.', color: 'red' };
    if (angle < 45) return { message: 'Good flex!', color: 'green' };
    if (angle > 140) return { message: 'Lower all the way', color: 'yellow' };
    return { message: 'Good Form', color: '#00E5FF' };
  }
}

class Squat extends Exercise {
  constructor() {
    super('squat', 'Squats', 'Lower body strength builder.', ['hip', 'knee', 'ankle'], { min: 70, max: 170 });
  }

  getFeedback(angle) {
    if (angle > 170) return { message: 'Good Form', color: '#00E5FF' };
    if (angle < 75) return { message: 'Great Depth!', color: 'green' };
    if (angle > 120 && angle < 150) return { message: 'Lower your hips', color: 'yellow' };
    return { message: 'Good Form', color: '#00E5FF' };
  }
}

class PushUp extends Exercise {
  constructor() {
    super('pushup', 'Push-ups', 'Classic upper body and core exercise.', ['shoulder', 'elbow', 'wrist'], { min: 70, max: 160 });
  }

  getFeedback(angle) {
    if (angle > 160) return { message: 'Good Form', color: '#00E5FF' };
    if (angle < 80) return { message: 'Great Depth!', color: 'green' };
    return { message: 'Lower your chest', color: 'yellow' };
  }
}

/* ============================================================
 * NEW / REWRITTEN LOGIC
 * ============================================================ */

// LUNGE — primary: front-knee angle (hip-knee-ankle). Target ~90° at the bottom
// (parallel); standing ~170°. Going much below ~70° usually means the front knee
// is driving past the toes.
class Lunge extends Exercise {
  constructor() {
    super('lunge', 'Lunges', 'Leg strength and balance.', ['hip', 'knee', 'ankle'], { min: 90, max: 170 });
  }

  getFeedback(angle) {
    if (angle < 70) return { message: 'Too deep — keep front knee near 90°', color: WARN };
    if (angle <= 105) return { message: 'Perfect depth!', color: GREAT };
    if (angle < 150) return { message: 'Lower into the lunge', color: WARN };
    return { message: 'Stand tall, then lunge', color: GOOD };
  }
}

// PLANK — isometric HOLD. Primary: body-line angle (shoulder-hip-ankle) which
// should stay ~170-180°. A drop below that means the hips are sagging or piking.
// Not rep-counted (type 'hold').
class Plank extends Exercise {
  constructor() {
    super('plank', 'Plank', 'Core stabilization.', ['shoulder', 'hip', 'ankle'], { min: 160, max: 180 }, 'hold');
  }

  getFeedback(angle) {
    if (angle >= 165) return { message: 'Solid plank — hold it!', color: GREAT };
    if (angle >= 150) return { message: 'Level your hips', color: WARN };
    return { message: 'Straighten up — no sag or pike', color: BAD };
  }
}

// SIT-UP — primary: trunk-to-thigh angle (shoulder-hip-knee). Lying back (knees
// bent) ~120-130°; fully curled up ~55-65°.
class SitUp extends Exercise {
  constructor() {
    super('situp', 'Sit-ups', 'Core strength builder.', ['shoulder', 'hip', 'knee'], { min: 55, max: 130 });
  }

  getFeedback(angle) {
    if (angle < 70) return { message: 'Full contraction!', color: GREAT };
    if (angle <= 110) return { message: 'Good — stay controlled', color: GOOD };
    return { message: 'Curl up toward your knees', color: WARN };
  }
}

// SHOULDER PRESS — primary: elbow angle (shoulder-elbow-wrist). Rack/bottom
// ~70-90°; locked out overhead ~170-180°.
class ShoulderPress extends Exercise {
  constructor() {
    super('shoulder_press', 'Shoulder Press', 'Overhead shoulder strength.', ['shoulder', 'elbow', 'wrist'], { min: 70, max: 175 });
  }

  getFeedback(angle) {
    if (angle > 165) return { message: 'Locked out — strong!', color: GREAT };
    if (angle >= 95) return { message: 'Keep driving to lockout', color: GOOD };
    if (angle >= 70) return { message: 'Good start — press up', color: GOOD };
    return { message: 'Ease off — elbows level with shoulders', color: WARN };
  }
}

// DEADLIFT — primary: hip-hinge angle (shoulder-hip-knee). Lockout ~170-180°;
// bottom (hinged) ~90°. Secondary: at lockout the KNEE should also be extended —
// if hips lock while knees stay bent, cue extending together.
class Deadlift extends Exercise {
  constructor() {
    super('deadlift', 'Deadlift', 'Posterior chain builder.', ['shoulder', 'hip', 'knee'], { min: 80, max: 175 });
  }

  getFeedback(angle, ctx) {
    const knee = ctx && ctx.jointAngle ? ctx.jointAngle(`${ctx.side}_hip`, `${ctx.side}_knee`, `${ctx.side}_ankle`) : 0;
    if (angle > 165) {
      if (knee && knee < 150) return { message: 'Extend hips AND knees together', color: WARN };
      return { message: 'Full lockout!', color: GREAT };
    }
    if (angle >= 95) return { message: 'Drive your hips forward', color: GOOD };
    return { message: 'Hinge — keep your back flat', color: GOOD };
  }
}

// PULL-UP — primary: elbow angle (shoulder-elbow-wrist). Dead hang ~170-180°;
// chin-over-bar top ~30-55°.
class PullUp extends Exercise {
  constructor() {
    super('pullup', 'Pull-ups', 'Back and bicep builder.', ['shoulder', 'elbow', 'wrist'], { min: 45, max: 160 });
  }

  getFeedback(angle) {
    if (angle < 60) return { message: 'Chin over bar — great!', color: GREAT };
    if (angle <= 150) return { message: 'Pull higher', color: WARN };
    return { message: 'Full dead hang — now pull', color: GOOD };
  }
}

// LATERAL RAISE — primary: SHOULDER ABDUCTION (hip-shoulder-elbow), NOT the elbow.
// Arms at sides ~5-15°; raised to shoulder height ~90°. Above ~110° is too high
// (shoulder impingement). Secondary: elbows should stay softly bent, not locked.
class LateralRaise extends Exercise {
  constructor() {
    super('lateral_raise', 'Lateral Raises', 'Shoulder isolation.', ['hip', 'shoulder', 'elbow'], { min: 20, max: 95 });
  }

  getFeedback(angle, ctx) {
    if (angle > 110) return { message: 'Too high — stop at shoulder height', color: WARN };
    if (angle >= 80) {
      const elbow = ctx && ctx.jointAngle ? ctx.jointAngle(`${ctx.side}_shoulder`, `${ctx.side}_elbow`, `${ctx.side}_wrist`) : 0;
      if (elbow && elbow > 178) return { message: 'Soften your elbows slightly', color: WARN };
      return { message: 'Shoulder height — perfect!', color: GREAT };
    }
    if (angle >= 30) return { message: 'Raise to shoulder height', color: GOOD };
    return { message: 'Arms at your sides — begin', color: GOOD };
  }
}

class HandDetection extends Exercise {
  constructor() {
    super('hand_detection', 'Hand Tracking', 'Track 21 hand landmarks and count hands in the frame.', ['hand_wrist', 'fingers'], { min: 0, max: 2 });
  }

  getFeedback(count) {
    if (count === 0) return { message: 'Show your hands to the camera', color: 'yellow' };
    if (count === 1) return { message: '1 Hand Detected', color: 'green' };
    return { message: `${count} Hands Detected`, color: 'green' };
  }
}

/* ============================================================
 * PLAN-LIBRARY TRACKERS — one tracker per movement, shared by every library
 * exercise that moves the same way (data/exerciseLibrary.js `cam`). Live
 * counting and coaching run on the device (frontend engine/signalConfigs.js);
 * this side gives the name and type and serves the cloud fallback, which can
 * only read the one angle at the middle of `targetJoints`.
 *   cloud: false  not a single joint angle (band spreads, twists, foot
 *                 joints the server's model doesn't have) — no cloud counting
 *   work: 'max'   the worked end is the LARGER angle
 * Must match the frontend's engine/ExerciseLogic.js TRACKERS.
 * ============================================================ */
class TrackerExercise extends Exercise {
  constructor(id, name, description, targetJoints, min, max, o = {}) {
    super(id, name, description, targetJoints, { min, max }, o.type || 'rep');
    this.cloud = o.cloud !== false;
    this.workAtMax = o.work === 'max';
    this.startCue = o.start || 'Begin the movement';
  }

  getFeedback(angle) {
    const { min, max } = this.thresholds;
    if (this.type === 'hold') {
      return angle >= min && angle <= max
        ? { message: 'Hold it!', color: GREAT }
        : { message: 'Get into position', color: WARN };
    }
    const toWork = this.workAtMax ? (max - angle) / (max - min) : (angle - min) / (max - min);
    if (toWork <= 0.15) return { message: 'Full range — great!', color: GREAT };
    if (toWork >= 0.85) return { message: this.startCue, color: GOOD };
    return { message: 'Keep going — full range', color: GOOD };
  }
}

const ELBOW = ['shoulder', 'elbow', 'wrist'];
const KNEE = ['hip', 'knee', 'ankle'];
const HIP = ['shoulder', 'hip', 'knee'];
const SHOULDER = ['hip', 'shoulder', 'elbow'];
const ARM_LINE = ['hip', 'shoulder', 'wrist'];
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
  ['mountain_climber', 'Mountain Climbers', 'High plank, drive the knees in fast.', HIP, 90, 165, { start: 'Drive your knees in' }],
  ['ab_wheel', 'Ab Wheel Rollout', 'From your knees, roll out with a flat back.', HIP, 100, 165, { work: 'max', start: 'Roll out slowly' }],
  ['pallof_press', 'Pallof Press', 'Press the band straight out, resist the twist.', ELBOW, 75, 165, { work: 'max', start: 'Press your hands out' }],
  ['woodchop', 'Woodchop', 'Start high, chop down across your body.', ARM_LINE, 30, 150, { start: 'Chop down across your body' }],
  ['russian_twist', 'Russian Twist', 'Seated, lean back and twist side to side.', ['shoulder', 'hip'], 0, 45, { work: 'max', cloud: false }],
  ['carry', 'Loaded Carry', 'Walk tall holding the weights.', HIP, 150, 180, { type: 'hold' }],
  ['single_leg_stand', 'Single-leg Stand', 'Balance on one leg.', KNEE, 90, 180, { type: 'hold' }],
  ['tandem_stance', 'Heel-to-toe Walk', 'Walk heel to toe, feet in one line.', KNEE, 150, 180, { type: 'hold' }],
  ['clock_reach', 'Clock Reach', 'On one leg, reach the other foot out and back.', ['hip', 'ankle'], 5, 50, { work: 'max', cloud: false }],
  ['cat_cow', 'Cat-Cow', 'On hands and knees, round and arch slowly.', ['hip', 'shoulder', 'nose'], 120, 165, { cloud: false }],
  ['worlds_greatest', 'World’s Greatest Stretch', 'Lunge, then rotate the arm to the sky.', ARM_LINE, 60, 170, { work: 'max', start: 'Reach your arm to the sky' }],
  ['open_book', 'Open Book', 'Lying on your side, open the top arm.', ['shoulder', 'wrist'], 20, 140, { work: 'max', cloud: false }],
  ['ankle_rock', 'Ankle Rocks', 'Drive the knee over the toes, heel down.', ['knee', 'ankle', 'foot_index'], 70, 115, { cloud: false }],
  ['hip_flexor_stretch', 'Hip-flexor Stretch', 'Half-kneeling, tuck the pelvis, torso tall.', KNEE, 60, 130, { type: 'hold' }],
  ['childs_pose', 'Child’s Pose', 'Sit back on your heels, arms long.', KNEE, 20, 80, { type: 'hold' }],
  ['hamstring_stretch', 'Hamstring Stretch', 'Front leg straight, hinge forward.', HIP, 60, 150, { type: 'hold' }],
  ['figure4_stretch', 'Figure-4 Stretch', 'Seated, ankle on the opposite knee, lean forward.', HIP, 40, 120, { type: 'hold' }],
  ['doorway_stretch', 'Doorway Chest Stretch', 'Forearm on the door frame, step through.', SHOULDER, 65, 120, { type: 'hold' }]
];

const exerciseRegistry = {
  'bicep_curl': new BicepCurl(),
  'squat': new Squat(),
  'pushup': new PushUp(),
  'lunge': new Lunge(),
  'plank': new Plank(),
  'situp': new SitUp(),
  'shoulder_press': new ShoulderPress(),
  'deadlift': new Deadlift(),
  'pullup': new PullUp(),
  'lateral_raise': new LateralRaise(),
  'hand_detection': new HandDetection()
};
for (const [id, ...args] of TRACKERS) exerciseRegistry[id] = new TrackerExercise(id, ...args);

// Validate all exercises on module load
Object.values(exerciseRegistry).forEach(exercise => {
  // Validation happens in constructor, so just accessing it triggers validation
});

module.exports = {
  Exercise,
  exerciseRegistry
};