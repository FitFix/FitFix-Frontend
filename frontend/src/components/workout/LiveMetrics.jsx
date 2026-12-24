import { useEffect, useRef, useState } from 'react';

// Real-time workout graphs, drawn on <canvas> from data the tracking loop
// pushes into `store` (a plain mutable object), so the charts update every
// frame without re-rendering React or slowing tracking down.
//
//   store.samples : [{ t, p, a }]   t ms, p = rep progress (0 top .. 1 full depth), a = angle (deg)
//   store.marks   : [{ t, kind: 'rep' | 'reject', n? }]
//   getReps()     : counted reps [{ n, amp, start, end, downMs, upMs }]
//
// Reps:  live depth trace (with the rep-depth line and rep markers),
//        per-rep range-of-motion bars coloured by tempo, and summary stats.
// Holds: live body-line angle with the good-form band, and steadiness.

const WINDOW_MS = 10000;
const CYAN = '#00E5FF';
const GREEN = '#22E58A';
const AMBER = '#FFB020';
const GRID = 'rgba(255,255,255,0.08)';
const LABEL = 'rgba(255,255,255,0.45)';

function fitCanvas(canvas) {
  if (!canvas) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

const tempoColor = (ms) => (ms < 900 ? AMBER : ms > 6000 ? AMBER : GREEN);

function drawTrace(canvas, store, now, { isHold, minAmp }) {
  const c = fitCanvas(canvas);
  if (!c) return;
  const { ctx, w, h } = c;
  const pad = { l: 26, r: 6, t: 6, b: 4 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const t0 = now - WINDOW_MS;
  const X = (t) => pad.l + ((t - t0) / WINDOW_MS) * iw;

  // y scale: reps -> progress -0.1..1.25; holds -> angle 130..185
  const [lo, hi] = isHold ? [130, 185] : [-0.1, 1.25];
  const Y = (v) => pad.t + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * ih;
  const value = (s) => (isHold ? s.a : s.p);

  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;

  // guides
  if (isHold) {
    ctx.fillStyle = 'rgba(34,229,138,0.10)';
    ctx.fillRect(pad.l, Y(185), iw, Y(165) - Y(185));
    for (const v of [140, 165, 180]) {
      ctx.strokeStyle = GRID;
      ctx.beginPath(); ctx.moveTo(pad.l, Y(v)); ctx.lineTo(w - pad.r, Y(v)); ctx.stroke();
      ctx.fillStyle = LABEL; ctx.fillText(`${v}°`, 2, Y(v));
    }
  } else {
    for (const [v, label] of [[0, 'top'], [1, '100%']]) {
      ctx.strokeStyle = GRID;
      ctx.beginPath(); ctx.moveTo(pad.l, Y(v)); ctx.lineTo(w - pad.r, Y(v)); ctx.stroke();
      ctx.fillStyle = LABEL; ctx.fillText(label, 2, Y(v));
    }
    // the depth a rep must reach
    ctx.strokeStyle = 'rgba(0,229,255,0.55)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(pad.l, Y(minAmp)); ctx.lineTo(w - pad.r, Y(minAmp)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(0,229,255,0.75)';
    ctx.fillText('rep', 2, Y(minAmp));
  }

  // trace (break the line where tracking was lost)
  const pts = store.samples.filter((s) => s.t >= t0 - 200);
  const grad = ctx.createLinearGradient(0, pad.t, 0, h);
  grad.addColorStop(0, 'rgba(0,229,255,0.35)');
  grad.addColorStop(1, 'rgba(0,229,255,0)');
  let seg = [];
  const flush = () => {
    if (seg.length > 1) {
      ctx.beginPath();
      seg.forEach((s, i) => (i ? ctx.lineTo(X(s.t), Y(value(s))) : ctx.moveTo(X(s.t), Y(value(s)))));
      ctx.lineTo(X(seg[seg.length - 1].t), h - pad.b);
      ctx.lineTo(X(seg[0].t), h - pad.b);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.beginPath();
      seg.forEach((s, i) => (i ? ctx.lineTo(X(s.t), Y(value(s))) : ctx.moveTo(X(s.t), Y(value(s)))));
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    seg = [];
  };
  let prevT = null;
  for (const s of pts) {
    const v = value(s);
    if (v == null || !Number.isFinite(v) || (prevT != null && s.t - prevT > 400)) flush();
    if (v != null && Number.isFinite(v)) seg.push(s);
    prevT = s.t;
  }
  flush();

  // live dot
  const last = pts[pts.length - 1];
  if (last && value(last) != null && now - last.t < 500) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(X(last.t), Y(value(last)), 3, 0, Math.PI * 2); ctx.fill();
  }

  // rep / reject markers
  ctx.textAlign = 'center';
  for (const m of store.marks) {
    if (m.t < t0) continue;
    const x = X(m.t);
    const col = m.kind === 'rep' ? GREEN : AMBER;
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.6;
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x, pad.t + 10); ctx.lineTo(x, h - pad.b); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = col;
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.fillText(m.kind === 'rep' ? `${m.n}` : '✕', x, pad.t + 4);
  }
  ctx.textAlign = 'left';
}

function drawBars(canvas, reps) {
  const c = fitCanvas(canvas);
  if (!c) return;
  const { ctx, w, h } = c;
  const shown = reps.slice(-14);
  const pad = { l: 26, r: 6, t: 4, b: 12 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = LABEL;
  ctx.fillText('ROM', 2, pad.t + ih / 2);
  if (!shown.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.textAlign = 'center';
    ctx.fillText('Bars appear as you complete reps', pad.l + iw / 2, pad.t + ih / 2);
    ctx.textAlign = 'left';
    return;
  }
  const slot = iw / 14;
  const bw = Math.max(4, slot * 0.62);
  const maxAmp = Math.max(1.1, ...shown.map((r) => r.amp));
  shown.forEach((r, i) => {
    const x = pad.l + i * slot + (slot - bw) / 2;
    const bh = Math.max(2, (r.amp / maxAmp) * ih);
    ctx.fillStyle = tempoColor(r.end - r.start);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, pad.t + ih - bh, bw, bh, 2);
    else ctx.rect(x, pad.t + ih - bh, bw, bh);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = LABEL;
    ctx.textAlign = 'center';
    ctx.fillText(`${r.n}`, x + bw / 2, h - 5);
    ctx.textAlign = 'left';
  });
}

function stdDev(arr) {
  if (arr.length < 2) return 0;
  const m = arr.reduce((s, v) => s + v, 0) / arr.length;
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
}

function computeStats(store, reps, now, isHold) {
  if (isHold) {
    const recent = store.samples.filter((s) => s.t >= now - 5000 && Number.isFinite(s.a)).map((s) => s.a);
    const last = recent[recent.length - 1];
    const sd = stdDev(recent);
    return [
      { label: 'Body line', value: last ? `${Math.round(last)}°` : '—' },
      { label: 'Wobble', value: recent.length > 5 ? `±${sd.toFixed(1)}°` : '—' },
      { label: 'Steady', value: recent.length > 5 ? `${Math.max(0, Math.round(100 - sd * 12))}%` : '—' }
    ];
  }
  const n = reps.length;
  const tempos = reps.map((r) => (r.end - r.start) / 1000);
  const avgTempo = n ? tempos.reduce((s, v) => s + v, 0) / n : null;
  const lastMin = reps.filter((r) => r.end >= now - 60000);
  const pace = lastMin.length >= 2
    ? Math.round(((lastMin.length - 1) / ((lastMin[lastMin.length - 1].end - lastMin[0].end) / 60000)) || 0)
    : null;
  const amps = reps.slice(-8).map((r) => r.amp);
  const mean = amps.length ? amps.reduce((s, v) => s + v, 0) / amps.length : 0;
  const consistency = amps.length >= 2 && mean > 0 ? Math.max(0, Math.round(100 - (stdDev(amps) / mean) * 100)) : null;
  const recent = store.samples.filter((s) => s.t >= now - 300 && Number.isFinite(s.a));
  const speed = recent.length >= 2
    ? Math.abs(recent[recent.length - 1].a - recent[0].a) / Math.max(0.05, (recent[recent.length - 1].t - recent[0].t) / 1000)
    : 0;
  return [
    { label: 'Tempo', value: avgTempo ? `${avgTempo.toFixed(1)}s` : '—' },
    { label: 'Pace', value: pace ? `${pace}/min` : '—' },
    { label: 'Consistency', value: consistency != null ? `${consistency}%` : '—' },
    { label: 'Speed', value: `${Math.round(speed)}°/s` }
  ];
}

export default function LiveMetrics({ store, getReps, isHold = false, minAmp = 0.45, compact = false, className = '' }) {
  const traceRef = useRef(null);
  const barsRef = useRef(null);
  const [stats, setStats] = useState(() => computeStats(store, [], 0, isHold));

  useEffect(() => {
    let raf = 0;
    let lastDraw = 0;
    let lastStats = 0;
    let lastBarsN = -1;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - lastDraw < 33) return; // ~30 fps is plenty for a chart
      lastDraw = now;
      drawTrace(traceRef.current, store, now, { isHold, minAmp });
      const reps = getReps ? getReps() : [];
      if (!isHold && !compact && (reps.length !== lastBarsN || now - lastStats > 1000)) {
        lastBarsN = reps.length;
        drawBars(barsRef.current, reps);
      }
      if (now - lastStats > 400) {
        lastStats = now;
        setStats((prev) => {
          const next = computeStats(store, reps, now, isHold);
          return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
        });
      }
    };
    raf = requestAnimationFrame(loop);
    // Redraw at the new size after a resize / orientation change.
    const onResize = () => { lastBarsN = -1; };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [store, getReps, isHold, minAmp, compact]);

  return (
    <div className={`bg-black/75 backdrop-blur-md border border-gray-800 rounded-2xl ${compact ? 'p-2' : 'p-3'} ${className}`}>
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[10px] font-black tracking-[0.16em] text-gray-400">
          {isHold ? 'BODY LINE · LIVE' : 'DEPTH · LIVE'}
        </p>
        <span className="flex items-center gap-1 text-[10px] font-bold text-red-400">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" /> LIVE
        </span>
      </div>
      <canvas ref={traceRef} className={`block w-full ${compact ? 'h-24' : 'h-24'}`} />
      {!isHold && !compact && (
        <>
          <p className="mt-2 mb-1 text-[10px] font-black tracking-[0.16em] text-gray-400">
            EACH REP · <span style={{ color: GREEN }}>good tempo</span> · <span style={{ color: AMBER }}>rushed</span>
          </p>
          <canvas ref={barsRef} className="block w-full h-12 sm:h-14" />
        </>
      )}
      <div className={`mt-2 grid gap-1.5 ${!compact && stats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {(compact ? stats.slice(0, 3) : stats).map((s) => (
          <div key={s.label} className="text-center rounded-lg bg-gray-900/60 border border-gray-800 py-1 min-w-0">
            <p className="text-[9px] font-semibold text-gray-500 uppercase tracking-wide truncate">{compact && s.label === 'Consistency' ? 'Consist.' : s.label}</p>
            <p className="text-sm font-black text-white tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

