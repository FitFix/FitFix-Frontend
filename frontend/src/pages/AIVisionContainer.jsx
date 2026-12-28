import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import exerciseRules from '../engine/ExerciseLogic';
import { createWorkoutTracker } from '../engine/workoutTracker';
import { getSignalConfig, measureSignals, createSignalState, sidedName } from '../engine/exerciseSignals';
import { createFormCoach } from '../engine/formCoach';
import { createPlacementMonitor } from '../engine/placement';
import { createPoseTracker, createHandTracker } from '../vision/poseTracker';
import { jointAngle } from '../vision/poseMath';
import { prepareCanvas, drawPose, drawHands } from '../vision/drawLandmarks';
import SkeletonCoach from '../components/workout/SkeletonCoach';
import LiveMetrics from '../components/workout/LiveMetrics';
import { hasCoachPose } from '../components/workout/coachRig';
import { X, Camera, Video, VideoOff, Cpu, Cloud, SwitchCamera, Bone, Activity } from 'lucide-react';
import { API_BASE_URL } from '../config';

// Cloud fallback frames are sent at this width; height follows the camera's aspect ratio.
const CAPTURE_WIDTH = 320;
// The tracking loop runs every camera frame; React state (text on screen) is
// refreshed at most this often so rendering never slows tracking down.
const UI_UPDATE_MS = 100;

// `ok` (from the on-device form coach) overrides the colour: a yellow tip can
// still be acceptable form (a plank hold keeps timing).
const isGoodForm = (fb) => !!fb && (fb.ok ?? (fb.color === 'green' || fb.color === '#00E5FF'));
const sameStatus = (a, b) => !!a && !!b && a.message === b.message && a.color === b.color;
// Graph history kept in memory (ms).
const METRIC_HISTORY_MS = 12000;

// What Bones says about a rep that didn't count.
const REJECT_LINES = {
  shallow: 'Not deep enough — use the full range',
  partial: 'Half rep! Go all the way',
  fast: 'Too fast — slow and controlled',
  unclear: "I couldn't see that rep clearly — keep the moving side toward me"
};
const PRAISE = ['Nice!', 'Clean rep!', 'Strong!', 'Smooth!', 'Keep going!', 'Great form!'];
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function useMediaQuery(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export default function AIVisionContainer() {
  const { exerciseId } = useParams();
  const navigate = useNavigate();
  // From a plan: the library exercise this tracker is used for (e.g. "Hammer
  // Curl" on the bicep-curl tracker), shown as the title and saved with it.
  const [searchParams] = useSearchParams();
  const planName = (searchParams.get('name') || '').slice(0, 80).trim();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const captureCanvasRef = useRef(null);
  // Size (px) of the last frame sent to the cloud — its keypoints come back in this space.
  const frameSizeRef = useRef({ width: CAPTURE_WIDTH, height: 240 });

  const [exercise] = useState(exerciseRules[exerciseId]);
  const isHold = !!exercise && exercise.type === 'hold';
  const isHands = !!exercise && exercise.type === 'detect';
  const isTimed = !!exercise && !!exercise.timed;
  const title = planName || exercise?.name || '';

  const signalConfig = getSignalConfig(exerciseId);
  const trackerRef = useRef(null);
  if (trackerRef.current === null) trackerRef.current = createWorkoutTracker(exercise, exerciseId);
  const formCoachRef = useRef(null);
  if (formCoachRef.current === null) formCoachRef.current = createFormCoach(exerciseId);
  // Warns when the camera can't see the joints the counter needs.
  const placementRef = useRef(null);
  if (placementRef.current === null) placementRef.current = createPlacementMonitor(signalConfig);
  // Per-session memory of the signal (resting heights for step-ups and calf
  // raises, posture smoothing).
  const signalStateRef = useRef(null);
  if (signalStateRef.current === null) signalStateRef.current = createSignalState();
  const visionRef = useRef(null); // on-device landmarker
  const showSkeletonRef = useRef(true);
  // Live data for the coach and the graphs (mutated by the tracking loop, read by rAF).
  const progressRef = useRef(null);
  const [metricsStore] = useState(() => ({ samples: [], marks: [] }));
  const getReps = useCallback(() => trackerRef.current.repLog, []);
  const isWide = useMediaQuery('(min-width: 640px)');
  const hasCoach = !!exercise && hasCoachPose(exerciseId);
  const [showCoach, setShowCoach] = useState(true);
  const [showGraphs, setShowGraphs] = useState(true);
  const [trackStatus, setTrackStatus] = useState('setup');
  const [coachSpeech, setCoachSpeech] = useState(null);

  const [reps, setReps] = useState(0);
  const [currentAngle, setCurrentAngle] = useState(0);
  const [formStatus, setFormStatus] = useState({ message: 'Click "Start Camera" to begin', color: 'gray' });
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [isCameraActive, setIsCameraActive] = useState(false);
  // 'user' = front (selfie) camera, 'environment' = rear camera (sharper; for a propped-up phone)
  const [facing, setFacing] = useState('user');
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [activeSeconds, setActiveSeconds] = useState(0);
  // 'loading' → model downloading; 'ready' → on-device tracking; 'cloud' → server fallback
  const [engineStatus, setEngineStatus] = useState('loading');
  const [engineInfo, setEngineInfo] = useState(null);
  const [perf, setPerf] = useState({ fps: 0, inferenceMs: 0 });

  useEffect(() => {
    if (!exercise) navigate('/exercises');
  }, [exercise, navigate]);

  // Start loading the on-device model as soon as the page opens, so it's
  // usually ready by the time the camera is. Falls back to cloud analysis if
  // the browser can't run it (no WebAssembly/WebGL, blocked download, ...).
  useEffect(() => {
    if (!exercise) return undefined;
    let cancelled = false;
    const create = exercise.type === 'detect' ? createHandTracker : createPoseTracker;
    create({ onInfoChange: (info) => { if (!cancelled) setEngineInfo(info); } })
      .then((tracker) => {
        if (cancelled) { tracker.close(); return; }
        visionRef.current = tracker;
        setEngineInfo(tracker.info);
        setEngineStatus('ready');
      })
      .catch((err) => {
        console.warn('[vision] on-device tracking unavailable, using cloud analysis:', err?.message || err);
        if (!cancelled) setEngineStatus('cloud');
      });
    return () => {
      cancelled = true;
      if (visionRef.current) {
        visionRef.current.close();
        visionRef.current = null;
      }
    };
  }, [exercise]);

  useEffect(() => {
    showSkeletonRef.current = showSkeleton;
    if (!showSkeleton && canvasRef.current) {
      const c = canvasRef.current;
      c.getContext('2d').clearRect(0, 0, c.width, c.height);
    }
  }, [showSkeleton]);

  const startCamera = async (facingMode = facing) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
      });
      const switching = !!streamRef.current; // flipping front/rear while already running
      if (switching) streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsCameraActive(true);
      // Only on first start: when switching, the tracking loop keeps the live
      // message current (overwriting it here would leave a stale prompt).
      if (!switching) setFormStatus({ message: 'Position yourself in frame', color: '#00E5FF' });
    } catch (err) {
      console.error('Camera access denied or error', err);
      setFormStatus({ message: 'Camera access required', color: 'red' });
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (canvasRef.current) {
      const c = canvasRef.current;
      c.getContext('2d').clearRect(0, 0, c.width, c.height);
    }
    setIsCameraActive(false);
    trackerRef.current.pause(); // so the paused gap isn't counted as hold time
    setFormStatus({ message: 'Camera stopped', color: 'gray' });
  };

  const switchCamera = () => {
    const next = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    trackerRef.current.pause(); // the scene changes; don't credit hold time across it
    startCamera(next);
  };

  // Phones: keep the screen awake while the camera runs (otherwise it locks
  // mid-set), and pause tracking when the user switches away so time away
  // isn't counted. The wake lock is released whenever the page is hidden, so
  // it's re-requested when the user comes back.
  useEffect(() => {
    if (!isCameraActive) return undefined;
    let lock = null;
    let released = false;
    const requestLock = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (released) lock.release().catch(() => {});
      } catch {
        // Not allowed (e.g. battery saver) — the workout still works.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestLock();
      else trackerRef.current.pause();
    };
    requestLock();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (lock) lock.release().catch(() => {});
    };
  }, [isCameraActive]);

  /* ------------------------------------------------------------------
   * On-device tracking loop: one inference per NEW camera frame.
   * ------------------------------------------------------------------ */
  useEffect(() => {
    if (!exercise || !isCameraActive || engineStatus !== 'ready') return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    const workout = trackerRef.current;
    const formCoach = formCoachRef.current;
    formCoach.reset(); // a rep in progress before a pause is not this one
    const placement = placementRef.current;
    placement.reset();
    // The camera (re)started: the person may stand somewhere else now.
    signalStateRef.current = createSignalState();
    const metrics = metricsStore;
    const useFrameCallback = typeof video.requestVideoFrameCallback === 'function';
    let stopped = false;
    let handle = null;
    let lastVideoTime = -1;
    let lastUi = 0;
    let lastReps = -1;
    let lastStatus = null;
    let lastTrack = null;
    let fpsFrames = 0;
    let fpsSince = performance.now();
    let fps = 0;
    // Coach speech: event lines (rep counted, half rep, "go!") stay up for a moment.
    let speechNow = null;
    let stickyUntil = 0;
    const say = (text, mood, now, holdMs = 0) => {
      if (holdMs === 0 && now < stickyUntil) return;
      if (holdMs > 0) stickyUntil = now + holdMs;
      if (speechNow && speechNow.text === text && speechNow.mood === mood) return;
      speechNow = { text, mood };
      setCoachSpeech(speechNow);
    };

    const record = (now, p, a) => {
      metrics.samples.push({ t: now, p, a });
      while (metrics.samples.length && metrics.samples[0].t < now - METRIC_HISTORY_MS) metrics.samples.shift();
      while (metrics.marks.length && metrics.marks[0].t < now - METRIC_HISTORY_MS) metrics.marks.shift();
    };

    const pushUi = (now, angle, feedback) => {
      // Rep count updates immediately so the counter never feels late.
      if (workout.reps !== lastReps) { lastReps = workout.reps; setReps(workout.reps); }
      if (workout.status !== lastTrack) { lastTrack = workout.status; setTrackStatus(workout.status); }
      if (now - lastUi < UI_UPDATE_MS) return;
      lastUi = now;
      setCurrentAngle(angle);
      if (!sameStatus(feedback, lastStatus)) { lastStatus = feedback; setFormStatus(feedback); }
      setHoldSeconds(workout.holdSeconds);
      setActiveSeconds(workout.activeSeconds);
      const info = visionRef.current ? visionRef.current.info : null;
      setPerf({ fps, inferenceMs: info ? Math.round(info.avgInferenceMs) : 0 });
    };

    const processFrame = (now) => {
      const vision = visionRef.current;
      if (!vision) return;
      const out = vision.detect(video, now);

      fpsFrames += 1;
      if (now - fpsSince >= 1000) {
        fps = Math.round((fpsFrames * 1000) / (now - fpsSince));
        fpsFrames = 0;
        fpsSince = now;
      }
      const ctx = showSkeletonRef.current ? prepareCanvas(canvasRef.current, video.videoWidth, video.videoHeight) : null;

      if (exercise.type === 'detect') {
        const hands = out ? out.hands : [];
        if (ctx) drawHands(ctx, hands);
        pushUi(now, hands.length, exercise.formCorrection(hands.length));
        return;
      }

      if (!out || !out.landmarks || !signalConfig) {
        workout.pause();
        placement.reset();
        workout.update({ now, lanes: { main: { progress: 0, measured: false, quality: 0 } } });
        progressRef.current = null;
        record(now, null, null);
        say('Step into the frame so I can see you', 'idle', now);
        pushUi(now, 0, { message: 'Position yourself in frame', color: 'yellow' });
        return;
      }

      const pose = {
        image: out.landmarks,
        world: out.worldLandmarks,
        aspect: video.videoWidth / video.videoHeight
      };
      const sig = measureSignals(signalConfig, pose, { state: signalStateRef.current, now });
      const measured = Object.values(sig.lanes).some((l) => l.measured) && sig.displayAngle != null;
      const angle = measured ? Math.round(sig.displayAngle) : 0;
      let feedback = null;
      if (!measured) {
        feedback = sig.missing
          ? { message: `Can't see your ${sig.missing} — step back`, color: 'yellow' }
          : { message: 'Align joints with camera', color: 'yellow' };
      } else if (sig.posture === false) {
        feedback = {
          message: signalConfig.postureHint || (exerciseId === 'plank' ? 'Get into a plank — body level' : 'Get into position — body level'),
          color: 'yellow'
        };
      } else if (isHold) {
        // A hold's form decides whether the time counts, so it comes first.
        const held = Object.values(sig.lanes).filter((l) => l.measured).map((l) => l.progress);
        feedback = formCoach.update({ pose, progress: held.length ? Math.max(...held) : null, now });
      }

      const res = workout.update({
        now,
        lanes: sig.lanes,
        angle: measured ? sig.displayAngle : undefined,
        goodForm: isGoodForm(feedback),
        posture: sig.posture
      });
      // Camera can't see what it needs while reps aren't counting: say how to fix it.
      const viewWarning = placement.update(now, pose, { counted: !!res.counted });
      // Rep exercises: phase cues follow the counter's clean progress.
      if (!feedback) {
        const cue = formCoach.update({ pose, progress: res.progress, now })
          || exercise.formCorrection(angle, {
            side: sig.side,
            jointAngle: (n1, n2, n3) => {
              const a = jointAngle(pose, n1, n2, n3);
              return a == null ? 0 : Math.round(a);
            }
          });
        feedback = viewWarning || cue;
      }
      progressRef.current = res.progress;
      record(now, res.progress, measured ? sig.displayAngle : null);

      if (res.counted) metrics.marks.push({ t: now, kind: 'rep', n: res.counted.n });
      if (res.rejected) metrics.marks.push({ t: now, kind: 'reject' });

      // What the coach says.
      if (res.status === 'setup' && !isHold) {
        if (!measured) say(sig.missing ? `I can't see your ${sig.missing}. Step back a little!` : 'Turn so I can see the moving joints', 'warn', now);
        else if (sig.posture === false) say('Get into the start position', 'warn', now);
        else if (viewWarning) say(viewWarning.message, 'warn', now);
        else say('Hold still in the start position…', 'idle', now);
      } else if (res.counted) {
        const n = res.counted.n;
        say(n % 5 === 0 ? `${n} reps! You're on fire!` : `${n}! ${PRAISE[n % PRAISE.length]}`, 'cheer', now, 1300);
      } else if (res.rejected && REJECT_LINES[res.rejected]) {
        // A rep the camera saw badly: blame the view, not the rep.
        say(placement.explainReject(workout.lastReject) || REJECT_LINES[res.rejected], 'warn', now, 2200);
      } else if (lastTrack === 'setup' && res.status === 'ready' && !isHold) {
        say('Your turn — go!', 'cheer', now, 1500);
      } else if (isHold && measured && isGoodForm(feedback) && feedback.color !== 'yellow' && sig.posture !== false) {
        say(`Hold it! ${Math.floor(workout.holdSeconds)}s`, 'cheer', now);
      } else {
        const warn = feedback.color === 'yellow' || feedback.color === 'red';
        say(feedback.message, warn ? 'warn' : 'idle', now);
      }

      if (ctx) drawPose(ctx, out.landmarks, signalConfig.cues[0].joints.map((j) => sidedName(sig.side, j)));
      pushUi(now, angle, feedback);
    };

    const onFrame = () => {
      if (stopped) return;
      // Only process frames the camera actually delivered (no duplicate work).
      if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        processFrame(performance.now());
      }
      handle = useFrameCallback ? video.requestVideoFrameCallback(onFrame) : requestAnimationFrame(onFrame);
    };
    handle = useFrameCallback ? video.requestVideoFrameCallback(onFrame) : requestAnimationFrame(onFrame);

    return () => {
      stopped = true;
      if (handle != null) {
        if (useFrameCallback) video.cancelVideoFrameCallback(handle);
        else cancelAnimationFrame(handle);
      }
      workout.pause();
    };
  }, [exercise, exerciseId, signalConfig, isHold, isCameraActive, engineStatus, metricsStore]);

  /* ------------------------------------------------------------------
   * Cloud fallback: send downscaled frames to the backend (old pipeline).
   * Only used when the browser can't run the on-device model.
   * ------------------------------------------------------------------ */
  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    // Keep the camera's real aspect ratio so angles aren't distorted.
    const width = CAPTURE_WIDTH;
    const height = Math.round((CAPTURE_WIDTH * video.videoHeight) / video.videoWidth);
    if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');
    const canvas = captureCanvasRef.current;
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(video, 0, 0, width, height);
    frameSizeRef.current = { width, height };
    return canvas.toDataURL('image/jpeg', 0.45);
  };

  const drawCloudPose = useCallback((keypoints) => {
    const { width, height } = frameSizeRef.current;
    const ctx = prepareCanvas(canvasRef.current, width, height);
    if (!ctx) return;
    const connections = [
      ['left_shoulder', 'right_shoulder'], ['left_shoulder', 'left_elbow'], ['left_elbow', 'left_wrist'],
      ['right_shoulder', 'right_elbow'], ['right_elbow', 'right_wrist'], ['left_shoulder', 'left_hip'],
      ['right_shoulder', 'right_hip'], ['left_hip', 'right_hip'], ['left_hip', 'left_knee'],
      ['left_knee', 'left_ankle'], ['right_hip', 'right_knee'], ['right_knee', 'right_ankle']
    ];
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 2;
    connections.forEach(([p1Name, p2Name]) => {
      const p1 = keypoints.find(k => k.name === p1Name);
      const p2 = keypoints.find(k => k.name === p2Name);
      if (p1 && p2 && p1.score > 0.3 && p2.score > 0.3) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    });
    ctx.fillStyle = '#FFFFFF';
    keypoints.forEach(kp => {
      if (kp.score > 0.3) {
        ctx.beginPath();
        ctx.arc(kp.x, kp.y, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
  }, []);

  useEffect(() => {
    if (!exercise || !isCameraActive || engineStatus !== 'cloud') return undefined;
    // The server measures one joint angle; band spreads, twists and foot
    // movements need the on-device model (the status line says so).
    if (exercise.cloud === false) return undefined;
    let active = true;
    const workout = trackerRef.current;

    const runCloudLoop = async () => {
      if (!active) return;
      const frame = captureFrame();
      if (frame) {
        try {
          const token = localStorage.getItem('token');
          const res = await fetch(`${API_BASE_URL}/api/ai/exercises/${exerciseId}/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ image: frame })
          });
          if (res.ok && active) {
            const data = await res.json();
            if (exercise.type === 'detect') {
              setCurrentAngle(data.count);
              setFormStatus(data.feedback);
              if (showSkeletonRef.current) {
                const { width, height } = frameSizeRef.current;
                const ctx = prepareCanvas(canvasRef.current, width, height);
                drawHands(ctx, data.hands || []);
              }
            } else if (data.success && data.keypoints) {
              setCurrentAngle(data.angle);
              setFormStatus(data.feedback);
              const now = performance.now();
              const res = workout.update({
                angle: data.angle,
                measured: data.measured !== false,
                goodForm: isGoodForm(data.feedback),
                now
              });
              progressRef.current = res.progress;
              metricsStore.samples.push({ t: now, p: res.progress, a: data.angle || null });
              if (res.counted) metricsStore.marks.push({ t: now, kind: 'rep', n: res.counted.n });
              const m = metricsStore;
              while (m.samples.length && m.samples[0].t < now - METRIC_HISTORY_MS) m.samples.shift();
              while (m.marks.length && m.marks[0].t < now - METRIC_HISTORY_MS) m.marks.shift();
              setTrackStatus(res.status);
              setReps(workout.reps);
              setHoldSeconds(workout.holdSeconds);
              if (showSkeletonRef.current) drawCloudPose(data.keypoints);
            } else {
              workout.pause(); // nobody in frame — don't credit hold time
              setFormStatus(data.feedback || { message: 'Position yourself in frame', color: 'yellow' });
            }
          }
        } catch (err) {
          console.error('Cloud analysis error:', err);
        }
      }
      if (active) requestAnimationFrame(runCloudLoop);
    };
    requestAnimationFrame(runCloudLoop);

    return () => {
      active = false;
    };
  }, [exercise, exerciseId, isCameraActive, engineStatus, drawCloudPose, metricsStore]);

  // Clean up camera stream tracks ONLY on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const handleFinishWorkout = async () => {
    stopCamera();
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        navigate('/login');
        return;
      }

      // reps (seconds for holds), deepest angle reached, avg seconds per rep
      const { reps: savedReps, maxDepthAngle, avgSpeed } = trackerRef.current.summary();
      const res = await fetch(`${API_BASE_URL}/api/workouts/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ exerciseId, exerciseName: planName || undefined, reps: savedReps, maxDepthAngle, avgSpeed })
      });

      if (!res.ok) console.error('Failed to save workout session');
      navigate('/dashboard');
    } catch (err) {
      console.error('Error saving session:', err);
      navigate('/dashboard');
    }
  };

  if (!exercise) return null;

  const shownStatus = isCameraActive && engineStatus === 'loading'
    ? { message: 'Loading AI model…', color: '#00E5FF' }
    : isCameraActive && engineStatus === 'cloud' && exercise.cloud === false
      ? { message: 'This exercise needs on-device tracking — try Chrome or Edge', color: 'yellow' }
      : formStatus;

  // Mirror only the front camera (selfie view); the rear camera shows the scene as-is.
  const mirror = facing === 'user' ? 'scaleX(-1)' : 'none';

  const engineLabel = engineStatus === 'ready' && engineInfo
    ? `On-device · ${engineInfo.delegate}${engineInfo.model === 'hand' ? '' : ` · ${engineInfo.model} model`}`
    : engineStatus === 'cloud'
      ? 'Cloud analysis'
      : 'Loading AI model…';

  return (
    // h-dvh: on phones, 100vh is taller than the visible area when the browser
    // toolbar is showing, which would push the stats panel off-screen.
    <div className="relative w-full h-dvh bg-black overflow-hidden flex justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{ transform: mirror }}
        className={`absolute inset-0 w-full h-full object-cover opacity-80 ${!isCameraActive ? 'hidden' : ''}`}
      />

      {!isCameraActive && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d0d0d] p-4 text-center z-0">
          <div className="w-24 h-24 rounded-full bg-accent/5 flex items-center justify-center mb-6 border border-accent/20">
            <Video size={48} className="text-accent animate-pulse" />
          </div>
          <h3 className="text-2xl font-bold mb-2">Camera Access Required</h3>
          <p className="text-gray-400 max-w-sm mb-8">
            Start the camera for real-time pose tracking. Tracking runs on your device — your video never leaves it.
          </p>
          <button
            onClick={() => startCamera()}
            className="px-8 py-4 bg-accent text-black font-black rounded-2xl glow-accent-hover hover:scale-105 transition-all text-lg shadow-[0_0_20px_rgba(0,229,255,0.3)]"
          >
            Start Camera
          </button>
          <p className="text-xs text-gray-500 mt-4">{engineLabel}</p>
        </div>
      )}

      <canvas
        ref={canvasRef}
        width={CAPTURE_WIDTH}
        height={240}
        style={{ transform: mirror }}
        className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${(!showSkeleton || !isCameraActive) && 'hidden'}`}
      />

      <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center bg-linear-to-b from-black/80 to-transparent z-10">
        <button
          onClick={() => {
            stopCamera();
            navigate('/exercises');
          }}
          className="p-2 bg-gray-900/60 rounded-full text-white backdrop-blur-md"
        >
          <X size={24} />
        </button>
        <h2 className="text-lg sm:text-xl font-bold tracking-wider truncate px-2">{title}</h2>

        <div className="flex gap-1.5 sm:gap-2">
          {isCameraActive && (
            <>
              <button
                onClick={switchCamera}
                className="p-2 bg-gray-900/60 rounded-full text-white backdrop-blur-md"
                title="Switch front / rear camera"
                aria-label="Switch front or rear camera"
              >
                <SwitchCamera size={24} />
              </button>
              {hasCoach && (
                <button
                  onClick={() => setShowCoach(!showCoach)}
                  className={`p-2 rounded-full backdrop-blur-md transition-colors ${showCoach ? 'bg-accent/80 text-black' : 'bg-gray-900/60 text-white'}`}
                  title="Show / hide Bones, the coach"
                  aria-label="Show or hide the skeleton coach"
                >
                  <Bone size={24} />
                </button>
              )}
              {!isHands && (
                <button
                  onClick={() => setShowGraphs(!showGraphs)}
                  className={`p-2 rounded-full backdrop-blur-md transition-colors ${showGraphs ? 'bg-accent/80 text-black' : 'bg-gray-900/60 text-white'}`}
                  title="Show / hide live graphs"
                  aria-label="Show or hide live graphs"
                >
                  <Activity size={24} />
                </button>
              )}
              <button
                onClick={() => setShowSkeleton(!showSkeleton)}
                className={`p-2 rounded-full backdrop-blur-md transition-colors ${showSkeleton ? 'bg-accent/80 text-black' : 'bg-gray-900/60 text-white'}`}
                title="Toggle Skeleton Overlay"
              >
                <Camera size={24} />
              </button>
              <button
                onClick={stopCamera}
                className="p-2 bg-red-600/80 rounded-full text-white backdrop-blur-md hover:bg-red-700 transition-colors"
                title="Turn Camera Off"
              >
                <VideoOff size={24} />
              </button>
            </>
          )}
        </div>
      </div>

      {isCameraActive && (
        // Own row under the top bar so it never squeezes the title on a phone.
        <p
          className="absolute top-[4.5rem] left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-gray-300 bg-black/50 px-2 py-0.5 rounded-full tabular-nums"
          title="Where pose tracking runs and how fast"
        >
          {engineStatus === 'cloud' ? <Cloud size={12} /> : <Cpu size={12} />}
          {engineLabel}
          {engineStatus === 'ready' && perf.fps > 0 && ` · ${perf.inferenceMs} ms · ${perf.fps} fps`}
        </p>
      )}

      {(() => {
        const coach = hasCoach && showCoach ? (
          <SkeletonCoach
            exerciseId={exerciseId}
            mode={isCameraActive && trackStatus === 'ready' ? 'follow' : 'demo'}
            progressRef={progressRef}
            speech={isCameraActive ? coachSpeech : null}
            className={isWide ? 'w-56 shrink-0' : 'w-[7.25rem] shrink-0'}
          />
        ) : null;
        const graphs = isCameraActive && showGraphs && !isHands ? (
          <LiveMetrics
            store={metricsStore}
            getReps={getReps}
            isHold={isHold}
            minAmp={signalConfig?.minAmp ?? 0.45}
            compact={!isWide}
            className={isWide ? 'w-full' : 'flex-1 min-w-0'}
          />
        ) : null;
        const stats = isCameraActive ? (
          <div className="pointer-events-auto bg-black/75 backdrop-blur-md border border-gray-800 p-3 sm:p-4 rounded-2xl flex flex-col gap-2.5 sm:gap-3">
            <div className="flex gap-2">
              {isHold ? (
                <div className="flex-1 text-center p-2 bg-gray-900/50 rounded-xl border border-gray-800">
                  <p className="text-gray-400 text-xs font-semibold mb-0.5">HOLD</p>
                  <p className="text-3xl font-black text-white">{Math.floor(holdSeconds)}<span className="text-lg">s</span></p>
                </div>
              ) : !isHands ? (
                <div className="flex-1 text-center p-2 bg-gray-900/50 rounded-xl border border-gray-800">
                  <p className="text-gray-400 text-xs font-semibold mb-0.5">REPS</p>
                  <p key={reps} className={`text-3xl font-black text-white tabular-nums ${reps > 0 ? 'rep-pop' : ''}`}>{reps}</p>
                </div>
              ) : null}
              {isTimed ? (
                <div className="flex-1 text-center p-2 bg-gray-900/50 rounded-xl border border-gray-800" title="Time spent moving (short pauses included)">
                  <p className="text-gray-400 text-xs font-semibold mb-0.5">ACTIVE</p>
                  <p className="text-3xl font-black text-accent tabular-nums">{clock(activeSeconds)}</p>
                </div>
              ) : (
                <div className="flex-1 text-center p-2 bg-gray-900/50 rounded-xl border border-gray-800">
                  <p className="text-gray-400 text-xs font-semibold mb-0.5">{isHands ? 'HANDS' : 'ANGLE'}</p>
                  <p className="text-3xl font-black text-accent tabular-nums">{currentAngle}{isHands ? '' : '°'}</p>
                </div>
              )}
            </div>

            <div className="p-2 sm:p-2.5 rounded-xl text-center font-bold text-sm border shadow-inner" style={{ backgroundColor: `${shownStatus.color}15`, color: shownStatus.color, borderColor: `${shownStatus.color}40` }}>
              {!isHands && !isHold && trackStatus === 'setup' && formStatus.color !== 'yellow' && engineStatus !== 'loading'
                ? 'Hold still in the start position…'
                : shownStatus.message}
            </div>

            <button
              onClick={handleFinishWorkout}
              className="w-full py-2.5 bg-accent hover:bg-accent/90 text-black font-extrabold rounded-xl transition-all text-sm text-center shadow-lg shadow-accent/10 hover:scale-[1.02]"
            >
              Finish & Save Session
            </button>
          </div>
        ) : null;

        if (!coach && !graphs && !stats) return null;
        // Desktop: coach bottom-left, graphs + stats stacked bottom-right.
        // Phone: coach and graphs side by side above the full-width stats.
        return isWide ? (
          <div className="absolute inset-x-0 bottom-0 z-10 p-6 flex items-end justify-between gap-4 pointer-events-none">
            <div>{coach}</div>
            <div className="w-80 flex flex-col gap-3">
              {graphs}
              {stats}
            </div>
          </div>
        ) : (
          <div className="absolute inset-x-0 bottom-0 z-10 p-3 flex flex-col gap-2 pointer-events-none">
            {(coach || graphs) && (
              <div className="flex items-end gap-2">
                {coach}
                {graphs}
              </div>
            )}
            {stats}
          </div>
        );
      })()}
    </div>
  );
}
