// Labels, colours and small formatters shared by onboarding and the plan pages.

export const GOALS = [
  { v: 'fat_loss', l: 'Lose fat', d: 'Drop body fat steadily while keeping your muscle' },
  { v: 'muscle_gain', l: 'Build muscle', d: 'Add lean size with a small calorie surplus' },
  { v: 'recomp', l: 'Body recomposition', d: 'Lose fat and gain muscle at about the same weight' },
  { v: 'strength', l: 'Get stronger', d: 'Lift heavier on the big compound movements' },
  { v: 'endurance', l: 'Build stamina', d: 'Walk, run or cycle further with more energy' },
  { v: 'general_fitness', l: 'Stay fit & healthy', d: 'A balanced mix of strength, cardio and mobility' }
];

// Daily life outside planned workouts — the plan adds each workout's calories on top.
export const ACTIVITIES = [
  { v: 'sedentary', l: 'Mostly sitting', d: 'Desk job, little walking (under ~5,000 steps)' },
  { v: 'light', l: 'Lightly active', d: 'Some walking, on your feet part of the day' },
  { v: 'moderate', l: 'Moderately active', d: 'On your feet most of the day (~8,000–10,000 steps)' },
  { v: 'active', l: 'Very active', d: 'Physical job — retail, nursing, delivery' },
  { v: 'very_active', l: 'Extremely active', d: 'Heavy manual labour or an athlete in training' }
];

export const EXPERIENCE = [
  { v: 'beginner', l: 'Beginner', d: 'New to training, or under 6 months' },
  { v: 'intermediate', l: 'Intermediate', d: '6 months – 2 years of regular training' },
  { v: 'advanced', l: 'Advanced', d: '2+ years, comfortable with heavy compound lifts' }
];

export const EQUIPMENT = [
  { v: 'none', l: 'No equipment', d: 'Bodyweight, a chair, a backpack' },
  { v: 'home', l: 'Home kit', d: 'Dumbbells and resistance bands' },
  { v: 'gym', l: 'Full gym', d: 'Barbells, machines, cables' }
];

export const INTENSITIES = [
  { v: 'light', l: 'Light', d: 'Easy — you can chat freely the whole time' },
  { v: 'moderate', l: 'Moderate', d: 'Breathing harder — short sentences only' },
  { v: 'vigorous', l: 'Vigorous', d: 'Hard — just a few words at a time' }
];

export const DIETS = [
  { v: 'veg', l: 'Vegetarian', d: 'Dairy, no eggs or meat' },
  { v: 'nonveg', l: 'Non-vegetarian', d: 'Chicken, fish, eggs and veg' },
  { v: 'egg', l: 'Eggetarian', d: 'Vegetarian plus eggs' },
  { v: 'vegan', l: 'Vegan', d: 'No dairy, eggs or meat' },
  { v: 'jain', l: 'Jain', d: 'Vegetarian, no onion, garlic or root vegetables' }
];

export const CUISINES = [
  { v: 'mixed', l: 'Mix it up' }, { v: 'north', l: 'North Indian' }, { v: 'south', l: 'South Indian' },
  { v: 'west', l: 'West Indian' }, { v: 'east', l: 'East Indian' }
];

export const CONDITIONS = [
  { v: 'hypertension', l: 'High blood pressure' },
  { v: 'diabetes', l: 'Type 2 diabetes / prediabetes' },
  { v: 'heart', l: 'Heart condition' },
  { v: 'asthma', l: 'Asthma' },
  { v: 'knee', l: 'Knee pain' },
  { v: 'back', l: 'Lower-back pain' },
  { v: 'shoulder', l: 'Shoulder pain' },
  { v: 'pcos', l: 'PCOS' },
  { v: 'thyroid', l: 'Thyroid condition' },
  { v: 'cholesterol', l: 'High cholesterol' },
  { v: 'kidney', l: 'Kidney disease' },
  { v: 'osteoporosis', l: 'Osteoporosis' },
  { v: 'injury', l: 'Recent injury or surgery' }
];

export const ALLERGIES = [
  { v: 'dairy', l: 'Dairy / lactose' }, { v: 'gluten', l: 'Gluten' }, { v: 'nuts', l: 'Nuts' },
  { v: 'soy', l: 'Soy' }, { v: 'egg', l: 'Egg' }, { v: 'fish', l: 'Fish' }, { v: 'shellfish', l: 'Shellfish' }
];

export const SESSION_LENGTHS = [20, 30, 45, 60, 75, 90];

// Validated categorical slots (dark surface): blue, orange, aqua — identity only, never text colour.
export const MACRO_COLOR = { protein: '#338ced', carbs: '#e76624', fat: '#00a888' };

// Flag levels from the assessment, most serious first.
export const FLAG_STYLE = {
  stop: { box: 'border-[#FF4757]/50 bg-[#FF4757]/10', text: 'text-[#FF6B76]', label: 'Doctor first' },
  warning: { box: 'border-[#FFB020]/40 bg-[#FFB020]/10', text: 'text-[#FFB020]', label: 'Important' },
  caution: { box: 'border-[#FFB020]/25 bg-[#FFB020]/5', text: 'text-[#FFC85C]', label: 'Caution' },
  info: { box: 'border-white/10 bg-white/5', text: 'text-accent', label: 'Good to know' }
};

export const STATUS_STYLE = {
  ok: null,
  adjusted: { cls: 'bg-[#FFB020]/15 text-[#FFB020] border-[#FFB020]/30', label: 'Adjusted for you' },
  blocked: { cls: 'bg-[#FF4757]/15 text-[#FF6B76] border-[#FF4757]/30', label: 'Swapped for safety' }
};

// Asian-Indian BMI cut-offs (normal 18.5–22.9) — same as the server.
export function bmiPreview(heightCm, weightKg, waistCm) {
  const h = Number(heightCm) / 100;
  const w = Number(weightKg);
  if (!(h >= 1.2 && h <= 2.3 && w >= 30 && w <= 250)) return null;
  const bmi = w / (h * h);
  const band = bmi < 18.5 ? 'underweight' : bmi < 23 ? 'normal' : bmi < 25 ? 'overweight' : 'obese';
  const whtr = Number(waistCm) >= 40 ? Number(waistCm) / (h * 100) : null;
  return {
    bmi: Math.round(bmi * 10) / 10,
    band,
    healthy: [Math.round(18.5 * h * h), Math.round(22.9 * h * h)],
    whtr: whtr ? Math.round(whtr * 100) / 100 : null,
    whtrBand: whtr == null ? null : whtr < 0.5 ? 'healthy' : whtr < 0.6 ? 'increased' : 'high'
  };
}

export const BAND_COLOR = { underweight: 'text-[#FFB020]', normal: 'text-accent', overweight: 'text-[#FFB020]', obese: 'text-[#FF6B76]', healthy: 'text-accent', increased: 'text-[#FFB020]', high: 'text-[#FF6B76]' };

export const fmtRest = (sec) => (!sec ? '—' : sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec}s`);
export const fmtLitres = (ml) => `${Math.round(ml / 100) / 10} L`;
export const prescription = (ex) => (ex.kind === 'cardio' ? ex.reps : `${ex.sets} × ${ex.reps}`);
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const todayName = () => new Date().toLocaleDateString('en-US', { weekday: 'long' });

/** Workout page for a plan exercise: its camera tracker, titled with the exercise's own name. */
export const trackUrl = (ex) => `/workout/${ex.cameraId}?name=${encodeURIComponent(ex.name || '')}`;
