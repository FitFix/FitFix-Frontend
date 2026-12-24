// Sends email through Brevo's HTTPS API. SMTP is not used because Render's free
// plan blocks outgoing SMTP ports.
const isConfigured = () => Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function sendEmail({ to, subject, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'FitFix', email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject,
      htmlContent: html
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`Email provider answered ${res.status}`);
}

const sendCode = (to, code, purpose) => sendEmail({
  to,
  subject: purpose === 'reset' ? 'Reset your FitFix password' : 'Confirm your FitFix email',
  html: `<p>${purpose === 'reset' ? 'Enter this code to choose a new password:' : 'Enter this code to confirm your email:'}</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px">${code}</p>
<p>The code works for 10 minutes. If you didn't ask for it, ignore this email.</p>`
});

const sendReceipt = (to, { name, planName, amountPaise, paymentId, periodEnd }) => sendEmail({
  to,
  subject: 'Your FitFix payment was received',
  html: `<p>Hi ${escapeHtml(name)},</p>
<p>We received ₹${(amountPaise / 100).toFixed(2)} for the FitFix ${escapeHtml(planName)} plan.</p>
<p>Your access runs until <b>${periodEnd.toLocaleDateString('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' })}</b>.</p>
<p>Payment ID: ${escapeHtml(paymentId || '-')}</p>`
});

module.exports = { isConfigured, sendCode, sendReceipt };
