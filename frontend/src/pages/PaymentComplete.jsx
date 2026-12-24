import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import { syncPayments, longDate } from '../api/account';

const TRIES = 8;
const WAIT_MS = 2500;

// Razorpay sends buyers back here. The address proves nothing by itself, so we
// ask our server, which asks Razorpay.
export default function PaymentComplete() {
  const [linkStatus] = React.useState(() => new URLSearchParams(window.location.search).get('razorpay_payment_link_status'));
  const [plan, setPlan] = React.useState(null);
  const [waiting, setWaiting] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    (async () => {
      for (let i = 0; active && i < TRIES; i++) {
        try {
          const status = await syncPayments();
          // A renewal is active already, so look for a payment from the last few minutes
          const fresh = status.payments.some((p) => p.status === 'paid' && Date.now() - new Date(p.paidAt) < 15 * 60 * 1000);
          if (active && status.active && fresh) { setPlan(status); break; }
        } catch (err) {
          if (err.status === 401) break;
        }
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      }
      if (active) setWaiting(false);
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 text-center">
      <div className="glass rounded-3xl p-10 max-w-md" role="status">
        <div className="p-4 bg-accent/10 rounded-2xl text-accent inline-flex mb-4">
          {plan ? <CheckCircle2 size={32} /> : <Clock size={32} />}
        </div>
        {plan ? (
          <>
            <h1 className="text-2xl font-bold mb-2">Payment received</h1>
            <p className="text-gray-400 mb-6">Camera workouts are unlocked until {longDate(plan.expiresAt)}.</p>
            <Link to="/exercises" className="inline-block px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all">Start a workout</Link>
          </>
        ) : waiting ? (
          <>
            <h1 className="text-2xl font-bold mb-2">Confirming your payment…</h1>
            <p className="text-gray-400">This usually takes a few seconds.</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold mb-2">{linkStatus === 'paid' ? 'Still confirming' : 'No payment yet'}</h1>
            <p className="text-gray-400 mb-6">
              If money left your account, your plan will unlock as soon as Razorpay confirms it. Please don’t pay again; check your account page in a few minutes.
            </p>
            <Link to="/account" className="inline-block px-6 py-3 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all">Go to my account</Link>
          </>
        )}
      </div>
    </div>
  );
}
