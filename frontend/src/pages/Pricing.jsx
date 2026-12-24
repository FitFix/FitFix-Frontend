import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Check } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getPlans, getPlanStatus, startCheckout, clearSession, rupees, longDate } from '../api/account';

const INCLUDED = ['Every AI camera workout', 'Live form coach', 'Automatic rep counting', 'Workouts saved to your progress'];
const FREE = 'Your weekly workout and diet plan and your past progress stay free on every account.';

export default function Pricing() {
  const navigate = useNavigate();
  const signedIn = Boolean(localStorage.getItem('token'));
  const [plans, setPlans] = React.useState(null);
  const [enabled, setEnabled] = React.useState(true);
  const [current, setCurrent] = React.useState(null);
  const [opening, setOpening] = React.useState(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    getPlans()
      .then((data) => { setPlans(data.plans); setEnabled(data.paymentsEnabled); })
      .catch((err) => setError(err.message));
    if (localStorage.getItem('token')) getPlanStatus().then(setCurrent).catch(() => {});
    // Coming back with the browser's Back button restores the page mid-click
    const reset = () => setOpening(null);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const buy = async (planId) => {
    if (!signedIn) { navigate('/login?next=/pricing'); return; }
    setOpening(planId);
    setError('');
    try {
      const { url } = await startCheckout(planId);
      window.location.assign(url); // Razorpay's payment page
    } catch (err) {
      if (err.status === 401) { clearSession(); navigate('/login?next=/pricing'); return; }
      setError(err.message);
      setOpening(null);
    }
  };

  const monthly = plans?.find((p) => p.months === 1);

  return (
    <div className="min-h-screen py-16 px-4 md:px-8 max-w-6xl mx-auto">
      <Link to={signedIn ? '/dashboard' : '/'} className="inline-flex items-center gap-1.5 text-gray-400 hover:text-white text-sm mb-8"><ArrowLeft size={15} /> {signedIn ? 'Dashboard' : 'Home'}</Link>
      <div className="text-center mb-12">
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight mb-2 pb-2 text-gradient">Choose your plan</h1>
        <p className="text-gray-400 text-lg max-w-2xl mx-auto">Every plan unlocks the same features. Pay once for the time you want; nothing renews automatically.</p>
        {current?.active && !current.unlimited && (
          <p className="mt-4 text-accent">You’re active until {longDate(current.expiresAt)}. Anything you buy now is added after that.</p>
        )}
        {current?.unlimited && <p className="mt-4 text-accent">Gym owner accounts already have everything unlocked.</p>}
        {!enabled && <p className="mt-4 text-[#FFB020]">Online payment opens soon.</p>}
        {error && <p role="alert" className="mt-4 text-red-500">{error}</p>}
      </div>

      {!plans && !error && <p className="text-center text-accent font-bold">Loading plans…</p>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans?.map((plan, index) => {
          const saving = monthly ? Math.floor((1 - plan.amountPaise / (monthly.amountPaise * plan.months)) * 100) : 0;
          const best = plan.id === 'yearly';
          return (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1, duration: 0.4 }}
              className="rounded-3xl p-8 glass flex flex-col"
              style={best ? { borderColor: 'var(--accent)' } : undefined}
            >
              <div className="flex items-center justify-between mb-4 min-h-7">
                <h2 className="text-2xl font-bold">{plan.name}</h2>
                {saving > 0 && <span className="bg-accent/15 text-accent text-sm font-bold px-3 py-1 rounded-full">Save {saving}%</span>}
              </div>
              <p className="text-5xl font-black">{rupees(plan.amountPaise)}</p>
              <p className="text-gray-400 mt-2 mb-6">for {plan.months === 1 ? '1 month' : `${plan.months} months`}</p>
              <ul className="space-y-3 mb-8 flex-1">
                {INCLUDED.map((feature) => (
                  <li key={feature} className="flex items-center gap-3 text-gray-200"><Check size={16} className="text-accent shrink-0" /> {feature}</li>
                ))}
              </ul>
              <button
                onClick={() => buy(plan.id)}
                disabled={!enabled || Boolean(opening) || current?.unlimited}
                className={`w-full py-4 rounded-xl font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${best ? 'bg-accent text-black glow-accent-hover' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
              >
                {opening === plan.id ? 'Opening Razorpay…' : `Choose ${plan.name.toLowerCase()}`}
              </button>
            </motion.div>
          );
        })}
      </div>
      <p className="text-center text-gray-500 text-sm mt-8">{FREE}</p>
    </div>
  );
}
