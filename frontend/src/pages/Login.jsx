import React from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { motion } from 'framer-motion';
import GoogleButton from '../components/GoogleButton';
import {
  getAuthConfig, login, register, verifyEmail, forgotPassword, resetPassword, googleLogin, saveSession, safeNext
} from '../api/account';

const inputClass = 'w-full px-4 py-3 bg-black/40 border border-gray-700/50 rounded-xl focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-white placeholder-gray-500';
const labelClass = 'block text-sm font-medium mb-2 text-gray-400';

const TITLES = { login: 'Welcome Back', register: 'Create Account', code: 'Check Your Email', forgot: 'Reset Password', reset: 'Choose a New Password' };
const BUTTONS = { login: 'Start Training', register: 'Create Account', code: 'Confirm Email', forgot: 'Email Me a Code', reset: 'Save Password' };

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  // login | register | code (confirm sign-up) | forgot | reset (code + new password)
  const [mode, setMode] = React.useState('login');
  const [config, setConfig] = React.useState({ googleClientId: null, emailCodes: false });
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [code, setCode] = React.useState('');
  const [adminToken, setAdminToken] = React.useState('');
  const [gymName, setGymName] = React.useState('');
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    getAuthConfig().then(setConfig).catch(() => {}); // email login still works without it
  }, []);

  const isRegister = mode === 'register';

  const go = (next) => {
    setMode(next);
    setCode('');
    setError('');
    setNotice('');
  };

  const finish = (data) => {
    saveSession(data);
    const from = location.state?.from;
    const next = safeNext(new URLSearchParams(location.search).get('next')) || safeNext(from && from.pathname + from.search);
    navigate(data.role === 'admin' ? '/admin' : next || '/dashboard', { replace: true });
  };

  const run = async (action) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitCredentials = async () => {
    const data = isRegister
      ? await register({ name, phone, email, password, adminToken, gymName })
      : await login({ email, password });
    if (data.needsCode) go('code');
    else finish(data);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    run(async () => {
      if (mode === 'code') finish(await verifyEmail({ email, password, code }));
      else if (mode === 'forgot') { await forgotPassword(email); setPassword(''); go('reset'); }
      else if (mode === 'reset') finish(await resetPassword({ email, password, code }));
      else await submitCredentials();
    });
  };

  const resend = () => run(async () => {
    if (mode === 'code') await login({ email, password });
    else await forgotPassword(email);
    setNotice('If a minute has passed since the last email, a new code is on its way.');
  });

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 relative overflow-hidden bg-background">
      {/* Background glowing orbs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-accent/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-120 h-120 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-8 z-10"
      >
        <Link
          to="/"
          aria-label="Back to FitFix home page"
          title="Back to home"
          className="flex items-center gap-3 transition-opacity hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent rounded-lg"
        >
          <Activity size={48} className="text-accent" />
          <h1 className="text-4xl font-bold tracking-tight">FitFix<span className="text-accent text-glow">AI</span></h1>
        </Link>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.2, duration: 0.5 }}
        className="w-full max-w-md glass rounded-2xl shadow-2xl p-8 z-10 relative"
      >
        <div className="absolute inset-0 border border-white/5 rounded-2xl pointer-events-none" />
        <h2 className="text-2xl font-semibold mb-6 text-gradient">{TITLES[mode]}</h2>

        {config.googleClientId && (mode === 'login' || isRegister) && (
          <>
            <GoogleButton clientId={config.googleClientId} onCredential={(credential) => run(async () => finish(await googleLogin(credential)))} />
            <div className="flex items-center gap-4 my-6 text-gray-500 text-sm">
              <span className="h-px flex-1 bg-white/10" /> or use email <span className="h-px flex-1 bg-white/10" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div role="alert" className="bg-red-500/10 border border-red-500/50 text-red-500 p-3 rounded-lg text-sm text-center">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="bg-green-500/10 border border-green-500/50 text-green-500 p-3 rounded-lg text-sm text-center">
              {notice}
            </div>
          )}
          {mode === 'code' && <p className="text-sm text-gray-400">We sent a 6-digit code to <span className="text-white">{email}</span>. It works for 10 minutes.</p>}
          {mode === 'forgot' && <p className="text-sm text-gray-400">Enter your account’s email and we’ll send you a code.</p>}
          {mode === 'reset' && <p className="text-sm text-gray-400">If <span className="text-white">{email}</span> has an account, a 6-digit code is on its way.</p>}

          {isRegister && (
            <>
              <div>
                <label htmlFor="name" className={labelClass}>Full Name</label>
                <input id="name" type="text" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="John Doe" />
              </div>
              <div>
                <label htmlFor="phone" className={labelClass}>Phone <span className="text-gray-600 text-xs">(Optional)</span></label>
                <input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="98765 43210" />
              </div>
            </>
          )}

          {(mode === 'login' || isRegister || mode === 'forgot') && (
            <div>
              <label htmlFor="email" className={labelClass}>Email Address</label>
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="athlete@fitfix.com" />
            </div>
          )}

          {(mode === 'code' || mode === 'reset') && (
            <div>
              <label htmlFor="code" className={labelClass}>6-digit code</label>
              <input id="code" type="text" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} title="The 6 digits from the email" value={code} onChange={(e) => setCode(e.target.value)} className={`${inputClass} text-center text-2xl tracking-[0.4em]`} placeholder="000000" />
            </div>
          )}

          {(mode === 'login' || isRegister || mode === 'reset') && (
            <div>
              <label htmlFor="password" className={labelClass}>{mode === 'reset' ? 'New Password' : 'Password'}</label>
              <input
                id="password" type="password" required minLength={mode === 'login' ? undefined : 8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass}
                placeholder={mode === 'login' ? '••••••••' : 'At least 8 characters'}
              />
              {mode === 'login' && config.emailCodes && (
                <button type="button" onClick={() => go('forgot')} className="mt-2 text-sm text-gray-400 hover:text-accent">Forgot password?</button>
              )}
            </div>
          )}

          {isRegister && (
            <>
              <div>
                <label className="block text-sm font-medium mb-2 text-gray-400">
                  Admin Access Token <span className="text-gray-600 text-xs">(Optional - to become Gym Owner)</span>
                </label>
                <input
                  type="password"
                  value={adminToken}
                  onChange={(e) => setAdminToken(e.target.value)}
                  className="w-full px-4 py-3 bg-black/40 border border-gray-700/50 rounded-xl focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-white placeholder-gray-500"
                  placeholder="Enter token if you are a gym owner"
                />
              </div>

              {adminToken && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="space-y-2"
                >
                  <label className="block text-sm font-medium mb-2 text-gray-400">Gym Name</label>
                  <input
                    type="text"
                    value={gymName}
                    onChange={(e) => setGymName(e.target.value)}
                    className="w-full px-4 py-3 bg-black/40 border border-gray-700/50 rounded-xl focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-white placeholder-gray-500"
                    placeholder="e.g. Iron Paradise Gym"
                  />
                </motion.div>
              )}
            </>
          )}

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={busy}
            className="w-full py-3 mt-6 bg-accent text-black font-bold rounded-xl glow-accent-hover transition-all disabled:opacity-60"
          >
            {busy ? 'Please wait…' : BUTTONS[mode]}
          </motion.button>
        </form>

        <div className="mt-6 text-center space-y-3">
          {(mode === 'code' || mode === 'reset') && (
            <button type="button" disabled={busy} onClick={resend} className="block mx-auto text-gray-400 text-sm hover:text-accent transition-colors">
              Send the code again
            </button>
          )}
          <button
            type="button"
            onClick={() => go(mode === 'login' ? 'register' : 'login')}
            className="text-gray-400 text-sm hover:text-accent transition-colors"
          >
            {mode === 'login' ? "Don't have an account? Sign Up" : isRegister ? 'Already have an account? Sign In' : 'Back to sign in'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
