import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Activity, Pencil, AlertTriangle, ArrowLeft, ShieldAlert } from 'lucide-react';
import { getPlan } from '../api/plan';
import TodayCard from '../components/TodayCard';
import AssessmentPanel from '../components/plan/AssessmentPanel';
import TrainingWeek from '../components/plan/TrainingWeek';
import DietWeek from '../components/plan/DietWeek';
import { STATUS_STYLE } from '../components/plan/planUi';

const containerVariants = { hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.06 } } };
const itemVariants = { hidden: { y: 20, opacity: 0 }, visible: { y: 0, opacity: 1, transition: { duration: 0.4 } } };

const SOURCES = 'ICMR-NIN Dietary Guidelines for Indians (2024) & RDA (2020) · Asian-Indian obesity criteria (2025) · WHO physical-activity guidelines (2020) · ACSM, ADA and ACOG exercise guidance · ISSN protein & body-composition position stands · NICE NG246 waist-to-height ratio';

export default function MyPlan() {
  const navigate = useNavigate();
  const [plan, setPlan] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    (async () => {
      try {
        if (!localStorage.getItem('token')) { navigate('/login'); return; }
        const { plan } = await getPlan();
        setPlan(plan);
      } catch (e) { console.error(e); setError(e.message); } finally { setLoading(false); }
    })();
  }, [navigate]);

  if (loading) return <div className="min-h-screen flex items-center justify-center text-accent text-lg font-bold">Loading your plan…</div>;

  if (!plan) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 text-center">
        <div className="glass rounded-3xl p-10 max-w-md">
          <div className="p-4 bg-accent/10 rounded-2xl text-accent inline-flex mb-4"><Activity size={32} /></div>
          <h1 className="text-2xl font-bold mb-2">{error ? 'Couldn’t load your plan' : 'No plan yet'}</h1>
          <p className="text-gray-400 mb-6">{error || 'Answer a few questions about your body, health and routine — FitFix builds a safe weekly training plan and a 7-day diet chart around them.'}</p>
          <button onClick={() => navigate('/onboarding')} className="px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all">Set up my plan</button>
        </div>
      </div>
    );
  }

  const { goal, workoutPlan = [], dietPlan = [], groceryList = [], trainingSummary, progression = [], disclaimerLevel, nutrition, assessment } = plan;
  const strong = disclaimerLevel === 'strong' || assessment?.clearanceRequired;
  const badge = goal && STATUS_STYLE[goal.status];
  const sections = [['assessment', 'Assessment'], workoutPlan.length && ['training', 'Training'], dietPlan.length && ['diet', 'Diet chart'], groceryList.length && ['grocery', 'Grocery list']].filter(Boolean);

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="py-10 px-4 md:px-8 max-w-6xl mx-auto relative w-full">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-96 bg-accent/5 rounded-full blur-[100px] pointer-events-none" />

      <motion.header variants={itemVariants} className="mb-6 flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 relative z-10">
        <div>
          <button onClick={() => navigate('/dashboard')} className="flex items-center gap-1.5 text-gray-400 hover:text-white text-sm mb-2 transition-colors"><ArrowLeft size={15} /> Dashboard</button>
          <h1 className="text-4xl font-bold tracking-tight text-gradient">Your Plan</h1>
          {goal && (
            <div className="mt-2">
              <p className="text-lg font-semibold text-gray-100 flex items-center gap-2 flex-wrap">
                {goal.label}
                {badge && <span className={`text-[10px] font-bold uppercase tracking-wider border px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>}
              </p>
              {goal.note && <p className="text-sm text-gray-400 mt-0.5 max-w-2xl">{goal.note}</p>}
            </div>
          )}
        </div>
        <button onClick={() => navigate('/onboarding')} className="self-start flex items-center gap-2 px-5 py-3 bg-transparent text-white border border-gray-700 font-bold rounded-xl hover:bg-white/5 transition-colors shrink-0"><Pencil size={16} /> Edit / regenerate</button>
      </motion.header>

      {sections.length > 1 && (
        <motion.nav variants={itemVariants} className="flex gap-2 flex-wrap mb-6 relative z-10" aria-label="Plan sections">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="text-sm px-3 py-1.5 rounded-full border border-white/10 text-gray-300 hover:border-accent hover:text-white transition-colors">{label}</a>
          ))}
        </motion.nav>
      )}

      {/* ===== TODAY'S SCHEDULE (shared with Dashboard) ===== */}
      {(workoutPlan.length > 0 || dietPlan.length > 0) && (
        <motion.section variants={itemVariants} className="relative z-10 mb-6">
          <TodayCard plan={plan} />
        </motion.section>
      )}

      <motion.div variants={itemVariants} className={`flex items-start gap-3 p-4 rounded-2xl mb-8 relative z-10 border ${strong ? 'border-[#FFB020]/40 bg-[#FFB020]/5' : 'border-white/10 bg-white/5'}`}>
        {assessment?.clearanceRequired ? <ShieldAlert size={18} className="text-[#FF6B76] mt-0.5 shrink-0" /> : <AlertTriangle size={18} className={`${strong ? 'text-[#FFB020]' : 'text-gray-400'} mt-0.5 shrink-0`} />}
        <p className="text-sm text-gray-300">
          This plan follows published guidelines but is <span className="font-semibold">not medical advice</span>.
          {assessment?.clearanceRequired
            ? ' Your answers mean you should get a doctor’s OK before exercising — until then the plan keeps everything light.'
            : strong ? ' Given your profile, please check with a doctor or registered dietitian before starting.' : ''}
          {' '}Re-check your weight and waist every 2 weeks and regenerate the plan as you progress.
        </p>
      </motion.div>

      <motion.div variants={itemVariants} id="assessment" className="scroll-mt-6">
        <AssessmentPanel plan={plan} />
      </motion.div>

      {workoutPlan.length > 0 && (
        <motion.div variants={itemVariants}>
          <TrainingWeek days={workoutPlan} summary={trainingSummary} progression={progression} />
        </motion.div>
      )}

      {dietPlan.length > 0 && (
        <motion.div variants={itemVariants}>
          <DietWeek days={dietPlan} grocery={groceryList} nutrition={nutrition} />
        </motion.div>
      )}

      <p className="text-[11px] text-gray-500 relative z-10">Based on: {SOURCES}.</p>
    </motion.div>
  );
}
