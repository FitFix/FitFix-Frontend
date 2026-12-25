import { Activity, Flame, Scale, Ruler, HeartPulse, Droplets, Wheat, ShieldAlert, Info } from 'lucide-react';
import { FLAG_STYLE, BAND_COLOR, MACRO_COLOR, cap, fmtLitres } from './planUi';

function Stat({ icon, label, value, sub, color = '' }) {
  return (
    <div className="glass p-4 rounded-2xl flex items-center gap-3">
      <div className="p-2.5 bg-accent/10 rounded-xl text-accent shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-gray-400 text-[11px] font-medium uppercase tracking-wider">{label}</p>
        <p className={`text-xl font-black ${color}`}>{value}</p>
        {sub && <p className="text-xs text-gray-500 truncate">{sub}</p>}
      </div>
    </div>
  );
}

// Calories split into protein / carbs / fat: a thin segmented bar (no text on
// it) above rows that carry each part's name, grams and share.
function MacroSplit({ macros, protein }) {
  const parts = [
    { k: 'protein', name: 'Protein', g: macros.protein, kcal: macros.protein * 4, sub: !protein ? '' : protein.perKgRef && protein.perKgRef !== protein.perKg ? `${protein.perKgRef} g/kg of a ${protein.refWeightKg} kg reference weight` : `${protein.perKg} g/kg body weight` },
    { k: 'carbs', name: 'Carbs', g: macros.carbs, kcal: macros.carbs * 4, sub: 'mostly whole grains, dal, fruit' },
    { k: 'fat', name: 'Fat', g: macros.fat, kcal: macros.fat * 9, sub: 'oil, nuts, seeds, dairy' }
  ];
  const total = parts.reduce((t, p) => t + p.kcal, 0) || 1;
  const label = parts.map((p) => `${p.name} ${p.g} g (${Math.round((p.kcal / total) * 100)}%)`).join(', ');
  return (
    <div className="mb-5">
      <div className="flex h-2 gap-[2px] mb-3" role="img" aria-label={`Calories by macro: ${label}`}>
        {parts.map((p) => p.kcal > 0 && <div key={p.k} className="h-full rounded-full" style={{ flexGrow: p.kcal, flexBasis: 0, background: MACRO_COLOR[p.k] }} />)}
      </div>
      <div className="grid md:grid-cols-3 gap-3">
        {parts.map((p) => (
          <div key={p.k} className="flex items-start gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style={{ background: MACRO_COLOR[p.k] }} />
            <div>
              <p className="text-sm text-gray-300">{p.name} <span className="text-white font-bold">{p.g} g</span> <span className="text-gray-400">· {Math.round((p.kcal / total) * 100)}%</span></p>
              <p className="text-xs text-gray-500">{p.sub}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AssessmentPanel({ plan }) {
  const { metrics: m = {}, assessment: a, nutrition: n, goal } = plan;
  const flags = a?.flags || [];
  const pregnant = a?.bodyProfile?.id === 'pregnancy';
  return (
    <section className="mb-10 relative z-10">
      <h2 className="text-2xl font-bold mb-4 flex items-center gap-2"><HeartPulse size={22} className="text-accent" /> Body assessment</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <Stat icon={<Activity size={20} />} label="BMI" value={m.bmi} sub={pregnant ? 'not used in pregnancy' : `${cap(m.bmiBand)} (Asian-Indian cut-offs)`} color={pregnant ? '' : BAND_COLOR[m.bmiBand]} />
        <Stat icon={<Ruler size={20} />} label="Waist ÷ height" value={m.whtr ?? '—'} sub={pregnant ? 'not used in pregnancy' : m.whtrBand ? `${cap(m.whtrBand)} · healthy < 0.5` : 'Add your waist for belly-fat risk'} color={m.whtrBand ? BAND_COLOR[m.whtrBand] : ''} />
        <Stat icon={<Scale size={20} />} label="Healthy weight" value={m.healthyWeightKg ? `${m.healthyWeightKg.min}–${m.healthyWeightKg.max}` : '—'} sub={pregnant ? 'kg — your pre-pregnancy range' : 'kg for your height'} />
        <Stat icon={<Flame size={20} />} label="Maintenance" value={m.tdee} sub={`kcal/day · BMR ${m.bmr} (${m.bmrFormula || 'Mifflin-St Jeor'})`} />
      </div>

      {a?.bodyProfile && (
        <div className="glass rounded-2xl p-5 mb-4">
          <p className="text-xs uppercase tracking-wider text-accent font-semibold">Your body type</p>
          <p className="text-lg font-bold mt-0.5">{a.bodyProfile.label}</p>
          <p className="text-sm text-gray-400 mt-1">{a.bodyProfile.strategy}</p>
          {goal?.reason && (
            <p className="text-sm text-[#FFC85C] mt-3 flex items-start gap-2"><Info size={15} className="mt-0.5 shrink-0" /> {goal.reason}</p>
          )}
          {pregnant ? (
            <p className="text-xs text-gray-500 mt-3">Use the talk test, not heart rate: you should be able to hold a conversation while exercising (ACOG).</p>
          ) : m.hrZones && (
            <p className="text-xs text-gray-500 mt-3">
              Heart-rate zones (max ≈ {m.hrMax} bpm): easy/zone 2 {m.hrZones.zone2[0]}–{m.hrZones.zone2[1]}
              {!a?.clearanceRequired && <> · tempo {m.hrZones.tempo[0]}–{m.hrZones.tempo[1]} · intervals {m.hrZones.interval[0]}–{m.hrZones.interval[1]}</>} bpm
            </p>
          )}
        </div>
      )}

      {flags.length > 0 && (
        <div className="grid md:grid-cols-2 gap-3 mb-6">
          {flags.map((f) => {
            const st = FLAG_STYLE[f.level] || FLAG_STYLE.info;
            return (
              <div key={f.code} className={`rounded-2xl border p-4 ${st.box}`}>
                <p className={`text-sm font-bold flex items-center gap-1.5 ${st.text}`}>
                  {f.level === 'stop' && <ShieldAlert size={15} />}{f.title}
                  <span className="ml-auto text-[10px] uppercase tracking-wider opacity-80">{st.label}</span>
                </p>
                <p className="text-sm text-gray-300 mt-1">{f.message}</p>
              </div>
            );
          })}
        </div>
      )}

      {n && (
        <div className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2"><Wheat size={18} className="text-accent" /> Daily targets</h3>
            <p className="text-sm text-gray-400 tabular-nums">
              <span className="text-2xl font-black text-white">{n.dailyCalories}</span> kcal avg ·{' '}
              training days {n.trainingDayCalories} · rest days {n.restDayCalories}
            </p>
          </div>
          <MacroSplit macros={n.macros} protein={n.protein} />
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm mb-5">
            {[
              ['Fibre', `≥ ${n.fiberG} g`],
              ['Water', `${fmtLitres(n.waterMl.rest)} (${fmtLitres(n.waterMl.training)} training)`],
              ['Added sugar', `< ${n.sugarMaxG} g`],
              ['Salt', `< ${n.saltMaxG} g`],
              ['Saturated fat', `< ${n.satFatMaxG} g`]
            ].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-black/30 border border-white/5 p-3">
                <p className="text-[10px] uppercase tracking-wider text-gray-500 flex items-center gap-1">{l === 'Water' && <Droplets size={11} />}{l}</p>
                <p className="font-bold text-gray-200 mt-0.5">{v}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500 mb-3 tabular-nums">
            Maintenance {n.maintenanceCalories} kcal ({n.lifestyleCalories} daily life + your workouts{n.lactationKcal ? ` + ${n.lactationKcal} for breastfeeding` : ''}) · goal adjustment {n.adjustmentKcal > 0 ? '+' : ''}{n.adjustmentKcal} kcal · safe minimum {n.floorKcal} kcal
            {n.floorLimited && ' — held at your safe minimum'}
          </p>
          {n.guidance?.length > 0 && (
            <ul className="space-y-1.5 text-sm text-gray-300 list-disc pl-5 marker:text-accent">
              {n.guidance.map((g) => <li key={g}>{g}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
