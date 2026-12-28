import { useEffect, useRef, useState } from 'react';
import { solvePose, COACH_STEPS, hasCoachPose, FLOOR_Y } from './coachRig';

// "Bones" — a little skeleton coach in the corner of the workout screen.
//   demo   : performs the exercise on a loop and talks the user through it
//   follow : moves WITH the user (driven by their live rep progress) and
//            reacts to reps, half reps and form cues
// One requestAnimationFrame loop writes SVG attributes directly, so the coach
// never re-renders React (and never slows the tracking loop).

const BONE_COLOR = '#EAF6F8';
const EYE = { idle: '#00E5FF', cheer: '#22E58A', warn: '#FFB020' };
const DEMO_REP_S = 2.6;
const KIT_FILL = '#1A2130';
const KIT_LINE = '#5B6472';
const BAND_JOINT = { hands: 'wrist', knees: 'knee', ankles: 'ankle' };

const LIMB_BONES = [
  ['shoulder', 'elbow'], ['elbow', 'wrist'],
  ['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'toe']
];
const JOINTS = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'];

// Demo motion: hold at the top, smooth down, short pause, smooth up.
function demoProgress(sec) {
  const ph = (sec % DEMO_REP_S) / DEMO_REP_S;
  if (ph < 0.18) return 0;
  if (ph < 0.5) return (1 - Math.cos(((ph - 0.18) / 0.32) * Math.PI)) / 2;
  if (ph < 0.6) return 1;
  return (1 + Math.cos(((ph - 0.6) / 0.4) * Math.PI)) / 2;
}

const setLine = (el, a, b) => {
  if (!el || !a || !b) return;
  el.setAttribute('x1', a.x.toFixed(1));
  el.setAttribute('y1', a.y.toFixed(1));
  el.setAttribute('x2', b.x.toFixed(1));
  el.setAttribute('y2', b.y.toFixed(1));
};
const setDot = (el, p) => {
  if (!el || !p) return;
  el.setAttribute('cx', p.x.toFixed(1));
  el.setAttribute('cy', p.y.toFixed(1));
};
const f1 = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
// point on the (possibly bowed) spine: quadratic from pelvis to neck
const spineAt = (a, c, b, f) => ({
  x: (1 - f) * (1 - f) * a.x + 2 * (1 - f) * f * c.x + f * f * b.x,
  y: (1 - f) * (1 - f) * a.y + 2 * (1 - f) * f * c.y + f * f * b.y
});

/** Static equipment behind Bones (benches, boxes, walls, bars, mats). */
function Scenery({ items }) {
  return items.map((it, i) => {
    const [kind, ...v] = it;
    if (kind === 'rect') return <rect key={i} x={v[0]} y={v[1]} width={v[2]} height={v[3]} rx={1.5} fill={KIT_FILL} stroke={KIT_LINE} strokeWidth={1.2} />;
    if (kind === 'mat') return <rect key={i} x={v[0]} y={v[1]} width={v[2]} height={v[3]} rx={6} fill="#00E5FF" fillOpacity={0.06} stroke="#00E5FF" strokeOpacity={0.25} strokeWidth={1} />;
    if (kind === 'line') return <line key={i} x1={v[0]} y1={v[1]} x2={v[2]} y2={v[3]} stroke={KIT_LINE} strokeWidth={v[4] || 3} strokeLinecap="round" />;
    if (kind === 'dot') return <circle key={i} cx={v[0]} cy={v[1]} r={v[2]} fill={KIT_LINE} />;
    return null;
  });
}

export default function SkeletonCoach({ exerciseId, mode = 'demo', progressRef, speech, className = '' }) {
  // SVG elements the animation loop writes to (a plain object, filled by callback refs).
  const [els] = useState(() => ({}));
  const r = (key) => (el) => { els[key] = el; };
  const [step, setStep] = useState(0);
  const modeRef = useRef(mode);
  const speechRef = useRef(speech);
  const talkUntil = useRef(0);
  const shown = useRef(0);
  const steps = COACH_STEPS[exerciseId] || [];

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => {
    speechRef.current = speech;
    talkUntil.current = performance.now() + 900;
  }, [speech]);
  useEffect(() => { talkUntil.current = performance.now() + 900; }, [step]);

  useEffect(() => {
    if (!hasCoachPose(exerciseId)) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const kit = solvePose(exerciseId, 0);
    let raf = 0;
    let lastStep = -1;
    let t0 = null;

    const frame = (now) => {
      if (t0 == null) t0 = now;
      const sec = (now - t0) / 1000;
      const el = els;
      let target;
      if (modeRef.current === 'demo') {
        target = reduced ? 0.5 : demoProgress(sec);
        const s = Math.floor(sec / DEMO_REP_S) % Math.max(1, steps.length);
        if (s !== lastStep) { lastStep = s; setStep(s); }
      } else {
        const live = progressRef?.current;
        target = live == null ? shown.current : Math.max(-0.05, Math.min(1.1, live));
      }
      // Holds breathe in the good position (a carry walks) rather than mirror
      // the live hold progress, whose good end differs per exercise.
      if (kit.hold) target = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(sec * (kit.walk ? 5.5 : 1.6));
      shown.current += (target - shown.current) * (modeRef.current === 'demo' ? 1 : 0.45);

      const pose = solvePose(exerciseId, shown.current);
      if (pose) {
        const mood = speechRef.current?.mood || 'idle';
        const bob = reduced ? 0 : (mood === 'cheer' && now < talkUntil.current ? -Math.abs(Math.sin(sec * 9)) * 3 : Math.sin(sec * 2) * 0.6);
        el.root?.setAttribute('transform', `translate(0 ${bob.toFixed(2)})`);

        for (const side of ['near', 'far']) {
          const limb = pose[side];
          LIMB_BONES.forEach(([a, b]) => setLine(el[`${side}-${a}-${b}`], limb[a], limb[b]));
          JOINTS.forEach((j) => setDot(el[`${side}-j-${j}`], limb[j]));
          if (pose.view === 'front') setLine(el[`${side}-clav`], pose.neck, limb.shoulder);
          if (pose.view === 'front') setLine(el[`${side}-pelv`], pose.pelvis, limb.hip);
          // props in the hands
          const w = limb.wrist;
          const fdx = limb.wrist.x - limb.elbow.x;
          const fdy = limb.wrist.y - limb.elbow.y;
          const ang = (Math.atan2(fdy, fdx) * 180) / Math.PI;
          el[`${side}-prop`]?.setAttribute('transform', `translate(${w.x.toFixed(1)} ${w.y.toFixed(1)}) rotate(${ang.toFixed(1)})`);
        }
        const ctrl = pose.spineCtrl || { x: (pose.pelvis.x + pose.neck.x) / 2, y: (pose.pelvis.y + pose.neck.y) / 2 };
        el.spine?.setAttribute('d', `M${f1(pose.pelvis)} Q${f1(ctrl)} ${f1(pose.neck)}`);
        // cables to the hands, a band between two limbs, a leg-press plate
        pose.anchors?.forEach((a, i) => {
          const side = i ? 'far' : 'near';
          if (a) setLine(el[`${side}-cable`], { x: a[0], y: a[1] }, pose[side].wrist);
        });
        if (pose.band) setLine(el.band, pose.near[BAND_JOINT[pose.band]], pose.far[BAND_JOINT[pose.band]]);
        if (pose.footPlate) {
          const { hip, toe } = pose.near;
          const dx = toe.x - hip.x;
          const dy = toe.y - hip.y;
          const n = Math.hypot(dx, dy) || 1;
          const off = { x: (-dy / n) * 15, y: (dx / n) * 15 };
          setLine(el.plate, { x: toe.x + off.x, y: toe.y + off.y }, { x: toe.x - off.x, y: toe.y - off.y });
        }
        // ribs: three short bones off the upper spine
        const sx = pose.neck.x - pose.pelvis.x;
        const sy = pose.neck.y - pose.pelvis.y;
        const len = Math.hypot(sx, sy) || 1;
        const ux = sx / len;
        const uy = sy / len;
        [0.55, 0.7, 0.85].forEach((f, i) => {
          const c = spineAt(pose.pelvis, ctrl, pose.neck, f);
          const half = pose.view === 'front' ? 11 - i : 0;
          // perpendicular (forward) direction for side view
          const px = uy;
          const py = -ux;
          const fwd = pose.view === 'front' ? 0 : 9 - i;
          const a = pose.view === 'front' ? { x: c.x - half, y: c.y } : c;
          const b = pose.view === 'front' ? { x: c.x + half, y: c.y } : { x: c.x + px * fwd, y: c.y + py * fwd + 2 };
          setLine(el[`rib${i}`], a, b);
        });
        setDot(el.pelvis, pose.pelvis);

        // skull
        const talking = now < talkUntil.current;
        el.head?.setAttribute('transform', `translate(${pose.head.x.toFixed(1)} ${pose.head.y.toFixed(1)}) rotate(${pose.head.angle.toFixed(1)})`);
        el.jaw?.setAttribute('transform', `translate(0 ${talking ? (1.2 + 1.8 * Math.abs(Math.sin(sec * 18))).toFixed(2) : 0})`);
        const blink = !reduced && (sec % 3.7) < 0.12 ? 0.15 : 1;
        const eyeCol = EYE[mood] || EYE.idle;
        for (const k of ['eyeL', 'eyeR']) {
          el[k]?.setAttribute('fill', eyeCol);
          el[k]?.setAttribute('transform', `scale(1 ${blink})`);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [exerciseId, progressRef, steps.length, els]);

  if (!hasCoachPose(exerciseId)) return null;
  const kit = solvePose(exerciseId, 0);
  const { view, prop } = kit;
  const faceOn = kit.face === 'front';

  const text = mode === 'demo'
    ? (speech?.text ? speech.text : steps[step])
    : speech?.text || 'Your turn!';
  const mood = speech?.mood || 'idle';
  const bubbleColor = mood === 'cheer' ? '#22E58A' : mood === 'warn' ? '#FFB020' : '#00E5FF';

  const limbEls = (side) => (
    <g opacity={side === 'far' ? 0.42 : 1}>
      {view === 'front' && <line ref={r(`${side}-clav`)} />}
      {view === 'front' && <line ref={r(`${side}-pelv`)} />}
      {LIMB_BONES.map(([a, b]) => (
        <line key={`${a}-${b}`} ref={r(`${side}-${a}-${b}`)} />
      ))}
      {JOINTS.map((j) => (
        <circle key={j} ref={r(`${side}-j-${j}`)} r={2.6} fill={BONE_COLOR} stroke="none" />
      ))}
      {prop === 'dumbbell' && (
        <g ref={r(`${side}-prop`)}>
          <rect x={-1} y={-1.6} width={4} height={3.2} fill="#9AA4B2" stroke="none" />
          <rect x={1.5} y={-6} width={3} height={12} rx={1} fill="#5B6472" stroke="none" />
        </g>
      )}
      {prop === 'barbell' && side === 'near' && (
        <g ref={r(`${side}-prop`)}>
          <circle r={11} fill="#2A2F3A" stroke="#5B6472" strokeWidth={2} />
          <circle r={2} fill="#9AA4B2" stroke="none" />
        </g>
      )}
      {prop === 'handle' && (
        <g ref={r(`${side}-prop`)}>
          <circle r={3.2} fill="#9AA4B2" stroke="none" />
        </g>
      )}
      {prop === 'wheel' && side === 'near' && (
        <g ref={r(`${side}-prop`)}>
          <circle r={6} fill="#2A2F3A" stroke="#5B6472" strokeWidth={2} />
          <circle r={1.8} fill="#9AA4B2" stroke="none" />
        </g>
      )}
    </g>
  );

  const head = (
    <g ref={r('head')}>
      <circle r={12.5} fill={BONE_COLOR} stroke="none" />
      {faceOn ? (
        <>
          <ellipse cx={-4.6} cy={-0.5} rx={3.6} ry={4.2} fill="#0B0F17" stroke="none" />
          <ellipse cx={4.6} cy={-0.5} rx={3.6} ry={4.2} fill="#0B0F17" stroke="none" />
          <g transform="translate(-4.6 -0.5)"><circle ref={r('eyeL')} r={1.9} stroke="none" /></g>
          <g transform="translate(4.6 -0.5)"><circle ref={r('eyeR')} r={1.9} stroke="none" /></g>
          <path d="M0 4.2 l-1.4 2.2 h2.8 z" fill="#0B0F17" stroke="none" />
        </>
      ) : (
        <>
          <ellipse cx={5.2} cy={-1} rx={3.6} ry={4.2} fill="#0B0F17" stroke="none" />
          <g transform="translate(5.6 -1)"><circle ref={r('eyeL')} r={1.9} stroke="none" /></g>
          <circle ref={r('eyeR')} r={0} stroke="none" />
          <path d="M10.5 4 l1.5 2.4 h-2.6 z" fill="#0B0F17" stroke="none" />
        </>
      )}
      <g ref={r('jaw')}>
        <rect x={faceOn ? -6.5 : -2} y={8.5} width={faceOn ? 13 : 12} height={6} rx={2.4} fill={BONE_COLOR} stroke="none" />
        <path
          d={faceOn ? 'M-4 10.5 v2.5 M-1.3 10.5 v2.5 M1.3 10.5 v2.5 M4 10.5 v2.5' : 'M2 10.5 v2.5 M5 10.5 v2.5 M8 10.5 v2.5'}
          stroke="#0B0F17" strokeWidth={0.9}
        />
      </g>
    </g>
  );

  return (
    <div className={`pointer-events-none select-none ${className}`} aria-live="polite">
      <div
        className="relative mb-2 rounded-2xl rounded-bl-sm px-3 py-2 text-[12px] sm:text-[13px] font-bold leading-snug text-white bg-black/75 backdrop-blur-md border shadow-lg"
        style={{ borderColor: `${bubbleColor}66`, boxShadow: `0 0 18px ${bubbleColor}22` }}
      >
        {mode === 'demo' && !speech?.text && steps.length > 0 && (
          <span className="mr-1.5 text-[10px] font-black tabular-nums" style={{ color: bubbleColor }}>
            {step + 1}/{steps.length}
          </span>
        )}
        {text}
      </div>
      <div className="rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 overflow-hidden">
        <svg viewBox="-4 -16 168 182" className="block w-full h-auto" aria-hidden="true">
          <defs>
            <filter id="bones-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="1.6" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <radialGradient id="bones-floor" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#00E5FF" stopOpacity="0" />
            </radialGradient>
          </defs>
          {kit.scenery && <Scenery items={kit.scenery} />}
          {prop === 'bar' && <line x1={30} y1={16} x2={140} y2={16} stroke="#5B6472" strokeWidth={4} strokeLinecap="round" />}
          {kit.floor && (
            <>
              <ellipse cx={80} cy={FLOOR_Y + 2} rx={70} ry={6} fill="url(#bones-floor)" />
              <line x1={4} y1={FLOOR_Y + 1.5} x2={156} y2={FLOOR_Y + 1.5} stroke="#00E5FF" strokeOpacity={0.35} strokeWidth={1} />
            </>
          )}
          {kit.anchors?.map((a, i) => a && (
            <g key={i}>
              <line ref={r(`${i ? 'far' : 'near'}-cable`)} stroke="#9AA4B2" strokeOpacity={0.75} strokeWidth={1.1} />
              <circle cx={a[0]} cy={a[1]} r={3} fill={KIT_LINE} />
            </g>
          ))}
          <g ref={r('root')} stroke={BONE_COLOR} strokeWidth={4.2} strokeLinecap="round" fill="none" filter="url(#bones-glow)">
            {limbEls('far')}
            <path ref={r('spine')} strokeWidth={3.6} strokeDasharray="3.2 1.6" />
            <g strokeWidth={2}>
              <line ref={r('rib0')} />
              <line ref={r('rib1')} />
              <line ref={r('rib2')} />
            </g>
            <circle ref={r('pelvis')} r={4.2} fill={BONE_COLOR} stroke="none" />
            {kit.footPlate && <line ref={r('plate')} stroke="#9AA4B2" strokeWidth={4} />}
            {kit.headBehind && head}
            {limbEls('near')}
            {kit.band && <line ref={r('band')} stroke="#FFB020" strokeWidth={2} />}
            {!kit.headBehind && head}
          </g>
        </svg>
        <p className="px-2.5 pb-2 -mt-1 text-[9px] sm:text-[10px] font-black tracking-[0.14em] sm:tracking-[0.18em] text-accent/80 whitespace-nowrap truncate">
          <span className="hidden sm:inline">BONES · </span>{mode === 'demo' ? 'WATCH ME' : 'WITH YOU'}
        </p>
      </div>
    </div>
  );
}
