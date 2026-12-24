import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { getPlanStatus, longDate } from '../api/account';

const SAVE_GRACE_MS = 60 * 60 * 1000; // same hour the server allows for saving a workout under way
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Shows camera workouts only while the plan is active. The API checks this too. */
export default function PlanGate({ children }) {
  const [state, setState] = React.useState({ view: 'loading' });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    let timer;
    getPlanStatus()
      .then((plan) => {
        if (!active) return;
        setState({ view: plan.active ? 'open' : 'locked', expiresAt: plan.expiresAt });
        if (plan.active && !plan.unlimited) {
          // Page left open past the end of the plan: close it
          const left = new Date(plan.expiresAt) - Date.now() + SAVE_GRACE_MS;
          if (left < MAX_TIMER_MS) timer = setTimeout(() => setState({ view: 'locked', expiresAt: plan.expiresAt }), left);
        }
      })
      .catch((err) => { if (active) setState({ view: err.status === 401 ? 'signin' : 'error', message: err.message }); });
    return () => { active = false; clearTimeout(timer); };
  }, [attempt]);

  if (state.view === 'open') return children;
  if (state.view === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-accent text-lg font-bold">Checking your plan…</div>;
  }

  const button = 'inline-block px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all';
  return (
    <div className="min-h-screen flex items-center justify-center p-4 text-center">
      <div className="glass rounded-3xl p-10 max-w-md">
        <div className="p-4 bg-accent/10 rounded-2xl text-accent inline-flex mb-4"><Lock size={32} /></div>
        {state.view === 'locked' && (
          <>
            <h1 className="text-2xl font-bold mb-2">{state.expiresAt ? 'Your plan has ended' : 'Unlock AI camera workouts'}</h1>
            <p className="text-gray-400 mb-6">
              {state.expiresAt
                ? `It ended on ${longDate(state.expiresAt)}. Renew to train with the live form coach again. Your progress is saved.`
                : 'Choose a plan to train with the live form coach and rep counting.'}
            </p>
            <Link to="/pricing" className={button}>See plans</Link>
          </>
        )}
        {state.view === 'signin' && (
          <>
            <h1 className="text-2xl font-bold mb-2">Please log in again</h1>
            <p className="text-gray-400 mb-6">Your session has ended.</p>
            <Link to="/login" className={button}>Log in</Link>
          </>
        )}
        {state.view === 'error' && (
          <>
            <h1 className="text-2xl font-bold mb-2">We couldn’t check your plan</h1>
            <p className="text-gray-400 mb-6">{state.message}</p>
            <button onClick={() => { setState({ view: 'loading' }); setAttempt((a) => a + 1); }} className={button}>Try again</button>
          </>
        )}
        <Link to="/dashboard" className="block mt-5 text-sm text-gray-400 hover:text-accent">Back to dashboard</Link>
      </div>
    </div>
  );
}
