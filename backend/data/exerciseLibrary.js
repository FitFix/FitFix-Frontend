// FitFix exercise library for plan generation.
//
// Every exercise is tagged so the engine can match it to a body and a goal:
//   pattern   movement pattern the session template asks for
//   equip     everything it needs: none | household (chair, backpack, water
//             bottles, stairs) | dumbbell | band | barbell | bench | machine |
//             cable | pullup_bar | kettlebell
//   level     1 beginner · 2 intermediate · 3 advanced (minimum level)
//   impact    'high' = jumping / running (skipped for obesity, knee pain,
//             pregnancy, older beginners)
//   knee / back / shoulder / wrist: joint stress 0 (friendly) · 1 · 2 (avoid
//             when that joint hurts)
//   pos       body position — supine / prone / reclined / inverted moves are
//             skipped from the 2nd trimester of pregnancy
//   valsalva  heavy braced lift (breath-holding) — avoided with heart disease,
//             moderated for high BP
//   flex / twist  loaded spinal flexion / rotation — avoided with back pain,
//             osteoporosis and pregnancy
//   balance   balance-demanding (skipped in pregnancy and for older beginners)
//   cam       the FitFix live-camera tracker for it (rep counting or hold timing,
//             plus form cues; frontend engine/signalConfigs.js). Only Kegels and
//             breathing have none: a camera can't see them
//   unit      reps | each (per side) | secs | each_secs
//   bw        bodyweight-only (load can't be added, progress via harder variant)
//   met       Compendium of Physical Activities MET (used for calorie estimates)

const E = (id, name, pattern, equip, level, o = {}) => ({
  id, name, pattern, equip, level,
  impact: 'low', knee: 0, back: 0, shoulder: 0, wrist: 0, pos: 'standing',
  valsalva: false, flex: false, twist: false, balance: false, compound: false,
  cam: null, unit: 'reps', bw: false, cues: [], ...o
});

const EXERCISES = [
  // ---------------- squat ----------------
  E('squat', 'Bodyweight Squat', 'squat', ['none'], 1, { knee: 1, compound: true, cam: 'squat', bw: true,
    cues: ['Sit hips back and down, chest tall', 'Knees track over your toes', 'Drive up through the whole foot'] }),
  E('sit_to_stand', 'Sit-to-Stand from a Chair', 'squat', ['household'], 1, { compound: true, cam: 'squat', bw: true,
    cues: ['Feet hip-width, slightly behind your knees', 'Lean forward, stand without using your hands', 'Sit back down slowly — 3 seconds'] }),
  E('box_squat', 'Squat to Chair', 'squat', ['household'], 1, { compound: true, cam: 'squat', bw: true,
    cues: ['Tap the chair lightly — don’t flop down', 'Keep weight in your heels', 'Stand tall and squeeze glutes at the top'] }),
  E('goblet_squat', 'Goblet Squat', 'squat', ['dumbbell'], 1, { knee: 1, compound: true, cam: 'squat',
    cues: ['Hold the dumbbell at your chest, elbows down', 'Sit between your heels, chest up', 'Pause briefly at the bottom'] }),
  E('db_sumo_squat', 'Dumbbell Sumo Squat', 'squat', ['dumbbell'], 1, { knee: 1, compound: true, cam: 'squat',
    cues: ['Wide stance, toes turned out', 'Push knees out over toes', 'Keep the dumbbell hanging straight down'] }),
  E('leg_press', 'Leg Press', 'squat', ['machine'], 1, { cam: 'leg_press', knee: 1, compound: true, pos: 'reclined',
    cues: ['Feet shoulder-width mid-platform', 'Lower until hips start to tuck, not further', 'Don’t lock your knees at the top'] }),
  E('back_squat', 'Barbell Back Squat', 'squat', ['barbell'], 2, { knee: 1, back: 2, valsalva: true, compound: true, cam: 'squat',
    cues: ['Bar on upper back, brace your core hard', 'Break at hips and knees together', 'Hit at least parallel, keep chest proud'] }),
  E('front_squat', 'Barbell Front Squat', 'squat', ['barbell'], 3, { knee: 1, back: 1, wrist: 1, valsalva: true, compound: true, cam: 'squat',
    cues: ['Elbows high, bar on front delts', 'Stay upright through the whole rep', 'Drive knees forward and out'] }),
  E('hack_squat', 'Hack Squat', 'squat', ['machine'], 2, { cam: 'squat', knee: 2, compound: true, pos: 'reclined',
    cues: ['Back flat against the pad', 'Control the descent', 'Push through mid-foot'] }),
  E('wall_sit', 'Wall Sit', 'squat', ['none'], 1, { cam: 'wall_sit', knee: 1, unit: 'secs', bw: true,
    cues: ['Thighs parallel, knees over ankles', 'Back flat on the wall', 'Breathe steadily — never hold your breath'] }),
  E('jump_squat', 'Jump Squat', 'squat', ['none'], 2, { cam: 'squat', impact: 'high', knee: 2, compound: true, bw: true,
    cues: ['Land softly through the balls of your feet', 'Absorb into the next squat', 'Stop when landings get loud'] }),

  // ---------------- hinge ----------------
  E('good_morning_bw', 'Bodyweight Hip Hinge', 'hinge', ['none'], 1, { cam: 'deadlift', back: 1, bw: true,
    cues: ['Hands on hips, soft knees', 'Push hips back until you feel the hamstrings', 'Keep a flat back throughout'] }),
  E('backpack_rdl', 'Backpack Romanian Deadlift', 'hinge', ['household'], 1, { cam: 'deadlift', back: 1, compound: true,
    cues: ['Hold a loaded backpack in front of your thighs', 'Hips back, bag slides down your legs', 'Squeeze glutes to stand'] }),
  E('db_rdl', 'Dumbbell Romanian Deadlift', 'hinge', ['dumbbell'], 1, { back: 1, compound: true, cam: 'deadlift',
    cues: ['Dumbbells stay close to your legs', 'Hinge until mid-shin, back flat', 'Drive hips forward to stand'] }),
  E('db_deadlift', 'Dumbbell Deadlift', 'hinge', ['dumbbell'], 1, { back: 1, knee: 1, compound: true, cam: 'deadlift',
    cues: ['Dumbbells beside your feet', 'Chest up, back flat, push the floor away', 'Lock out with glutes, not lower back'] }),
  E('single_leg_rdl', 'Single-leg Romanian Deadlift', 'hinge', ['none'], 2, { cam: 'single_leg_rdl', balance: true, unit: 'each', bw: true,
    cues: ['Hips square to the floor', 'Reach the back leg long', 'Use a wall for balance at first'] }),
  E('deadlift', 'Barbell Deadlift', 'hinge', ['barbell'], 2, { back: 2, knee: 1, valsalva: true, compound: true, cam: 'deadlift',
    cues: ['Bar over mid-foot, shins touch the bar', 'Brace, pull slack out, push the floor away', 'Bar stays in contact with your legs'] }),
  E('rdl', 'Barbell Romanian Deadlift', 'hinge', ['barbell'], 2, { back: 1, valsalva: true, compound: true, cam: 'deadlift',
    cues: ['Soft knees, hips travel back', 'Bar skims your thighs', 'Stop when your back wants to round'] }),
  E('trap_bar_deadlift', 'Trap-bar Deadlift', 'hinge', ['barbell'], 2, { cam: 'deadlift', back: 1, knee: 1, valsalva: true, compound: true,
    cues: ['Stand in the centre of the bar', 'Chest up, push through the floor', 'Stand fully tall at the top'] }),
  E('kb_swing', 'Kettlebell Swing', 'hinge', ['kettlebell'], 2, { cam: 'deadlift', back: 1, compound: true,
    cues: ['Hike the bell between your legs', 'Snap hips forward — arms just guide it', 'Bell floats to chest height'] }),
  E('back_extension', '45° Back Extension', 'hinge', ['machine'], 1, { cam: 'deadlift', back: 1, pos: 'prone',
    cues: ['Hinge at the hips, not the lower back', 'Squeeze glutes to rise', 'Stop when body forms a straight line'] }),
  E('band_pull_through', 'Band Pull-through', 'hinge', ['band'], 1, {
    cam: 'deadlift', cues: ['Face away from the anchor, band between legs', 'Hips back, then snap forward', 'Squeeze glutes hard at the top'] }),
  E('cable_pull_through', 'Cable Pull-through', 'hinge', ['cable'], 1, {
    cam: 'deadlift', cues: ['Rope between your legs', 'Push hips back with a flat back', 'Stand by driving hips forward'] }),

  // ---------------- lunge / single-leg ----------------
  // Forward lunges brake the body on the front knee (more anterior knee load
  // than stepping back) — rated high so sore knees get reverse lunges instead.
  E('lunge', 'Forward Lunge', 'lunge', ['none'], 1, { knee: 2, compound: true, cam: 'lunge', unit: 'each', bw: true,
    cues: ['Long step, drop the back knee straight down', 'Front knee over the ankle', 'Push back through the front heel'] }),
  E('reverse_lunge', 'Reverse Lunge', 'lunge', ['none'], 1, { knee: 1, compound: true, cam: 'lunge', unit: 'each', bw: true,
    cues: ['Step back, not sideways', 'Torso tall, front shin vertical', 'Gentler on the knees than forward lunges'] }),
  E('split_squat', 'Static Split Squat', 'lunge', ['none'], 1, { knee: 1, compound: true, cam: 'lunge', unit: 'each', bw: true,
    cues: ['Staggered stance, weight on the front foot', 'Lower straight down', 'Hold a wall or chair for balance if needed'] }),
  E('step_up', 'Step-up (low step)', 'lunge', ['household'], 1, { cam: 'step_up', knee: 1, compound: true, unit: 'each', bw: true,
    cues: ['Whole foot on the step', 'Drive through the top heel', 'Lower slowly — don’t drop'] }),
  E('db_reverse_lunge', 'Dumbbell Reverse Lunge', 'lunge', ['dumbbell'], 1, { knee: 1, compound: true, cam: 'lunge', unit: 'each',
    cues: ['Dumbbells at your sides', 'Step back and drop the back knee', 'Drive through the front heel'] }),
  E('db_step_up', 'Dumbbell Step-up', 'lunge', ['dumbbell', 'household'], 2, { cam: 'step_up', knee: 1, compound: true, unit: 'each', balance: true,
    cues: ['Knee-height step at most', 'Don’t push off the back foot', 'Control the way down'] }),
  E('bulgarian_split_squat', 'Bulgarian Split Squat', 'lunge', ['household'], 2, { knee: 2, compound: true, unit: 'each', balance: true, cam: 'lunge',
    cues: ['Back foot laces-down on a chair', 'Lower until the front thigh is parallel', 'Slight forward lean works the glutes'] }),
  E('db_walking_lunge', 'Dumbbell Walking Lunge', 'lunge', ['dumbbell'], 2, { cam: 'lunge', knee: 2, compound: true, unit: 'each', balance: true,
    cues: ['Long, controlled steps', 'Back knee kisses the floor', 'Stay tall'] }),
  E('lateral_lunge', 'Lateral Lunge', 'lunge', ['none'], 2, { cam: 'lateral_lunge', knee: 1, unit: 'each', bw: true,
    cues: ['Step wide, sit into one hip', 'Other leg stays straight', 'Push back to centre'] }),
  E('jump_lunge', 'Jumping Lunge', 'lunge', ['none'], 3, { cam: 'lunge', impact: 'high', knee: 2, unit: 'each', bw: true, balance: true,
    cues: ['Switch legs in the air', 'Land soft and controlled', 'Only while form stays crisp'] }),

  // ---------------- glutes ----------------
  E('glute_bridge', 'Glute Bridge', 'glute', ['none'], 1, { cam: 'glute_bridge', pos: 'supine', bw: true,
    cues: ['Feet flat, close to your hips', 'Drive through heels, ribs down', 'Squeeze glutes 1 s at the top'] }),
  E('single_leg_bridge', 'Single-leg Glute Bridge', 'glute', ['none'], 2, { cam: 'single_leg_bridge', pos: 'supine', unit: 'each', bw: true,
    cues: ['One knee hugged to chest or leg extended', 'Hips stay level', 'Push through the working heel'] }),
  E('db_hip_thrust', 'Dumbbell Hip Thrust', 'glute', ['dumbbell', 'household'], 1, { cam: 'glute_bridge', pos: 'supine',
    cues: ['Upper back on a sofa or bench edge', 'Dumbbell on your hips', 'Chin tucked, ribs down at the top'] }),
  E('hip_thrust', 'Barbell Hip Thrust', 'glute', ['barbell', 'bench'], 2, { cam: 'glute_bridge', pos: 'supine',
    cues: ['Pad the bar, upper back on the bench', 'Shins vertical at the top', 'Pause and squeeze each rep'] }),
  E('side_lying_abduction', 'Side-lying Leg Raise', 'glute', ['none'], 1, { cam: 'hip_abduction', pos: 'side', unit: 'each', bw: true,
    cues: ['Lie on your side, legs stacked', 'Lift the top leg slightly behind you', 'Slow down, slow up'] }),
  E('clamshell', 'Clamshell', 'glute', ['none'], 1, { cam: 'hip_abduction', pos: 'side', unit: 'each', bw: true,
    cues: ['Knees bent, feet together', 'Open the top knee without rolling back', 'Add a band when easy'] }),
  E('banded_walk', 'Banded Lateral Walk', 'glute', ['band'], 1, { cam: 'lateral_walk', unit: 'each',
    cues: ['Band above the knees, half-squat stance', 'Step wide, keep tension', 'Toes point forward'] }),
  E('cable_kickback', 'Cable Glute Kickback', 'glute', ['cable'], 1, { cam: 'hip_abduction', unit: 'each',
    cues: ['Hinge slightly, brace core', 'Kick back and up from the glute', 'Don’t arch your lower back'] }),
  E('hip_abduction_machine', 'Hip Abduction Machine', 'glute', ['machine'], 1, { cam: 'hip_abduction', pos: 'seated',
    cues: ['Sit tall', 'Push knees out under control', 'Pause at the widest point'] }),

  // ---------------- hamstring curl ----------------
  E('lying_leg_curl', 'Lying Leg Curl', 'ham_curl', ['machine'], 1, { cam: 'leg_curl', pos: 'prone',
    cues: ['Hips pressed into the pad', 'Curl heels to glutes', 'Lower over 3 seconds'] }),
  E('seated_leg_curl', 'Seated Leg Curl', 'ham_curl', ['machine'], 1, { cam: 'leg_curl', pos: 'seated',
    cues: ['Knees aligned with the pivot', 'Pull down and back', 'Control the return'] }),
  E('towel_leg_curl', 'Sliding Towel Leg Curl', 'ham_curl', ['household'], 2, { cam: 'leg_curl', pos: 'supine', bw: true,
    cues: ['Heels on a towel on a smooth floor', 'Hips up in a bridge', 'Slide heels in and out slowly'] }),
  E('band_leg_curl', 'Standing Band Leg Curl', 'ham_curl', ['band'], 1, { cam: 'leg_curl', unit: 'each',
    cues: ['Band anchored low around one ankle', 'Curl heel to glute', 'Keep thighs together'] }),

  // ---------------- calves ----------------
  E('calf_raise', 'Standing Calf Raise', 'calves', ['none'], 1, { cam: 'calf_raise', bw: true,
    cues: ['Rise as high as you can', 'Pause 1 s at the top', 'Lower until heels are below the step if possible'] }),
  E('single_leg_calf_raise', 'Single-leg Calf Raise', 'calves', ['none'], 2, { cam: 'calf_raise', unit: 'each', bw: true,
    cues: ['Hold a wall for balance', 'Full range, slow lowering', 'Keep the knee straight'] }),
  E('db_calf_raise', 'Dumbbell Calf Raise', 'calves', ['dumbbell'], 1, {
    cam: 'calf_raise', cues: ['Dumbbells at your sides', 'Rise onto the balls of your feet', 'Slow 2-second lowering'] }),
  E('machine_calf_raise', 'Calf Raise Machine', 'calves', ['machine'], 1, {
    cam: 'calf_raise', cues: ['Shoulders under the pads', 'Full stretch at the bottom', 'Squeeze hard at the top'] }),
  E('seated_calf_raise', 'Seated Calf Raise', 'calves', ['machine'], 1, { cam: 'calf_raise', pos: 'seated',
    cues: ['Pads just above your knees', 'Slow and full range', 'Targets the deeper soleus'] }),

  // ---------------- horizontal push ----------------
  E('wall_pushup', 'Wall Push-up', 'h_push', ['none'], 1, { cam: 'wall_pushup', bw: true,
    cues: ['Hands at shoulder height on a wall', 'Body in one straight line', 'Chest to the wall, then press away'] }),
  E('incline_pushup', 'Incline Push-up', 'h_push', ['household'], 1, { wrist: 1, compound: true, cam: 'pushup', pos: 'incline', bw: true,
    cues: ['Hands on a table or bench edge', 'Elbows about 45° from your body', 'Lower your chest, not your hips'] }),
  E('knee_pushup', 'Knee Push-up', 'h_push', ['none'], 1, { wrist: 1, compound: true, cam: 'pushup', pos: 'prone', bw: true,
    cues: ['Straight line from knees to head', 'Chest to fist-height off the floor', 'Press the floor away'] }),
  E('pushup', 'Push-up', 'h_push', ['none'], 1, { wrist: 1, compound: true, cam: 'pushup', pos: 'prone', bw: true,
    cues: ['Hands just outside shoulders', 'Squeeze glutes — no sagging hips', 'Drop to knees when form breaks'] }),
  E('decline_pushup', 'Decline Push-up', 'h_push', ['household'], 2, { wrist: 1, shoulder: 1, compound: true, cam: 'pushup', pos: 'prone', bw: true,
    cues: ['Feet on a chair or step', 'Keep a rigid plank', 'Harder — progress from regular push-ups'] }),
  E('db_floor_press', 'Dumbbell Floor Press', 'h_push', ['dumbbell'], 1, { cam: 'bench_press', compound: true, pos: 'supine',
    cues: ['Lie on the floor, knees bent', 'Lower until elbows touch the floor', 'Shoulder-friendly range'] }),
  E('db_bench_press', 'Dumbbell Bench Press', 'h_push', ['dumbbell', 'bench'], 1, { cam: 'bench_press', shoulder: 1, compound: true, pos: 'supine',
    cues: ['Shoulder blades squeezed together', 'Lower to mid-chest', 'Press up and slightly in'] }),
  E('incline_db_press', 'Incline Dumbbell Press', 'h_push', ['dumbbell', 'bench'], 1, { cam: 'bench_press', shoulder: 1, compound: true, pos: 'incline',
    cues: ['Bench at 30°', 'Elbows at about 60°', 'Targets the upper chest'] }),
  E('bench_press', 'Barbell Bench Press', 'h_push', ['barbell', 'bench'], 2, { cam: 'bench_press', shoulder: 1, valsalva: true, compound: true, pos: 'supine',
    cues: ['Eyes under the bar, feet planted', 'Touch the lower chest, elbows tucked', 'Use a spotter or safety pins when heavy'] }),
  E('machine_chest_press', 'Machine Chest Press', 'h_push', ['machine'], 1, { cam: 'chest_press', compound: true, pos: 'seated',
    cues: ['Handles at mid-chest height', 'Press without locking elbows', 'Slow 2-second return'] }),
  E('band_chest_press', 'Band Chest Press', 'h_push', ['band'], 1, { cam: 'chest_press', compound: true,
    cues: ['Band anchored behind you at chest height', 'Staggered stance', 'Press forward and squeeze the chest'] }),
  E('cable_fly', 'Cable Chest Fly', 'h_push', ['cable'], 1, { cam: 'chest_fly', shoulder: 1,
    cues: ['Soft bend in the elbows', 'Hug a big tree', 'Stretch, don’t overstretch'] }),
  E('pec_deck', 'Pec Deck Fly', 'h_push', ['machine'], 1, { cam: 'chest_fly', shoulder: 1, pos: 'seated',
    cues: ['Handles at chest height', 'Squeeze for 1 s', 'Control the way back'] }),
  E('db_fly', 'Dumbbell Floor Fly', 'h_push', ['dumbbell'], 1, { cam: 'floor_fly', shoulder: 1, pos: 'supine',
    cues: ['Lie on the floor, slight elbow bend', 'Open until upper arms touch the floor', 'Squeeze chest to bring them up'] }),
  E('dips', 'Parallel-bar Dips', 'h_push', ['machine'], 3, { cam: 'dip', shoulder: 2, compound: true, pos: 'hanging', bw: true,
    cues: ['Lean slightly forward for chest', 'Lower until shoulders are level with elbows', 'Skip if shoulders ache'] }),

  // ---------------- vertical push ----------------
  E('shoulder_press', 'Dumbbell Shoulder Press', 'v_push', ['dumbbell'], 1, { shoulder: 1, compound: true, cam: 'shoulder_press',
    cues: ['Dumbbells at ear height, palms forward', 'Press straight up, ribs down', 'Don’t arch your lower back'] }),
  E('backpack_press', 'Water-jug / Backpack Overhead Press', 'v_push', ['household'], 1, { shoulder: 1, compound: true, cam: 'shoulder_press',
    cues: ['Hold jugs at shoulder height', 'Press overhead, biceps by ears', 'Brace your core'] }),
  E('band_overhead_press', 'Band Overhead Press', 'v_push', ['band'], 1, { shoulder: 1, compound: true, cam: 'shoulder_press',
    cues: ['Stand on the band', 'Press up, keep wrists stacked', 'Slow on the way down'] }),
  E('machine_shoulder_press', 'Machine Shoulder Press', 'v_push', ['machine'], 1, { cam: 'shoulder_press', shoulder: 1, compound: true, pos: 'seated',
    cues: ['Handles at shoulder height', 'Press without shrugging', 'Back flat on the pad'] }),
  E('ohp', 'Barbell Overhead Press', 'v_push', ['barbell'], 2, { shoulder: 1, back: 1, valsalva: true, compound: true, cam: 'shoulder_press',
    cues: ['Grip just outside shoulders', 'Squeeze glutes, bar travels close to face', 'Head through at the top'] }),
  E('arnold_press', 'Arnold Press', 'v_push', ['dumbbell'], 2, { cam: 'shoulder_press', shoulder: 1, compound: true,
    cues: ['Start palms facing you', 'Rotate as you press', 'Smooth, no jerking'] }),
  E('landmine_press', 'Half-kneeling Landmine Press', 'v_push', ['barbell'], 2, { cam: 'shoulder_press', compound: true, unit: 'each', pos: 'kneeling',
    cues: ['Bar end at shoulder', 'Press up and forward', 'Shoulder-friendly pressing angle'] }),
  E('pike_pushup', 'Pike Push-up', 'v_push', ['none'], 2, { cam: 'pike_pushup', shoulder: 1, wrist: 1, compound: true, pos: 'inverted', bw: true,
    cues: ['Hips high, body in an upside-down V', 'Lower the top of your head toward the floor', 'Press back up'] }),

  // ---------------- horizontal pull ----------------
  E('backpack_row', 'Backpack Bent-over Row', 'h_pull', ['household'], 1, { cam: 'bent_row', back: 1, compound: true,
    cues: ['Hinge to 45°, flat back', 'Pull the bag to your belly button', 'Squeeze shoulder blades'] }),
  E('db_row', 'One-arm Dumbbell Row', 'h_pull', ['dumbbell', 'household'], 1, { cam: 'bent_row', compound: true, unit: 'each',
    cues: ['Free hand on a chair, back flat', 'Pull elbow toward your hip', 'Don’t twist your torso'] }),
  E('db_bent_row', 'Bent-over Dumbbell Row', 'h_pull', ['dumbbell'], 1, { cam: 'bent_row', back: 1, compound: true,
    cues: ['Hinge with soft knees', 'Row to the lower ribs', 'Pause and squeeze'] }),
  E('band_row', 'Band Seated Row', 'h_pull', ['band'], 1, { cam: 'seated_row', compound: true, pos: 'seated',
    cues: ['Loop band around your feet', 'Sit tall, pull elbows back', 'Shoulders down, away from ears'] }),
  E('seated_cable_row', 'Seated Cable Row', 'h_pull', ['cable'], 1, { cam: 'seated_row', compound: true, pos: 'seated',
    cues: ['Chest up, slight knee bend', 'Pull handle to your stomach', 'Don’t rock your torso'] }),
  E('machine_row', 'Machine Row', 'h_pull', ['machine'], 1, { cam: 'seated_row', compound: true, pos: 'seated',
    cues: ['Chest against the pad', 'Drive elbows back', 'Control the stretch'] }),
  E('chest_supported_row', 'Chest-supported Dumbbell Row', 'h_pull', ['dumbbell', 'bench'], 1, { cam: 'bent_row', compound: true, pos: 'prone',
    cues: ['Lie chest-down on an incline bench', 'Row both dumbbells', 'Zero lower-back load'] }),
  E('barbell_row', 'Barbell Bent-over Row', 'h_pull', ['barbell'], 2, { cam: 'bent_row', back: 2, valsalva: true, compound: true,
    cues: ['Torso about 45°, back flat', 'Pull bar to lower chest', 'No heaving'] }),
  E('inverted_row', 'Inverted Row (Smith bar)', 'h_pull', ['machine'], 2, { cam: 'inverted_row', compound: true, pos: 'supine', bw: true,
    cues: ['Body straight under the bar', 'Pull chest to the bar', 'Bend knees to make it easier'] }),

  // ---------------- vertical pull ----------------
  E('towel_pulldown', 'Towel Pulldown Squeeze', 'v_pull', ['household'], 1, { cam: 'lat_pulldown', pos: 'seated', bw: true,
    cues: ['Hold a towel overhead, pull it apart hard', 'Drive elbows down to your ribs', 'Squeeze lats 2 s each rep'] }),
  E('band_pulldown', 'Band Lat Pulldown', 'v_pull', ['band'], 1, { cam: 'lat_pulldown', compound: true, pos: 'kneeling',
    cues: ['Anchor band high (door anchor)', 'Pull elbows down to your sides', 'Chest up'] }),
  E('lat_pulldown', 'Lat Pulldown', 'v_pull', ['cable'], 1, { cam: 'lat_pulldown', compound: true, pos: 'seated',
    cues: ['Grip just outside shoulders', 'Pull bar to upper chest', 'Lean back only slightly'] }),
  E('assisted_pullup', 'Assisted Pull-up', 'v_pull', ['machine'], 1, { cam: 'pullup', shoulder: 1, compound: true, pos: 'hanging',
    cues: ['Use enough assistance for clean reps', 'Chin over the bar', 'Lower fully'] }),
  E('straight_arm_pulldown', 'Straight-arm Pulldown', 'v_pull', ['cable'], 1, {
    cam: 'straight_arm_pulldown', cues: ['Arms nearly straight', 'Sweep bar to your thighs', 'Feel the lats, not the arms'] }),
  E('negative_pullup', 'Negative Pull-up', 'v_pull', ['pullup_bar'], 2, { cam: 'pullup', shoulder: 1, compound: true, pos: 'hanging', bw: true,
    cues: ['Jump or step to the top', 'Lower yourself over 3–5 s', 'Builds toward full pull-ups'] }),
  E('pullup', 'Pull-up', 'v_pull', ['pullup_bar'], 2, { shoulder: 1, compound: true, cam: 'pullup', pos: 'hanging', bw: true,
    cues: ['Start from a dead hang', 'Pull chest to the bar, chin over', 'No kipping — control the descent'] }),
  E('chinup', 'Chin-up', 'v_pull', ['pullup_bar'], 2, { shoulder: 1, compound: true, cam: 'pullup', pos: 'hanging', bw: true,
    cues: ['Palms facing you, shoulder-width', 'Lead with the chest', 'Full range every rep'] }),

  // ---------------- lateral / rear delts ----------------
  E('lateral_raise', 'Dumbbell Lateral Raise', 'lat_delt', ['dumbbell'], 1, { shoulder: 1, cam: 'lateral_raise',
    cues: ['Slight bend in the elbows', 'Raise to shoulder height — no higher', 'Lead with the elbows'] }),
  E('bottle_lateral_raise', 'Water-bottle Lateral Raise', 'lat_delt', ['household'], 1, { shoulder: 1, cam: 'lateral_raise',
    cues: ['Filled 1-litre bottles work well', 'Raise to shoulder height', 'Slow 3-second lowering'] }),
  E('band_lateral_raise', 'Band Lateral Raise', 'lat_delt', ['band'], 1, { shoulder: 1, cam: 'lateral_raise',
    cues: ['Stand on the band', 'Raise out to the sides', 'Don’t shrug'] }),
  E('cable_lateral_raise', 'Cable Lateral Raise', 'lat_delt', ['cable'], 1, { cam: 'lateral_raise', shoulder: 1, unit: 'each',
    cues: ['Cable from the opposite side', 'Raise to shoulder height', 'Constant tension'] }),
  E('machine_lateral_raise', 'Lateral Raise Machine', 'lat_delt', ['machine'], 1, { cam: 'lateral_raise', shoulder: 1, pos: 'seated',
    cues: ['Pads on the outside of your arms', 'Raise to shoulder height', 'Control down'] }),
  E('face_pull', 'Face Pull', 'rear_delt', ['cable'], 1, {
    cam: 'face_pull', cues: ['Rope at eye level', 'Pull to your forehead, elbows high', 'Great for posture & shoulder health'] }),
  E('band_face_pull', 'Band Face Pull', 'rear_delt', ['band'], 1, {
    cam: 'face_pull', cues: ['Anchor band at eye level', 'Pull apart toward your face', 'Squeeze the upper back'] }),
  E('band_pull_apart', 'Band Pull-apart', 'rear_delt', ['band'], 1, {
    cam: 'pull_apart', cues: ['Arms straight at chest height', 'Pull band to your chest', 'Shoulders down'] }),
  E('reverse_fly', 'Dumbbell Reverse Fly', 'rear_delt', ['dumbbell'], 1, { cam: 'reverse_fly', back: 1,
    cues: ['Hinge forward, flat back', 'Open arms like wings', 'Light weight, strict form'] }),
  E('prone_ytw', 'Prone Y-T-W Raise', 'rear_delt', ['none'], 1, { cam: 'prone_ytw', pos: 'prone', bw: true,
    cues: ['Lie face-down, forehead on a towel', 'Lift arms in Y, T then W shapes', 'Thumbs up, small controlled lifts'] }),
  E('reverse_pec_deck', 'Reverse Pec Deck', 'rear_delt', ['machine'], 1, { cam: 'pull_apart', pos: 'seated',
    cues: ['Chest on the pad', 'Sweep arms back', 'Pause at the back'] }),

  // ---------------- biceps ----------------
  E('bicep_curl', 'Dumbbell Bicep Curl', 'biceps', ['dumbbell'], 1, { cam: 'bicep_curl',
    cues: ['Elbows pinned to your sides', 'Curl all the way up, squeeze', 'Lower slowly — no swinging'] }),
  E('hammer_curl', 'Hammer Curl', 'biceps', ['dumbbell'], 1, { cam: 'bicep_curl',
    cues: ['Palms facing each other', 'Elbows still', 'Works the forearm too'] }),
  E('backpack_curl', 'Water-jug / Backpack Curl', 'biceps', ['household'], 1, { cam: 'bicep_curl',
    cues: ['Elbows by your sides', 'Curl up, squeeze', '3-second lowering'] }),
  E('band_curl', 'Band Curl', 'biceps', ['band'], 1, { cam: 'bicep_curl',
    cues: ['Stand on the band', 'Elbows fixed', 'Squeeze at the top'] }),
  E('barbell_curl', 'Barbell Curl', 'biceps', ['barbell'], 1, { wrist: 1, cam: 'bicep_curl',
    cues: ['Shoulder-width grip', 'No hip swing', 'Full range'] }),
  E('cable_curl', 'Cable Curl', 'biceps', ['cable'], 1, {
    cam: 'bicep_curl', cues: ['Elbows by your sides', 'Constant tension', 'Slow negatives'] }),

  // ---------------- triceps ----------------
  E('overhead_db_extension', 'Overhead Dumbbell Extension', 'triceps', ['dumbbell'], 1, { cam: 'overhead_extension', shoulder: 1,
    cues: ['Hold one dumbbell with both hands overhead', 'Lower behind your head, elbows forward', 'Extend fully'] }),
  E('db_kickback', 'Dumbbell Triceps Kickback', 'triceps', ['dumbbell'], 1, { cam: 'kickback', unit: 'each',
    cues: ['Hinge, upper arm parallel to the floor', 'Straighten the elbow', 'Squeeze 1 s'] }),
  E('band_pushdown', 'Band Triceps Pushdown', 'triceps', ['band'], 1, {
    cam: 'pushdown', cues: ['Anchor band high', 'Elbows pinned to your sides', 'Push down to full lockout'] }),
  E('cable_pushdown', 'Cable Triceps Pushdown', 'triceps', ['cable'], 1, {
    cam: 'pushdown', cues: ['Elbows by your sides', 'Push to full extension', 'Control the return'] }),
  E('diamond_pushup', 'Close-grip Push-up', 'triceps', ['none'], 2, { wrist: 1, cam: 'pushup', pos: 'prone', bw: true,
    cues: ['Hands under shoulders, elbows brushing ribs', 'Rigid plank', 'Knees down to make it easier'] }),
  E('bench_dip', 'Chair Dip', 'triceps', ['household'], 1, { cam: 'dip', shoulder: 2, bw: true,
    cues: ['Hands on a sturdy chair edge', 'Lower until elbows are at 90°', 'Keep hips close to the chair'] }),
  E('skull_crusher', 'Dumbbell Skull Crusher', 'triceps', ['dumbbell'], 2, { cam: 'skull_crusher', shoulder: 1, pos: 'supine',
    cues: ['Lie down, arms vertical', 'Bend only at the elbows', 'Lower to beside your head'] }),
  E('close_grip_bench', 'Close-grip Bench Press', 'triceps', ['barbell', 'bench'], 2, { cam: 'bench_press', shoulder: 1, valsalva: true, compound: true, pos: 'supine',
    cues: ['Hands shoulder-width', 'Elbows tucked', 'Touch lower chest'] }),

  // ---------------- core ----------------
  E('plank', 'Forearm Plank', 'core_ext', ['none'], 1, { pos: 'prone', unit: 'secs', cam: 'plank', bw: true,
    cues: ['Elbows under shoulders', 'Squeeze glutes, ribs down', 'Breathe — don’t hold your breath'] }),
  E('incline_plank', 'Incline Plank (hands on bench)', 'core_ext', ['household'], 1, { pos: 'incline', unit: 'secs', cam: 'plank', bw: true,
    cues: ['Hands on a table or bench', 'Straight line head to heels', 'Easier than a floor plank'] }),
  E('dead_bug', 'Dead Bug', 'core_ext', ['none'], 1, { cam: 'dead_bug', pos: 'supine', unit: 'each', bw: true,
    cues: ['Lower back pressed into the floor', 'Extend opposite arm & leg', 'Move slowly, exhale fully'] }),
  E('bird_dog', 'Bird Dog', 'core_ext', ['none'], 1, { cam: 'bird_dog', pos: 'quadruped', unit: 'each', bw: true,
    cues: ['Hands under shoulders, knees under hips', 'Reach opposite arm and leg long', 'Hold 2 s, no hip rotation'] }),
  E('hollow_hold', 'Hollow Body Hold', 'core_ext', ['none'], 2, { cam: 'hollow_hold', pos: 'supine', back: 1, unit: 'secs', bw: true,
    cues: ['Lower back glued to the floor', 'Arms and legs long and low', 'Bend knees to make it easier'] }),
  E('mountain_climber', 'Mountain Climbers', 'core_ext', ['none'], 2, { cam: 'mountain_climber', pos: 'prone', wrist: 1, knee: 1, unit: 'secs', bw: true,
    cues: ['Shoulders over wrists', 'Drive knees toward chest', 'Hips stay low'] }),
  E('ab_wheel', 'Ab Wheel Rollout', 'core_ext', ['machine'], 3, { cam: 'ab_wheel', back: 2, pos: 'kneeling', bw: true,
    cues: ['Start from your knees', 'Roll out only as far as you can keep a flat back', 'Pull back with your abs'] }),
  E('side_plank', 'Side Plank', 'core_rot', ['none'], 1, { cam: 'side_plank', pos: 'side', unit: 'each_secs', bw: true,
    cues: ['Elbow under shoulder', 'Hips high, body straight', 'Knees down to make it easier'] }),
  E('pallof_press', 'Band Pallof Press', 'core_rot', ['band'], 1, { cam: 'pallof_press', unit: 'each',
    cues: ['Band anchored at chest height, to your side', 'Press hands straight out', 'Resist the twist'] }),
  E('cable_pallof', 'Cable Pallof Press', 'core_rot', ['cable'], 1, { cam: 'pallof_press', unit: 'each',
    cues: ['Stand side-on to the cable', 'Press out and hold 2 s', 'Hips and shoulders square'] }),
  E('suitcase_carry', 'Suitcase Carry', 'core_rot', ['dumbbell'], 1, { cam: 'carry', unit: 'each_secs',
    cues: ['Heavy dumbbell in one hand', 'Walk tall — don’t lean', 'Switch hands each set'] }),
  E('farmer_carry', 'Farmer’s Carry', 'core_rot', ['dumbbell'], 1, { cam: 'carry', unit: 'secs',
    cues: ['Heavy dumbbells in both hands', 'Shoulders back, short quick steps', 'Grip hard'] }),
  E('woodchop', 'Band Woodchop', 'core_rot', ['band'], 2, { cam: 'woodchop', twist: true, unit: 'each',
    cues: ['Rotate through hips and upper back', 'Arms stay long', 'Controlled, not explosive'] }),
  E('russian_twist', 'Russian Twist', 'core_rot', ['none'], 2, { cam: 'russian_twist', pos: 'seated', back: 2, flex: true, twist: true, bw: true,
    cues: ['Lean back slightly, chest up', 'Rotate shoulders, not just arms', 'Feet down to make it easier'] }),
  E('mcgill_curlup', 'McGill Curl-up', 'core_flex', ['none'], 1, { cam: 'curl_up', pos: 'supine', bw: true,
    cues: ['One knee bent, hands under lower back', 'Lift head & shoulders slightly — spine neutral', 'Hold 8–10 s per rep'] }),
  E('crunch', 'Crunch', 'core_flex', ['none'], 1, { cam: 'crunch', pos: 'supine', back: 1, flex: true, bw: true,
    cues: ['Hands lightly by your ears', 'Curl ribs toward hips', 'Exhale as you rise'] }),
  E('situp', 'Sit-up', 'core_flex', ['none'], 1, { pos: 'supine', back: 2, flex: true, cam: 'situp', bw: true,
    cues: ['Feet anchored, knees bent', 'Roll up one vertebra at a time', 'Lower with control'] }),
  E('reverse_crunch', 'Reverse Crunch', 'core_flex', ['none'], 1, { cam: 'reverse_crunch', pos: 'supine', back: 1, flex: true, bw: true,
    cues: ['Knees bent at 90°', 'Curl hips off the floor', 'No swinging'] }),
  E('leg_raise', 'Lying Leg Raise', 'core_flex', ['none'], 2, { cam: 'leg_raise', pos: 'supine', back: 1, bw: true,
    cues: ['Hands under your hips', 'Lower legs only as far as your back stays flat', 'Slow on the way down'] }),
  E('hanging_knee_raise', 'Hanging Knee Raise', 'core_flex', ['pullup_bar'], 2, { cam: 'hanging_knee_raise', pos: 'hanging', bw: true,
    cues: ['Dead hang, shoulders engaged', 'Bring knees to chest', 'No swinging'] }),
  E('cable_crunch', 'Cable Crunch', 'core_flex', ['cable'], 2, { cam: 'cable_crunch', pos: 'kneeling', flex: true,
    cues: ['Kneel, rope by your ears', 'Crunch ribs to hips', 'Hips stay still'] }),

  // ---------------- pelvic floor (prenatal & postpartum) ----------------
  E('pelvic_floor', 'Pelvic-floor Squeezes (Kegels)', 'pelvic', ['none'], 1, { pos: 'seated', bw: true,
    cues: ['Squeeze as if stopping urine, hold 5 s', 'Relax fully for 5 s', 'Keep breathing; don’t clench glutes'] }),

  // ---------------- balance (older adults) ----------------
  E('single_leg_stand', 'Single-leg Stand', 'balance', ['none'], 1, { cam: 'single_leg_stand', unit: 'each_secs', bw: true,
    cues: ['Stand next to a counter for support', 'Lift one foot slightly', 'Progress: eyes closed or arms crossed'] }),
  E('tandem_walk', 'Heel-to-toe Walk', 'balance', ['none'], 1, { cam: 'tandem_stance', unit: 'secs', bw: true,
    cues: ['Walk along a hallway wall', 'Heel touches the other toe each step', 'Eyes ahead, not down'] }),
  E('clock_reach', 'Single-leg Clock Reach', 'balance', ['none'], 2, { cam: 'clock_reach', unit: 'each', bw: true, balance: true,
    cues: ['Stand on one leg', 'Reach the other foot to 12, 3 and 6 o’clock', 'Light touches only'] }),

  // ---------------- mobility ----------------
  E('cat_cow', 'Cat-Cow', 'mobility', ['none'], 1, { cam: 'cat_cow', pos: 'quadruped', unit: 'secs', bw: true, cues: ['Round and arch slowly with your breath'] }),
  E('worlds_greatest', 'World’s Greatest Stretch', 'mobility', ['none'], 1, { cam: 'worlds_greatest', unit: 'each_secs', bw: true, cues: ['Lunge, elbow to instep, rotate the arm to the sky'] }),
  E('hip_flexor_stretch', 'Half-kneeling Hip-flexor Stretch', 'mobility', ['none'], 1, { cam: 'hip_flexor_stretch', pos: 'kneeling', unit: 'each_secs', bw: true, cues: ['Tuck the pelvis, squeeze the back glute'] }),
  E('open_book', 'Open-book Thoracic Rotation', 'mobility', ['none'], 1, { cam: 'open_book', pos: 'side', unit: 'each_secs', bw: true, cues: ['Knees stacked, rotate the top arm open'] }),
  E('childs_pose', 'Child’s Pose', 'mobility', ['none'], 1, { cam: 'childs_pose', pos: 'kneeling', unit: 'secs', bw: true, cues: ['Knees wide, reach arms long, breathe into your back'] }),
  E('hamstring_stretch', 'Standing Hamstring Stretch', 'mobility', ['none'], 1, { cam: 'hamstring_stretch', unit: 'each_secs', bw: true, cues: ['Heel on a low step, hinge forward with a flat back'] }),
  E('figure4_stretch', 'Seated Figure-4 Glute Stretch', 'mobility', ['household'], 1, { cam: 'figure4_stretch', pos: 'seated', unit: 'each_secs', bw: true, cues: ['Ankle on opposite knee, lean forward'] }),
  E('doorway_pec_stretch', 'Doorway Chest Stretch', 'mobility', ['none'], 1, { cam: 'doorway_stretch', unit: 'each_secs', bw: true, cues: ['Forearm on the door frame, step through gently'] }),
  E('ankle_mobility', 'Knee-to-wall Ankle Mobilisation', 'mobility', ['none'], 1, { cam: 'ankle_rock', unit: 'each_secs', bw: true, cues: ['Drive the knee over the toes, heel stays down'] }),
  E('deep_breathing', 'Diaphragmatic Breathing', 'mobility', ['none'], 1, { pos: 'seated', unit: 'secs', bw: true, cues: ['In through the nose 4 s, out 6 s — calms heart rate & BP'] })
];

// Cardio modalities. met = MET at easy / moderate / hard effort (Compendium of
// Physical Activities). impact 'high' = running/jumping.
const CARDIO = [
  { id: 'brisk_walk', name: 'Brisk Walk', equip: ['none'], impact: 'low', knee: 0, back: 0, met: { easy: 3.5, mod: 4.3, hard: 5.0 }, interval: true },
  { id: 'low_impact_cardio', name: 'Low-impact Home Cardio (marching, step-touch, shadow boxing)', equip: ['none'], impact: 'low', knee: 0, back: 0, met: { easy: 3.5, mod: 5.0, hard: 7.3 }, interval: true },
  { id: 'stair_climb', name: 'Stair Climbing', equip: ['household'], impact: 'low', knee: 2, back: 0, met: { easy: 4.0, mod: 6.0, hard: 8.8 }, interval: true },
  { id: 'skipping', name: 'Skipping Rope', equip: ['household'], impact: 'high', knee: 1, back: 0, met: { easy: 8.8, mod: 11.0, hard: 11.8 }, interval: true, intervalOnly: true },
  { id: 'jog', name: 'Jogging / Running', equip: ['none'], impact: 'high', knee: 2, back: 0, met: { easy: 7.0, mod: 8.3, hard: 9.8 }, interval: true },
  { id: 'bodyweight_hiit', name: 'Bodyweight HIIT (jumping jacks, squat jumps, burpees)', equip: ['none'], impact: 'high', knee: 2, back: 0, met: { easy: 5.0, mod: 8.0, hard: 8.0 }, interval: true, intervalOnly: true },
  { id: 'incline_walk', name: 'Incline Treadmill Walk', equip: ['machine'], impact: 'low', knee: 1, back: 0, met: { easy: 4.5, mod: 6.0, hard: 8.0 }, interval: true },
  { id: 'stationary_bike', name: 'Stationary Bike', equip: ['machine'], impact: 'low', knee: 0, back: 0, met: { easy: 4.8, mod: 6.8, hard: 8.8 }, interval: true },
  { id: 'elliptical', name: 'Elliptical Trainer', equip: ['machine'], impact: 'low', knee: 0, back: 0, met: { easy: 4.5, mod: 5.0, hard: 7.0 }, interval: true },
  { id: 'rowing', name: 'Rowing Machine', equip: ['machine'], impact: 'low', knee: 0, back: 1, met: { easy: 4.8, mod: 7.0, hard: 8.5 }, interval: true }
];

module.exports = { EXERCISES, CARDIO };
