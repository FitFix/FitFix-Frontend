# Accounts, plans and payments

Everything is stored in the existing MongoDB database. The website needs no new settings; everything below goes in the **backend's** environment (Render → your service → Environment, and `backend/.env` on your computer).

## How it works

1. Someone signs up by email or with Google. A `users` record is created with no free access.
2. They pick a plan. The backend looks up the price, creates a `payments` record and sends them to Razorpay's payment page.
3. Razorpay tells the backend about the payment (webhook). The backend also asks Razorpay directly when the buyer returns, in case that message is late.
4. The payment is marked `paid` and `users.subscriptionExpiry` is moved forward, both in one step. A repeated message never adds time twice.
5. Every camera-workout request compares `subscriptionExpiry` with the current time, so access closes by itself. No scheduled job is needed.

| Where | What it holds |
|---|---|
| `users.subscriptionExpiry` | When access ends. Gym admins can also extend it from the admin panel |
| `users.planId` | The last plan bought online |
| `payments` | Every checkout: plan, amount, status, Razorpay IDs, start and end of the time bought |

**Change prices** in `backend/config/plans.js` (in paise: 9900 = ₹99). The website picks them up automatically.

**Good to know**
- Renewing early adds to the time left.
- Plans are one-time payments. Nothing is charged automatically.
- A full refund made in the Razorpay Dashboard takes back the time it bought. A partial refund does not.
- The workout and diet plan, and past progress, stay open without a plan.
- Someone mid-workout when their plan ends has one hour to finish and save it.
- Pose tracking runs in the visitor's browser. The backend refuses the exercise list, server analysis and saving without a plan, but a skilled person could still run the tracking code on their own computer.

## 1. JWT_SECRET

Must be 32 characters or longer or the backend won't start. Generate one:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 2. Google sign-in

1. In console.cloud.google.com, create a project and open **Google Auth Platform** → Get started. Choose Audience: **External**.
2. **Clients** → Create client → **Web application**. Under **Authorised JavaScript origins** add `https://fitfix-rouge.vercel.app`, `http://localhost:5173` and `http://localhost`. No redirect address is needed.
3. Copy the client ID into `GOOGLE_CLIENT_ID`. The client secret is not used.
4. **Audience** → **Publish app**, otherwise only listed test users can sign in.

## 3. Emails (sign-up codes, password reset, receipts)

1. Create an account at brevo.com and verify the sender address you want to use.
2. Create an API key. Set `BREVO_API_KEY` and `EMAIL_FROM` (the verified address).

Until this is set, sign-ups work without confirming the email, and "Forgot password" is hidden.

## 4. Razorpay: test first

1. In the Razorpay Dashboard switch to **Test mode** → Account & Settings → API Keys. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. Make up a long random text for `RAZORPAY_WEBHOOK_SECRET`.
3. Account & Settings → Webhooks → add `https://fitfix-backend.onrender.com/api/billing/webhook` with the same secret. Tick `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled` and `refund.processed`.
4. Check that `FRONTEND_URL` is `https://fitfix-rouge.vercel.app`. Buyers are sent back there.
5. Buy a plan with Razorpay's test payment details and check that it unlocks and appears on the account page.

**Going live:** complete Razorpay's KYC, then switch to Live mode and repeat steps 1 to 3. Test and Live have separate keys and webhooks. Razorpay also expects Privacy, Terms, Refund and Contact pages on the site.

If the same Razorpay account serves other websites, each webhook receives everyone's events. FitFix ignores payments it didn't create.

## Tests

From `backend/`:

```powershell
npm test
```

Runs the real API against a throwaway database with stand-ins for Razorpay, Google and email. The first run downloads MongoDB (about 880 MB).
