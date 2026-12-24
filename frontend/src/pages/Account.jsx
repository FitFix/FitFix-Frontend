import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getMe, updateMe, getPlans, syncPayments, clearSession, rupees, longDate } from '../api/account';

const inputClass = 'w-full px-4 py-3 bg-black/40 border border-gray-700/50 rounded-xl focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-white placeholder-gray-500';

export default function Account() {
  const navigate = useNavigate();
  const [me, setMe] = React.useState(null);
  const [plan, setPlan] = React.useState(null);
  const [planNames, setPlanNames] = React.useState({});
  const [message, setMessage] = React.useState(null);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    // syncPayments also picks up a payment whose confirmation arrived late
    Promise.all([getMe(), syncPayments(), getPlans()])
      .then(([user, status, { plans }]) => {
        setMe({ ...user, phone: user.phone || '' });
        setPlan(status);
        setPlanNames(Object.fromEntries(plans.map((p) => [p.id, p.name])));
      })
      .catch((err) => {
        if (err.status === 401) { clearSession(); navigate('/login?next=/account'); } else setError(err.message);
      });
  }, [navigate]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const user = await updateMe({ name: me.name, phone: me.phone });
      setMe({ ...user, phone: user.phone || '' });
      setMessage({ ok: true, text: 'Saved' });
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (error) return <div className="min-h-screen flex items-center justify-center p-4 text-center text-gray-300">{error}</div>;
  if (!me) return <div className="min-h-screen flex items-center justify-center text-accent text-lg font-bold">Loading your account…</div>;

  return (
    <div className="py-10 px-4 md:px-8 max-w-3xl mx-auto w-full space-y-6">
      <header>
        <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-gray-400 hover:text-white text-sm mb-2"><ArrowLeft size={15} /> Dashboard</Link>
        <h1 className="text-4xl font-bold tracking-tight pb-1 text-gradient">My account</h1>
      </header>

      <section className="glass rounded-3xl p-6 md:p-8">
        <h2 className="text-xl font-bold mb-3">Your plan</h2>
        {plan.unlimited ? (
          <p className="text-gray-300">Gym owner account: everything is unlocked.</p>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-gray-300">
              {plan.active && <><span className="text-accent font-bold">Active</span> until {longDate(plan.expiresAt)}</>}
              {!plan.active && plan.expiresAt && <>Ended on {longDate(plan.expiresAt)}. Camera workouts are locked.</>}
              {!plan.active && !plan.expiresAt && 'No plan yet. Camera workouts are locked.'}
            </p>
            <Link to="/pricing" className="px-5 py-3 bg-accent text-black font-bold rounded-xl text-center glow-accent-hover transition-all">
              {plan.active ? 'Add more time' : 'Choose a plan'}
            </Link>
          </div>
        )}
      </section>

      <section className="glass rounded-3xl p-6 md:p-8">
        <h2 className="text-xl font-bold mb-4">Your details</h2>
        <form onSubmit={save} className="space-y-4">
          <label className="block text-sm text-gray-400">Full name
            <input required maxLength={120} autoComplete="name" value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} className={`${inputClass} mt-2`} />
          </label>
          <label className="block text-sm text-gray-400">Phone
            <input type="tel" autoComplete="tel" placeholder="98765 43210" value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} className={`${inputClass} mt-2`} />
          </label>
          <p className="text-sm text-gray-400">Email: <span className="text-gray-200">{me.email}</span></p>
          <div className="flex items-center gap-4">
            <button disabled={saving} className="px-5 py-3 border border-gray-700 font-bold rounded-xl hover:bg-white/5 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
            {message && <span role="status" className={message.ok ? 'text-green-500 text-sm' : 'text-red-500 text-sm'}>{message.text}</span>}
          </div>
        </form>
      </section>

      <section className="glass rounded-3xl p-6 md:p-8">
        <h2 className="text-xl font-bold mb-4">Payments</h2>
        {plan.payments.length === 0 ? <p className="text-gray-500">No payments yet.</p> : (
          <ul className="divide-y divide-white/5">
            {plan.payments.map((p) => (
              <li key={p._id} className="py-4 flex justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-bold">{planNames[p.planId] || p.planId}</p>
                  <p className="text-sm text-gray-400">{longDate(p.periodStart)} to {longDate(p.periodEnd)}</p>
                  <p className="text-xs text-gray-500 break-all">Paid {longDate(p.paidAt)} · {p.razorpayPaymentId}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold">{rupees(p.amountPaise)}</p>
                  {p.status === 'refunded' && <p className="text-sm text-[#FFB020]">Refunded</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
