import { API_BASE_URL } from '../config';

// Sign-in, profile, plans and payments. Errors carry the server's message.
async function request(method, path, body) {
  const token = localStorage.getItem('token');
  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error('Could not reach FitFix. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

export const getAuthConfig = () => request('GET', '/api/auth/config');
export const login = (body) => request('POST', '/api/auth/login', body);
export const register = (body) => request('POST', '/api/auth/register', body);
export const verifyEmail = (body) => request('POST', '/api/auth/verify-email', body);
export const forgotPassword = (email) => request('POST', '/api/auth/forgot-password', { email });
export const resetPassword = (body) => request('POST', '/api/auth/reset-password', body);
export const googleLogin = (credential) => request('POST', '/api/auth/google', { credential });
export const getMe = () => request('GET', '/api/auth/me');
export const updateMe = (body) => request('PUT', '/api/auth/me', body);

export const getPlans = () => request('GET', '/api/billing/plans');
export const getPlanStatus = () => request('GET', '/api/billing/me');
export const startCheckout = (planId) => request('POST', '/api/billing/checkout', { planId });
export const syncPayments = () => request('POST', '/api/billing/sync');

export function saveSession(data) {
  localStorage.setItem('token', data.token);
  localStorage.setItem('user', JSON.stringify(data));
}
export function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

/** Only ever send people to a page on this site after signing in. */
export const safeNext = (path) =>
  (typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : null);

export const rupees = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);
export const longDate = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
