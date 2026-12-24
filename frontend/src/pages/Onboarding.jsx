import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Dumbbell, Salad, ArrowRight, ArrowLeft, Check, HeartPulse, Target, ShieldAlert, Ruler } from 'lucide-react';
import { saveProfile, generatePlan, getProfile } from '../api/plan';
import {
  GOALS, ACTIVITIES, EXPERIENCE, EQUIPMENT, INTENSITIES, DIETS, CUISINES, CONDITIONS, ALLERGIES,
  SESSION_LENGTHS, FLAG_STYLE, STATUS_STYLE, BAND_COLOR, bmiPreview, cap
} from '../components/plan/planUi';

const buildSteps = (t, d) => ['intro', 'body', 'health', 'goal', ...(t ? ['training'] : []), ...(d ? ['diet'] : []), 'review'];
const STEP_TITLE = { intro: 'Start', body: 'Body', health: 'Health', goal: 'Goal', training: 'Training', diet: 'Food', review: 'Your plan' };

function Field({ label, hint, children }) {
  return (
    <div className="mb-5">
      <span className="block text-sm font-semibold text-gray-300 mb-1.5">{label}</span>
      {hint && <span className="block text-xs text-gray-500 -mt-1 mb-2">{hint}</span>}
      {children}
    </div>
  );
}
const inputCls =
  'w-full px-4 py-3 bg-black/40 border border-gray-700/50 rounded-xl focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-white placeholder-gray-500';

function Choice({ selected, onClick, title, sub, compact }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`text-left w-full ${compact ? 'px-3 py-2.5' : 'p-4'} rounded-xl border transition-all ${
        selected ? 'border-accent bg-accent/10' : 'border-gray-700/60 hover:border-gray-500 bg-black/20'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`font-bold ${compact ? 'text-sm' : ''}`}>{title}</span>
        {selected && <Check size={compact ? 15 : 18} className="text-accent shrink-0" />}
      </div>
      {sub && <span className="block text-sm text-gray-400 mt-0.5">{sub}</span>}
    </button>
  );
}

function Chip({ selected, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`px-3 py-2 rounded-full border text-sm transition-all ${selected ? 'border-accent bg-accent/15 text-white' : 'border-gray-700/60 text-gray-300 hover:border-gray-500'}`}>
      {selected && <Check size={13} className="inline -mt-0.5 mr-1 text-accent" />}{children}
    </button>
  );
}

function YesNo({ value, onChange, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-white/5 last:border-0">
      <span className="text-sm text-gray-300">{children}</span>
      <div className="flex gap-2 shrink-0">
        {[false, true].map((v) => (
          <button key={String(v)} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all ${value === v ? (v ? 'border-[#FFB020] bg-[#FFB020]/15 text-[#FFB020]' : 'border-accent bg-accent/10 text-white') : 'border-gray-700/60 text-gray-400'}`}>
            {v ? 'Yes' : 'No'}
          </button>
        ))}
      </div>
    </div>
  );
}

function BmiPreview({ form }) {
  const b = bmiPreview(form.heightCm, form.weightKg, form.waistCm);
  if (!b) return null;
  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 p-4 mb-5 grid grid-cols-3 gap-3 text-center">
      <div>
        <p className="text-[10px] uppercase tracking-wider text-gray-500">BMI</p>
        <p className={`text-2xl font-black ${BAND_COLOR[b.band]}`}>{b.bmi}</p>
        <p className="text-xs text-gray-400">{cap(b.band)}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wider text-gray-500">Healthy weight</p>
        <p className="text-2xl font-black">{b.healthy[0]}–{b.healthy[1]}</p>
        <p className="text-xs text-gray-400">kg for your height</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wider text-gray-500">Waist ÷ height</p>
        <p className={`text-2xl font-black ${b.whtr ? BAND_COLOR[b.whtrBand] : 'text-gray-600'}`}>{b.whtr ?? '—'}</p>
        <p className="text-xs text-gray-400">{b.whtr ? cap(b.whtrBand) : 'add waist'}</p>
      </div>
      <p className="col-span-3 text-[11px] text-gray-500 text-left">Uses Asian-Indian cut-offs (healthy 18.5–22.9), which flag risk at a lower BMI than the global ones.</p>
    </div>
  );
}

const DEFAULT_FORM = {
  wantsTraining: true, wantsDiet: true,
  gender: '', age: '', heightCm: '', weightKg: '', waistCm: '', activityLevel: '',
  conditions: [], pregnancy: 'none', trimester: 2,
  screening: { chestPain: false, dizziness: false, doctorRestricted: false },
  goal: '', targetWeightKg: '',
  experienceLevel: '', daysPerWeek: 4, sessionMinutes: 45, equipment: 'gym', intensity: 'moderate', workoutTime: 'evening',
  dietPreference: '', cuisine: 'mixed', mealsPerDay: 4, allergies: [], allowSupplements: false
};

// Saved profile → form (numbers to strings for inputs, missing keys from defaults).
function formFromProfile(p) {
  const f = { ...DEFAULT_FORM };
  for (const k of Object.keys(DEFAULT_FORM)) if (p[k] !== undefined && p[k] !== null) f[k] = p[k];
  for (const k of ['age', 'heightCm', 'weightKg', 'waistCm', 'targetWeightKg']) f[k] = p[k] != null ? String(p[k]) : '';
  f.screening = { ...DEFAULT_FORM.screening, ...(p.screening || {}) };
  return f;
}

export default function Onboarding() {
  const navigate = useNavigate();
  const [form, setForm] = React.useState(DEFAULT_FORM);
  const [i, setI] = React.useState(0);
  const [review, setReview] = React.useState(null); // feasibleGoals response
  const [selectedGoal, setSelectedGoal] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // Editing an existing profile: pre-fill every answer.
  React.useEffect(() => {
    getProfile().then(({ profile }) => { if (profile && profile.gender) setForm(formFromProfile(profile)); }).catch(() => {});
  }, []);

  const steps = buildSteps(form.wantsTraining, form.wantsDiet);
  const step = steps[i];
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleIn = (k, v) => setForm((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const setScreen = (k, v) => setForm((f) => ({ ...f, screening: { ...f.screening, [k]: v } }));
  const female = form.gender === 'female';

  const validate = () => {
    if (step === 'body') {
      const { gender, age, heightCm, weightKg, waistCm, activityLevel } = form;
      if (!gender) return 'Please select your sex.';
      if (!age || age < 14 || age > 90) return 'Enter a valid age (14–90).';
      if (!heightCm || heightCm < 120 || heightCm > 230) return 'Enter a valid height (120–230 cm).';
      if (!weightKg || weightKg < 30 || weightKg > 250) return 'Enter a valid weight (30–250 kg).';
      if (waistCm && (waistCm < 40 || waistCm > 200)) return 'Waist should be 40–200 cm (or leave it blank).';
      if (!activityLevel) return 'Select how active your day is.';
    }
    if (step === 'goal') {
      if (!form.goal) return 'Pick a goal.';
      if (form.targetWeightKg && (form.targetWeightKg < 30 || form.targetWeightKg > 250)) return 'Target weight should be 30–250 kg (or leave it blank).';
    }
    if (step === 'training' && !form.experienceLevel) return 'Select your experience level.';
    if (step === 'diet' && !form.dietPreference) return 'Select how you eat.';
    return '';
  };

  const num = (v) => (v === '' || v == null ? undefined : Number(v));
  const profilePayload = () => ({
    wantsTraining: form.wantsTraining,
    wantsDiet: form.wantsDiet,
    gender: form.gender,
    age: num(form.age),
    heightCm: num(form.heightCm),
    weightKg: num(form.weightKg),
    waistCm: num(form.waistCm) ?? null,
    activityLevel: form.activityLevel,
    conditions: form.conditions,
    pregnancy: female ? form.pregnancy : 'none',
    trimester: female && form.pregnancy === 'pregnant' ? Number(form.trimester) : undefined,
    screening: form.screening,
    goal: form.goal,
    targetWeightKg: num(form.targetWeightKg) ?? null,
    experienceLevel: form.experienceLevel || 'beginner',
    daysPerWeek: Number(form.daysPerWeek),
    sessionMinutes: Number(form.sessionMinutes),
    equipment: form.equipment,
    intensity: form.intensity,
    workoutTime: form.workoutTime,
    dietPreference: form.dietPreference || 'veg',
    cuisine: form.cuisine,
    mealsPerDay: Number(form.mealsPerDay),
    allergies: form.allergies,
    allowSupplements: form.allowSupplements
  });

  const next = async () => {
    setError('');
    const v = validate();
    if (v) return setError(v);
    if (steps[i + 1] === 'review') {
      try {
        setLoading(true);
        const res = await saveProfile(profilePayload());
        const fg = res.feasibleGoals;
        if (!fg) throw new Error(`Missing: ${(res.missing || []).join(', ')}`);
        setReview(fg);
        setSelectedGoal((fg.goals.find((g) => g.recommended) || fg.goals[0])?.id || null);
        setI(i + 1);
      } catch (e) { setError(e.message); } finally { setLoading(false); }
      return;
    }
    setI(i + 1);
  };

  const back = () => { setError(''); setI((x) => Math.max(0, x - 1)); };

  const finish = async () => {
    if (!selectedGoal) return setError('Pick a goal to continue.');
    try {
      setLoading(true);
      await generatePlan(selectedGoal);
      navigate('/plan');
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };

  const skipAll = () => { sessionStorage.setItem('onboardingSkipped', '1'); navigate('/dashboard'); };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 relative overflow-clip">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[500px] bg-accent/5 rounded-full blur-[120px] pointer-events-none" />

      <div className="w-full max-w-2xl min-w-0 relative z-10 py-8">
        {/* progress */}
        <div className="flex gap-1.5 mb-2">
          {steps.map((s, idx) => (
            <div key={s} className={`h-1 flex-1 rounded-full transition-colors ${idx <= i ? 'bg-accent' : 'bg-gray-700/60'}`} />
          ))}
        </div>
        <div className="hidden sm:flex justify-between text-[10px] uppercase tracking-wider text-gray-500 mb-6">
          {steps.map((s, idx) => <span key={s} className={idx === i ? 'text-accent font-bold' : ''}>{STEP_TITLE[s]}</span>)}
        </div>
        <p className="sm:hidden text-[11px] uppercase tracking-wider text-gray-500 mb-6">Step {i + 1} of {steps.length} · <span className="text-accent font-bold">{STEP_TITLE[step]}</span></p>

        <motion.div key={step} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="glass rounded-3xl p-6 sm:p-8">
          {step === 'intro' && (
            <div>
              <h1 className="text-3xl font-bold tracking-tight mb-2">Let’s build your plan</h1>
              <p className="text-gray-400 mb-6">A few questions about your body, health and routine. FitFix checks every answer against research-based safety rules before building your week. Change anything later.</p>
              <div className="space-y-3">
                {[
                  { k: 'wantsTraining', icon: <Dumbbell size={22} />, t: 'Weekly training plan', d: 'Day-by-day workouts with sets, reps, rest and effort' },
                  { k: 'wantsDiet', icon: <Salad size={22} />, t: '7-day diet chart', d: 'Indian meals in real portions, matched to your calories and macros' }
                ].map((o) => (
                  <button key={o.k} type="button" onClick={() => set(o.k, !form[o.k])}
                    className={`w-full flex items-center gap-4 p-4 rounded-xl border transition-all ${form[o.k] ? 'border-accent bg-accent/10' : 'border-gray-700/60 bg-black/20'}`}>
                    <div className="p-3 bg-accent/10 rounded-xl text-accent">{o.icon}</div>
                    <div className="text-left flex-1"><p className="font-bold">{o.t}</p><p className="text-sm text-gray-400">{o.d}</p></div>
                    <div className={`w-6 h-6 rounded-md flex items-center justify-center ${form[o.k] ? 'bg-accent text-black' : 'border border-gray-600'}`}>{form[o.k] && <Check size={16} />}</div>
                  </button>
                ))}
              </div>
              {!form.wantsTraining && !form.wantsDiet && <p className="text-sm text-gray-400 mt-4">You’ll still get your BMI, body assessment and daily calorie and macro targets.</p>}
            </div>
          )}

          {step === 'body' && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1">Your body</h1>
              <p className="text-gray-400 mb-6">Used for BMI, body-fat risk and calorie needs.</p>
              <Field label="Sex" hint="Calorie formulas differ by biological sex.">
                <div className="grid grid-cols-2 gap-3">
                  <Choice selected={form.gender === 'male'} onClick={() => set('gender', 'male')} title="Male" />
                  <Choice selected={female} onClick={() => set('gender', 'female')} title="Female" />
                </div>
              </Field>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="Age"><input type="number" inputMode="numeric" aria-label="Age in years" className={inputCls} value={form.age} onChange={(e) => set('age', e.target.value)} placeholder="30" /></Field>
                <Field label="Height (cm)"><input type="number" inputMode="decimal" aria-label="Height in centimetres" className={inputCls} value={form.heightCm} onChange={(e) => set('heightCm', e.target.value)} placeholder="170" /></Field>
                <Field label="Weight (kg)"><input type="number" inputMode="decimal" aria-label="Weight in kilograms" className={inputCls} value={form.weightKg} onChange={(e) => set('weightKg', e.target.value)} placeholder="70" /></Field>
                <Field label="Waist (cm)"><input type="number" inputMode="decimal" aria-label="Waist in centimetres (optional)" className={inputCls} value={form.waistCm} onChange={(e) => set('waistCm', e.target.value)} placeholder="optional" /></Field>
              </div>
              <p className="text-xs text-gray-500 -mt-3 mb-5 flex items-start gap-1.5"><Ruler size={13} className="mt-0.5 shrink-0" /> Waist: measure at belly-button level after breathing out. It shows belly fat that BMI misses — recommended.</p>
              <BmiPreview form={form} />
              <Field label="How active is your normal day?" hint="Not counting workouts — your plan adds those separately.">
                <div className="space-y-2">
                  {ACTIVITIES.map((a) => <Choice key={a.v} selected={form.activityLevel === a.v} onClick={() => set('activityLevel', a.v)} title={a.l} sub={a.d} />)}
                </div>
              </Field>
            </div>
          )}

          {step === 'health' && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1 flex items-center gap-2"><HeartPulse size={22} className="text-accent" /> Health check</h1>
              <p className="text-gray-400 mb-6">So exercises and foods that aren’t safe for you are left out.</p>
              <Field label="Any of these?" hint="Pick all that apply — or none.">
                <div className="flex flex-wrap gap-2">
                  {CONDITIONS.map((c) => <Chip key={c.v} selected={form.conditions.includes(c.v)} onClick={() => toggleIn('conditions', c.v)}>{c.l}</Chip>)}
                </div>
              </Field>
              {female && (
                <Field label="Pregnancy">
                  <div className="grid grid-cols-3 gap-2">
                    {[['none', 'Not pregnant'], ['pregnant', 'Pregnant'], ['breastfeeding', 'Breastfeeding']].map(([v, l]) => (
                      <Choice key={v} compact selected={form.pregnancy === v} onClick={() => set('pregnancy', v)} title={l} />
                    ))}
                  </div>
                  {form.pregnancy === 'pregnant' && (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      {[1, 2, 3].map((t) => <Choice key={t} compact selected={Number(form.trimester) === t} onClick={() => set('trimester', t)} title={`Trimester ${t}`} />)}
                    </div>
                  )}
                </Field>
              )}
              <Field label="Quick safety questions" hint="Based on the standard pre-exercise screening (PAR-Q).">
                <div className="rounded-xl border border-white/10 bg-black/20 px-4">
                  <YesNo value={form.screening.chestPain} onChange={(v) => setScreen('chestPain', v)}>Do you get chest pain or tightness when you’re active?</YesNo>
                  <YesNo value={form.screening.dizziness} onChange={(v) => setScreen('dizziness', v)}>Do you lose balance from dizziness, or have you fainted?</YesNo>
                  <YesNo value={form.screening.doctorRestricted} onChange={(v) => setScreen('doctorRestricted', v)}>Has a doctor said you should only exercise under supervision?</YesNo>
                </div>
              </Field>
            </div>
          )}

          {step === 'goal' && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1 flex items-center gap-2"><Target size={22} className="text-accent" /> Your goal</h1>
              <p className="text-gray-400 mb-6">We’ll check it suits your body and adjust it if needed — you’ll see why.</p>
              <div className="grid sm:grid-cols-2 gap-3 mb-5">
                {GOALS.map((g) => <Choice key={g.v} selected={form.goal === g.v} onClick={() => set('goal', g.v)} title={g.l} sub={g.d} />)}
              </div>
              <Field label="Target weight (kg)" hint="Optional — leave blank and FitFix sets a safe milestone.">
                <input type="number" inputMode="decimal" aria-label="Target weight in kilograms (optional)" className={inputCls} value={form.targetWeightKg} onChange={(e) => set('targetWeightKg', e.target.value)} placeholder="optional" />
              </Field>
            </div>
          )}

          {step === 'training' && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1">Training</h1>
              <p className="text-gray-400 mb-6">Your week is built around this.</p>
              <Field label="Experience">
                <div className="space-y-2">{EXPERIENCE.map((x) => <Choice key={x.v} selected={form.experienceLevel === x.v} onClick={() => set('experienceLevel', x.v)} title={x.l} sub={x.d} />)}</div>
              </Field>
              <Field label="Days per week">
                <div className="grid grid-cols-7 gap-2">{[1, 2, 3, 4, 5, 6, 7].map((d) => <Choice key={d} compact selected={Number(form.daysPerWeek) === d} onClick={() => set('daysPerWeek', d)} title={String(d)} />)}</div>
              </Field>
              <Field label="Minutes per session" hint="Including warm-up and cool-down.">
                <div className="grid grid-cols-6 gap-2">{SESSION_LENGTHS.map((m) => <Choice key={m} compact selected={Number(form.sessionMinutes) === m} onClick={() => set('sessionMinutes', m)} title={String(m)} />)}</div>
              </Field>
              <Field label="Where you train">
                <div className="grid sm:grid-cols-3 gap-2">{EQUIPMENT.map((x) => <Choice key={x.v} selected={form.equipment === x.v} onClick={() => set('equipment', x.v)} title={x.l} sub={x.d} />)}</div>
              </Field>
              <Field label="How hard do you want to train?" hint="We’ll lower this if it isn’t safe yet for your body.">
                <div className="grid sm:grid-cols-3 gap-2">{INTENSITIES.map((x) => <Choice key={x.v} selected={form.intensity === x.v} onClick={() => set('intensity', x.v)} title={x.l} sub={x.d} />)}</div>
              </Field>
              <Field label="Usual workout time" hint="Sets when your pre-workout snack goes.">
                <div className="grid grid-cols-2 gap-2">{[['morning', 'Morning'], ['evening', 'Evening']].map(([v, l]) => <Choice key={v} compact selected={form.workoutTime === v} onClick={() => set('workoutTime', v)} title={l} />)}</div>
              </Field>
            </div>
          )}

          {step === 'diet' && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1">Food</h1>
              <p className="text-gray-400 mb-6">Every dish in your chart respects these.</p>
              <Field label="How you eat">
                <div className="grid sm:grid-cols-2 gap-2">{DIETS.map((d) => <Choice key={d.v} selected={form.dietPreference === d.v} onClick={() => set('dietPreference', d.v)} title={d.l} sub={d.d} />)}</div>
              </Field>
              <Field label="Cuisine">
                <div className="flex flex-wrap gap-2">{CUISINES.map((c) => <Chip key={c.v} selected={form.cuisine === c.v} onClick={() => set('cuisine', c.v)}>{c.l}</Chip>)}</div>
              </Field>
              <Field label="Meals per day">
                <div className="grid grid-cols-3 gap-2">{[3, 4, 5].map((m) => <Choice key={m} compact selected={Number(form.mealsPerDay) === m} onClick={() => set('mealsPerDay', m)} title={`${m} meals`} />)}</div>
              </Field>
              <Field label="Allergies or intolerances">
                <div className="flex flex-wrap gap-2">{ALLERGIES.map((a) => <Chip key={a.v} selected={form.allergies.includes(a.v)} onClick={() => toggleIn('allergies', a.v)}>{a.l}</Chip>)}</div>
              </Field>
              <button type="button" onClick={() => set('allowSupplements', !form.allowSupplements)}
                className={`w-full flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${form.allowSupplements ? 'border-accent bg-accent/10' : 'border-gray-700/60 bg-black/20'}`}>
                <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${form.allowSupplements ? 'bg-accent text-black' : 'border border-gray-600'}`}>{form.allowSupplements && <Check size={16} />}</div>
                <div><p className="font-bold text-sm">OK to use whey protein</p><p className="text-xs text-gray-400">Only if food alone can’t reach your protein target. Off = whole foods only.</p></div>
              </button>
            </div>
          )}

          {step === 'review' && review && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight mb-1">Your assessment</h1>
              <p className="text-gray-400 mb-5">{review.assessment.bodyProfile.label} — {review.assessment.bodyProfile.strategy}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                {(review.assessment.bodyProfile.id === 'pregnancy' ? [
                  ['BMI', review.metrics.bmi, 'not used in pregnancy', ''],
                  ['Waist ÷ height', '—', 'not used in pregnancy', '']
                ] : [
                  ['BMI', review.metrics.bmi, cap(review.metrics.bmiBand), BAND_COLOR[review.metrics.bmiBand]],
                  ['Waist ÷ height', review.metrics.whtr ?? '—', review.metrics.whtrBand ? cap(review.metrics.whtrBand) : 'not given', review.metrics.whtrBand ? BAND_COLOR[review.metrics.whtrBand] : '']
                ]).concat([
                  ['Healthy weight', `${review.metrics.healthyWeightKg.min}–${review.metrics.healthyWeightKg.max}`, 'kg', ''],
                  ['Maintenance', review.metrics.tdee, 'kcal/day incl. workouts', '']
                ]).map(([l, v, s, c]) => (
                  <div key={l} className="rounded-xl bg-black/30 border border-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-gray-500">{l}</p>
                    <p className={`text-xl font-black ${c}`}>{v}</p>
                    <p className="text-[11px] text-gray-500">{s}</p>
                  </div>
                ))}
              </div>
              {review.assessment.flags.length > 0 && (
                <div className="space-y-2 mb-6">
                  {review.assessment.flags.map((f) => {
                    const st = FLAG_STYLE[f.level] || FLAG_STYLE.info;
                    return (
                      <div key={f.code} className={`rounded-xl border p-3 ${st.box}`}>
                        <p className={`text-sm font-bold flex items-center gap-1.5 ${st.text}`}>{f.level === 'stop' && <ShieldAlert size={15} />}{f.title}<span className="ml-auto text-[10px] uppercase tracking-wider opacity-80">{st.label}</span></p>
                        <p className="text-sm text-gray-300 mt-0.5">{f.message}</p>
                      </div>
                    );
                  })}
                </div>
              )}
              <h2 className="text-lg font-bold mb-1">Choose your plan</h2>
              <p className="text-gray-500 text-sm mb-3">Only options that are safe and realistic for your body are shown.</p>
              <div className="space-y-3">
                {review.goals.map((g) => {
                  const badge = STATUS_STYLE[g.status];
                  return (
                    <button key={g.id} type="button" onClick={() => setSelectedGoal(g.id)}
                      className={`w-full text-left p-4 rounded-xl border transition-all ${selectedGoal === g.id ? 'border-accent bg-accent/10' : 'border-gray-700/60 hover:border-gray-500 bg-black/20'}`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold">{g.label}</span>
                        <span className="flex gap-1.5">
                          {badge && <span className={`text-[10px] font-bold uppercase tracking-wider border px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>}
                          {g.recommended && <span className="text-[10px] font-bold uppercase tracking-wider bg-accent text-black px-2 py-0.5 rounded-full">Recommended</span>}
                        </span>
                      </div>
                      {g.reason && <p className="text-sm text-[#FFC85C] mt-1">{g.reason}</p>}
                      <p className="text-sm text-gray-400 mt-1">{g.note}</p>
                      <p className="text-xs text-gray-500 mt-1.5 tabular-nums">
                        {g.dailyCalories} kcal/day avg · training days {g.trainingDayCalories} · rest days {g.restDayCalories} · P {g.macros.protein} g · C {g.macros.carbs} g · F {g.macros.fat} g
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && <p className="text-[#FF6B76] text-sm mt-4">{error}</p>}
        </motion.div>

        {/* nav */}
        <div className="flex items-center justify-between mt-6">
          <div>
            {i > 0 ? (
              <button onClick={back} className="flex items-center gap-1.5 text-gray-400 hover:text-white transition-colors text-sm font-semibold"><ArrowLeft size={16} /> Back</button>
            ) : (
              <button onClick={skipAll} className="text-gray-500 hover:text-gray-300 transition-colors text-sm">Skip for now</button>
            )}
          </div>
          {step === 'review' ? (
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} disabled={loading} onClick={finish}
              className="px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all disabled:opacity-60">
              {loading ? 'Building…' : 'Generate my plan'}
            </motion.button>
          ) : (
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} disabled={loading} onClick={next}
              className="flex items-center gap-2 px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all disabled:opacity-60">
              {loading ? 'Checking…' : steps[i + 1] === 'review' ? 'See my assessment' : 'Continue'} <ArrowRight size={16} />
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
}
