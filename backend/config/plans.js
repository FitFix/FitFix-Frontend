// The ONLY place plan prices live. Amounts are in paise (₹1 = 100), which is
// what Razorpay charges in. The browser only ever sends a plan id, never a price.
const PLANS = [
  { id: 'monthly', name: 'Monthly', months: 1, amountPaise: 9900 },
  { id: 'quarterly', name: 'Quarterly', months: 3, amountPaise: 19900 },
  { id: 'yearly', name: 'Yearly', months: 12, amountPaise: 69900 }
];

const getPlan = (id) => PLANS.find((plan) => plan.id === id) || null;

/** Calendar months in UTC, clamped to month end: 31 Jan + 1 month = 28/29 Feb, not 3 Mar. */
function addMonths(date, months) {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

module.exports = { PLANS, getPlan, addMonths };
