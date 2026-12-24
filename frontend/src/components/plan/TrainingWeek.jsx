import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Dumbbell, Camera, ChevronDown, Timer, Flame, Footprints, CheckCircle2, AlertCircle, TrendingUp, Info } from 'lucide-react';
import { fmtRest, prescription, todayName, cap } from './planUi';

const MUSCLE_LABEL = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', calves: 'Calves', core: 'Core' };
const CAM_LABEL = { squat: 'squat', pushup: 'push-up', lunge: 'lunge', plank: 'plank', situp: 'sit-up', bicep_curl: 'bicep curl', shoulder_press: 'shoulder press', deadlift: 'deadlift', pullup: 'pull-up', lateral_raise: 'lateral raise' };
const KIND_CHIP = {
  strength: 'bg-accent/15 text-accent',
  cardio: 'bg-[#338ced]/20 text-[#9cc5f7]',
  mobility: 'bg-white/10 text-gray-300',
  rest: 'bg-white/5 text-gray-500'
};
const shortDay = (d) => d.slice(0, 3);
// Phone-width tab labels.
const SHORT_TYPE = { Upper: 'Up', Lower: 'Low', 'Full Body': 'Full', Intervals: 'Int', 'Long Cardio': 'Long', Mobility: 'Mob', Prenatal: 'Pre', Gentle: 'Easy', Cardio: 'Card' };

function Tile({ icon, label, value, sub, status }) {
  return (
    <div className="rounded-2xl bg-black/30 border border-white/5 p-4">
      <p className="text-[11px] uppercase tracking-wider text-gray-500 flex items-center gap-1.5">{icon}{label}</p>
      <p className="text-2xl font-black mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      {status && (
        <p className={`text-xs mt-1.5 flex items-center gap-1 ${status.ok ? 'text-accent' : 'text-[#FFC85C]'}`}>
          {status.ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}{status.text}
        </p>
      )}
    </div>
  );
}

// Weekly hard sets per muscle — a meter list (name · bar · figure) against the
// evidence-based target band, drawn as two dashed reference lines.
function VolumeMeters({ sets, target, light }) {
  const [hover, setHover] = React.useState(null);
  const rows = Object.keys(MUSCLE_LABEL).filter((m) => sets[m] != null);
  if (!rows.length || !target) return null;
  const [lo, hi] = target;
  const max = Math.max(hi * 1.25, ...rows.map((m) => sets[m]));
  const x = (v) => `calc(6.75rem + (100% - 10.5rem) * ${v / max})`; // name col 6rem + gap, figure col 3rem + gap
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <h4 className="text-sm font-bold text-gray-200">{light ? 'Sets' : 'Hard sets'} per muscle, per week</h4>
        <span className="text-xs text-gray-400">target {lo}–{hi} sets</span>
      </div>
      <div className="relative" role="list" aria-label={`Weekly sets per muscle; target ${lo} to ${hi}`}>
        {[lo, hi].map((v) => (
          <div key={v} aria-hidden className="absolute top-0 bottom-0 border-l-[1.5px] border-dashed border-[#9c9c9c]/70 pointer-events-none z-10" style={{ left: x(v) }}>
            <span className="absolute -top-0.5 left-1 text-[10px] text-gray-400 tabular-nums">{v}</span>
          </div>
        ))}
        <div className="pt-4 space-y-1.5">
          {rows.map((m) => {
            const v = sets[m];
            const state = v < lo ? 'below target' : v > hi ? 'above target' : 'in target range';
            return (
              <div key={m} role="listitem" tabIndex={0} onMouseEnter={() => setHover(m)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(m)} onBlur={() => setHover(null)}
                className="relative grid grid-cols-[6rem_1fr_3rem] items-center gap-3 py-1 rounded-md outline-none focus-visible:ring-1 focus-visible:ring-accent"
                aria-label={`${MUSCLE_LABEL[m]}: ${v} sets a week, ${state}`}>
                <span className="text-sm text-gray-300">{MUSCLE_LABEL[m]}</span>
                <div className="h-2.5 rounded-r bg-accent/10">
                  <div className="h-full bg-accent" style={{ width: `${(v / max) * 100}%`, borderRadius: '0 4px 4px 0' }} />
                </div>
                <span className="text-sm text-gray-200 text-right tabular-nums">{v}</span>
                {hover === m && (
                  <div className="absolute z-20 -top-8 rounded-lg bg-[#1d1d28] border border-white/10 px-2.5 py-1 text-xs text-gray-200 whitespace-nowrap shadow-lg" style={{ left: `min(${x(v)}, calc(100% - 12rem))` }}>
                    {MUSCLE_LABEL[m]} · {v} sets/week · {state}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-[11px] text-gray-500 mt-2">{light
        ? 'Sets stay easy (RPE 4–5) for now — volume and effort build up once you’re cleared and comfortable.'
        : 'A hard set is one taken close to failure (2–3 reps left). Aim to train each muscle twice a week.'}</p>
    </div>
  );
}

function CameraLink({ ex, navigate }) {
  if (!ex.cameraId) return null;
  const same = ex.cameraId === ex.exerciseId;
  return (
    <button type="button" onClick={() => navigate(`/workout/${ex.cameraId}`)}
      title={same ? 'Train with live rep counting and form correction' : `Uses the ${CAM_LABEL[ex.cameraId]} counter`}
      className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-accent/40 text-accent text-xs font-semibold hover:bg-accent/10 transition-colors">
      <Camera size={14} /> Track
    </button>
  );
}

function ExerciseItem({ ex, idx, navigate }) {
  const [open, setOpen] = React.useState(false);
  const cardio = ex.kind === 'cardio';
  const hasMore = ex.cues?.length || ex.alternatives?.length || ex.note || ex.detail;
  return (
    <li className={`rounded-xl border bg-black/20 ${ex.superset ? 'border-accent/25' : 'border-white/5'}`}>
      <div className="flex items-start gap-3 p-3">
        <span className="text-xs text-gray-500 tabular-nums w-5 pt-1 text-right shrink-0">{idx + 1}</span>
        <button type="button" onClick={() => hasMore && setOpen((o) => !o)} aria-expanded={open} className="flex-1 min-w-0 text-left">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-gray-100">{ex.name}</span>
            {ex.role === 'main' && <span className="text-[10px] uppercase tracking-wider bg-white/10 text-gray-300 px-1.5 py-0.5 rounded">Main lift</span>}
            {ex.superset && <span className="text-[10px] uppercase tracking-wider bg-accent/15 text-accent px-1.5 py-0.5 rounded">Superset</span>}
          </div>
          <div className="text-sm text-gray-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="text-white font-semibold">{prescription(ex)}</span>
            {!cardio && ex.restSec ? <span>rest {fmtRest(ex.restSec)}</span> : null}
            {ex.rpe && <span>RPE {ex.rpe}{ex.rir ? ` (${ex.rir} in reserve)` : ''}</span>}
            {ex.hr && <span>HR {ex.hr}</span>}
            {ex.calories ? <span>~{ex.calories} kcal</span> : null}
          </div>
        </button>
        <CameraLink ex={ex} navigate={navigate} />
        {hasMore ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Hide details' : 'Show details'} className="shrink-0 p-1 text-gray-500 hover:text-white">
            <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        ) : <span className="w-7" />}
      </div>
      {open && (
        <div className="px-3 pb-3 pl-11 text-sm space-y-2">
          {ex.detail && <p className="text-gray-300">{ex.detail}</p>}
          {ex.note && <p className="text-[#FFC85C] flex items-start gap-1.5"><Info size={14} className="mt-0.5 shrink-0" />{ex.note}</p>}
          {ex.cues?.length > 0 && (
            <ul className="list-disc pl-5 text-gray-300 space-y-0.5 marker:text-accent">{ex.cues.map((c) => <li key={c}>{c}</li>)}</ul>
          )}
          {ex.muscles?.length > 0 && <p className="text-xs text-gray-500">Works: {ex.muscles.map((m) => MUSCLE_LABEL[m] || m).join(', ')}</p>}
          {ex.alternatives?.length > 0 && (
            <p className="text-xs text-gray-400">Swap for: {ex.alternatives.map((a) => a.name).join(' · ')}</p>
          )}
        </div>
      )}
    </li>
  );
}

function DayDetail({ day, navigate }) {
  if (day.kind === 'rest') {
    return (
      <div className="rounded-2xl border border-white/5 bg-black/20 p-6 text-center">
        <p className="text-lg font-bold">Rest day</p>
        <p className="text-gray-400 mt-1">{day.focus}</p>
        <p className="text-xs text-gray-500 mt-3">Muscles grow and joints recover between sessions — sleep 7–9 hours and keep moving gently.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-4">
        <h3 className="text-xl font-bold">{day.day} — {day.type}{day.optional && <span className="text-xs font-semibold text-gray-400 ml-2">(optional)</span>}</h3>
        <span className="text-sm text-gray-400 flex items-center gap-1"><Timer size={14} /> {day.durationMin} min</span>
        {day.dayBurn ? <span className="text-sm text-gray-400 flex items-center gap-1"><Flame size={14} /> ~{day.dayBurn} kcal</span> : null}
        {day.intensity && <span className="text-sm text-gray-400">{cap(day.intensity)} effort</span>}
      </div>
      <p className="text-gray-400 text-sm mb-4">{day.focus}</p>

      {day.warmup?.length > 0 && (
        <div className="mb-4">
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-1.5">Warm-up · {day.warmupMin} min</p>
          <ul className="text-sm text-gray-300 grid sm:grid-cols-2 gap-x-6 gap-y-1 list-disc pl-5 marker:text-gray-600">{day.warmup.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      <p className="text-xs uppercase tracking-wider text-gray-500 mb-1.5">Workout</p>
      <ol className="space-y-2 mb-4">
        {day.exercises.map((ex, idx) => <ExerciseItem key={`${ex.exerciseId}-${idx}`} ex={ex} idx={idx} navigate={navigate} />)}
      </ol>
      {day.exercises.some((e) => e.superset) && (
        <p className="text-xs text-gray-500 mb-4">Superset: do one set of each superset move back-to-back, then rest — same work in less time.</p>
      )}

      {day.cooldown?.length > 0 && (
        <div className="mb-3">
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-1.5">Cool-down · {day.cooldownMin} min</p>
          <ul className="text-sm text-gray-300 grid sm:grid-cols-2 gap-x-6 gap-y-1 list-disc pl-5 marker:text-gray-600">{day.cooldown.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      {day.notes?.length > 0 && (
        <ul className="text-sm text-[#FFC85C] space-y-1">{day.notes.map((n) => <li key={n} className="flex items-start gap-1.5"><Info size={14} className="mt-0.5 shrink-0" />{n}</li>)}</ul>
      )}
    </div>
  );
}

export default function TrainingWeek({ days, summary, progression = [] }) {
  const navigate = useNavigate();
  const today = todayName();
  const [sel, setSel] = React.useState(() => Math.max(0, days.findIndex((d) => d.day === today)));
  const day = days[sel] || days[0];
  const s = summary || {};
  const who = s.meetsWhoAerobic ? { ok: true, text: 'Meets WHO 150 min/week' }
    : s.meetsWhoAerobicWithWalks ? { ok: true, text: 'Meets WHO with rest-day walks' }
    : { ok: false, text: 'Below WHO 150 min — add walks' };

  return (
    <section id="training" className="mb-10 relative z-10 scroll-mt-6">
      <h2 className="text-2xl font-bold mb-4 flex items-center gap-2"><Dumbbell size={22} className="text-accent" /> Training week</h2>

      {summary && (
        <div className="glass rounded-2xl p-5 mb-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <Tile icon={<Dumbbell size={12} />} label="Training days" value={`${s.trainingDays} / 7`} sub={`${s.strengthDays} strength · ${s.cardioDays} cardio`}
              status={{ ok: s.meetsWhoStrength, text: s.meetsWhoStrength ? 'Meets WHO 2 strength days' : 'WHO advises 2 strength days' }} />
            <Tile icon={<Timer size={12} />} label="Active minutes" value={s.aerobicEquivalent} sub={`moderate-equivalent per week${s.vigorousMinutes ? ` (${s.vigorousMinutes} vigorous ×2)` : ''}`} status={who} />
            <Tile icon={<Flame size={12} />} label="Workout burn" value={`~${s.estWeeklyBurn}`} sub="kcal per week, above resting" />
            <Tile icon={<Footprints size={12} />} label="Daily steps" value={s.stepsTarget?.toLocaleString()} sub={s.restDayWalkMin ? `+ ${s.restDayWalkMin}-min walk on rest days` : 'on every day'} />
          </div>
          <VolumeMeters sets={s.setsPerMuscle || {}} target={s.volumeTarget} light={days.every((d) => !d.intensity || d.intensity === 'light')} />
          {s.notes?.length > 0 && (
            <ul className="mt-4 text-sm text-gray-300 space-y-1">{s.notes.map((n) => <li key={n} className="flex items-start gap-1.5"><Info size={14} className="mt-0.5 shrink-0 text-accent" />{n}</li>)}</ul>
          )}
        </div>
      )}

      <div className="glass rounded-2xl p-5">
        <div className="grid grid-cols-7 gap-1.5 mb-5" role="tablist" aria-label="Day of the week">
          {days.map((d, i) => (
            <button key={d.day} type="button" role="tab" aria-selected={i === sel} aria-label={`${d.day}: ${d.type}`} onClick={() => setSel(i)}
              className={`rounded-xl px-1 py-2 text-center border transition-all ${i === sel ? 'border-accent bg-accent/10' : 'border-white/5 bg-black/20 hover:border-gray-600'}`}>
              <p className={`text-xs font-bold ${d.day === today ? 'text-accent' : 'text-gray-200'}`}>{shortDay(d.day)}</p>
              <p className={`mt-1 text-[10px] leading-tight px-0.5 sm:px-1 py-0.5 rounded truncate ${KIND_CHIP[d.kind] || KIND_CHIP.rest}`}>
                <span className="sm:hidden">{SHORT_TYPE[d.type] || d.type}</span><span className="hidden sm:inline">{d.type}</span>
              </p>
            </button>
          ))}
        </div>
        {day && <DayDetail key={day.day} day={day} navigate={navigate} />}
        <p className="text-xs text-gray-500 mt-4 flex items-center gap-1.5"><Camera size={13} className="text-accent" /> Track opens the camera with live rep counting and form tips. RPE = effort out of 10; “in reserve” = reps you could still do.</p>
      </div>

      {progression.length > 0 && (
        <div className="glass rounded-2xl p-5 mt-4">
          <h3 className="text-lg font-bold mb-3 flex items-center gap-2"><TrendingUp size={18} className="text-accent" /> Your first 4 weeks</h3>
          <ol className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
            {progression.map((p) => (
              <li key={p.week} className="rounded-xl bg-black/30 border border-white/5 p-3">
                <p className="text-xs uppercase tracking-wider text-accent font-semibold">{p.week}</p>
                <p className="text-sm text-gray-300 mt-1">{p.focus}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
