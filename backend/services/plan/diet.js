// 7-day diet chart generator — pure, deterministic.
//
// 1. Resolve every meal template for this person: swap ingredients for their
//    diet, allergies and conditions (paneer→tofu for vegans, white→brown rice
//    for diabetes, roti→jowar roti for gluten-free, ghee→oil for cholesterol…)
//    and drop dishes that can't be adapted.
// 2. For each day pick dishes per meal slot (rotation for variety, cuisine
//    preference, no repeats on consecutive days).
// 3. Solve portions in real household units (roti, katori, eggs, grams, tsp)
//    with a greedy search that lands the day on its calorie, protein, fat and
//    carb targets while keeping each meal near its share of the day.
// 4. If protein still falls short, add a protein add-on from the person's own
//    allowed foods. Then build a weekly grocery list.

const { FOODS, DIET_ALLOWS } = require('../../data/foods');
const { MEAL_TEMPLATES } = require('../../data/mealTemplates');
const { clamp, sum, hash01, DAY_NAMES } = require('./util');

const SLOT_PLANS = {
  3: [['breakfast', 0.30], ['lunch', 0.38], ['dinner', 0.32]],
  4: [['breakfast', 0.25], ['lunch', 0.33], ['snack', 0.14], ['dinner', 0.28]],
  5: [['breakfast', 0.22], ['midmorning', 0.10], ['lunch', 0.30], ['snack', 0.12], ['dinner', 0.26]]
};
const SLOT_LABEL = { preworkout: 'Pre-workout', breakfast: 'Breakfast', midmorning: 'Mid-morning', lunch: 'Lunch', snack: 'Evening snack', dinner: 'Dinner', boost: 'Protein add-on', extra: 'Extra snack' };
const SLOT_TIME = { breakfast: '08:00', midmorning: '11:00', lunch: '13:30', snack: '17:00', dinner: '20:30', boost: '16:00' };
const POOL_OF = { breakfast: 'breakfast', midmorning: 'snack', lunch: 'lunch', snack: 'snack', dinner: 'dinner', preworkout: 'preworkout', boost: 'snack' };

// ---------------- preferences & swaps ----------------
function dietPrefs(a) {
  const n = a.n;
  const x = a.safety.ctx;
  const allergens = new Set(n.allergies);
  return {
    diet: n.dietPreference,
    allows: DIET_ALLOWS[n.dietPreference] || DIET_ALLOWS.veg,
    jain: n.dietPreference === 'jain',
    dairyFree: n.dietPreference === 'vegan' || allergens.has('dairy'),
    allergens,
    lowGI: x.diabetes || x.pcos,
    lowSat: x.cholesterol,
    kidney: x.kidney,
    allowSupp: n.allowSupplements && !x.kidney && !x.pregnant && !x.teen,
    region: n.cuisine
  };
}

// Substitution rules, applied in order. Each returns undefined (rule doesn't
// apply), null (drop the food) or the id of a substitute.
const RULES = [
  (f, p) => (p.dairyFree && f.al.includes('dairy') ? ({ milk: 'soy_milk', paneer: 'tofu', ghee: 'oil', whey: 'pea_protein' }[f.id] || null) : undefined),
  (f, p) => (p.allergens.has('soy') && f.al.includes('soy') ? (p.dairyFree ? null : ({ tofu: 'paneer', soy_milk: 'milk' }[f.id] || null)) : undefined),
  (f, p) => (p.allergens.has('gluten') && f.al.includes('gluten') ? ({ roti: 'jowar_roti' }[f.id] || null) : undefined),
  (f, p) => (p.allergens.has('nuts') && f.al.includes('nuts') ? 'pumpkin_seeds' : undefined),
  (f, p) => (f.al.some((al) => ['egg', 'fish', 'shellfish'].includes(al) && p.allergens.has(al)) ? null : undefined),
  (f, p) => (p.lowGI && f.gi === 'high' ? ({ rice_white: 'rice_brown' }[f.id] || null) : undefined),
  (f, p) => (p.lowSat && f.sat && f.id !== 'paneer' ? ({ ghee: 'oil', coconut_chutney: 'mint_chutney' }[f.id] || null) : undefined),
  (f, p) => (p.jain && f.root ? null : undefined),
  (f, p) => (f.supp && !p.allowSupp ? null : undefined),
  (f, p) => (!p.allows.includes(f.diet) ? null : undefined)
];

// Returns { id, factor } (possibly a substitute) or null to drop the food.
function swapFood(id, prefs) {
  let cur = id;
  let factor = 1;
  for (let guard = 0; guard < 5; guard++) {
    const f = FOODS[cur];
    let next = cur;
    for (const rule of RULES) {
      const r = rule(f, prefs);
      if (r === undefined || r === cur) continue;
      if (r === null) return null;
      next = r;
      break;
    }
    if (next === cur) return { id: cur, factor };
    if (cur === 'peanut_butter' && next === 'pumpkin_seeds') factor *= 10; // 1 tbsp → 10 g
    cur = next;
  }
  return { id: cur, factor };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function renameDish(name, from, to) {
  if (!from.short || !to.short || from.short.toLowerCase() === to.short.toLowerCase()) return name;
  return name.replace(new RegExp(`\\b${escapeRe(from.short)}\\b`, 'gi'), (m) => (m[0] === m[0].toUpperCase() ? to.short[0].toUpperCase() + to.short.slice(1) : to.short.toLowerCase()));
}

// "Moong dal khichdi with curd & salad" → "Moong dal khichdi with salad" when the curd is dropped.
const DROP_ALIASES = { curd: ['curd', 'raita'], buttermilk: ['buttermilk', 'chaas'], ghee: ['ghee'] };
function dropFromName(name, food) {
  let out = name;
  for (const w of DROP_ALIASES[food.id] || [food.short]) {
    const word = escapeRe(w);
    out = out.replace(new RegExp(`\\s+with\\s+${word}\\s*(?:&|and)\\s+`, 'i'), ' with ')
      .replace(new RegExp(`\\s*(?:,|&|\\band\\b|\\+)\\s*${word}\\b`, 'i'), '')
      .replace(new RegExp(`\\s+with\\s+${word}\\b`, 'i'), '');
  }
  return out;
}

// Very large energy needs (big athletes, 130 kg+ bodies) get proportionally
// bigger staple/fat portions; protein foods keep their normal ceilings.
const maxFor = (f, role, capMul = 1) => (role === 'C' || role === 'F' ? f.max * capMul : f.max);
const snap = (q, f, role, capMul) => clamp(Math.round(q / f.step) * f.step, f.min, maxFor(f, role, capMul));

function resolveTemplate(t, prefs) {
  if (prefs.jain && t.jain === false) return null;
  if (prefs.lowGI && t.gi === 'high') return null;
  let name = t.name;
  let droppedRoot = false;
  const items = [];
  for (const [fid, q, role, opt] of t.items) {
    const sw = swapFood(fid, prefs);
    if (!sw && prefs.jain && FOODS[fid].root) droppedRoot = true;
    if (!sw) {
      if (opt || role === 'X' || role === 'V' || role === 'F') { name = dropFromName(name, FOODS[fid]); continue; }
      return null;
    }
    if (sw.id !== fid) name = renameDish(name, FOODS[fid], FOODS[sw.id]);
    const existing = items.find((i) => i.food === sw.id);
    if (existing) { existing.q = snap(existing.q + q * sw.factor, FOODS[sw.id]); continue; }
    items.push({ food: sw.id, q: snap(q * sw.factor, FOODS[sw.id]), role });
  }
  // High cholesterol: at most one yolk per dish — the rest become whites.
  if (prefs.lowSat) {
    const egg = items.find((i) => i.food === 'egg');
    if (egg && egg.q > 1) {
      const whites = (egg.q - 1) * 2;
      egg.q = 1;
      const w = items.find((i) => i.food === 'egg_white');
      if (w) w.q = snap(w.q + whites, FOODS.egg_white); else items.push({ food: 'egg_white', q: snap(whites, FOODS.egg_white), role: 'P' });
    }
  }
  if (!items.some((i) => i.role === 'P' || i.role === 'C')) return null;
  const cooked = t.items.some(([fid]) => fid === 'oil' || fid === 'ghee');
  if (prefs.jain && (cooked || droppedRoot)) name += ' (no onion/garlic)';
  const level = items.some((i) => FOODS[i.food].diet === 'nonveg') ? 'nonveg' : items.some((i) => FOODS[i.food].diet === 'egg') ? 'egg' : 'veg';
  return { id: t.id, name, slots: t.slots, region: t.region, prep: t.prep || null, weeklyMax: t.weeklyMax || null, level, items };
}

function buildPools(prefs) {
  const pools = { breakfast: [], lunch: [], dinner: [], snack: [], preworkout: [] };
  for (const t of MEAL_TEMPLATES) {
    const r = resolveTemplate(t, prefs);
    if (!r) continue;
    for (const s of r.slots) pools[s].push(r);
  }
  // Kidney disease: leave out protein-dense dishes (soya, paneer, meat, egg-heavy)
  // wherever enough lighter options remain.
  if (prefs.kidney) {
    for (const s of Object.keys(pools)) {
      const sorted = [...pools[s]].sort((p, q) => proteinDensity(p) - proteinDensity(q));
      const keep = Math.max(sorted.filter((t) => proteinDensity(t) < 4.2).length, Math.min(sorted.length, 3));
      pools[s] = sorted.slice(0, keep);
    }
  }
  return pools;
}

// ---------------- nutrition helpers ----------------
const VISIBLE_FAT = new Set(['oil', 'ghee']);
const tot = (items) => {
  const t = { k: 0, p: 0, c: 0, f: 0, fb: 0, vf: 0, sf: 0 };
  for (const i of items) {
    const f = FOODS[i.food];
    t.k += f.k * i.q; t.p += f.p * i.q; t.c += f.c * i.q; t.f += f.f * i.q; t.fb += f.fb * i.q; t.sf += f.sf * i.q;
    if (VISIBLE_FAT.has(i.food)) t.vf += i.q;
  }
  return t;
};
const proteinDensity = (tpl) => { const t = tot(tpl.items); return t.k ? (t.p * 100) / t.k : 0; };
// Share of a dish's energy from saturated fat (ICMR-NIN: keep the day under 10%).
const satShare = (tpl) => { const t = tot(tpl.items); return t.k ? (t.sf * 9) / t.k : 0; };
// Smallest version of a dish (every scalable item at its minimum portion).
const minKcal = (tpl) => sum(tpl.items, (i) => FOODS[i.food].k * (i.role === 'X' ? i.q : FOODS[i.food].min));
const maxKcal = (tpl, capMul = 1) => sum(tpl.items, (i) => FOODS[i.food].k * (i.role === 'X' ? i.q : maxFor(FOODS[i.food], i.role, capMul)));

// ---------------- template choice ----------------
function chooseTemplate(pool, slot, dayIdx, st, todayIds, todayMains, a, kT = 0, capMul = 1, pdHi = Infinity) {
  if (!pool.length) return null;
  const region = a.n.cuisine;
  const proteinWeight = a.safety.ctx.kidney ? -0.15 : slot === 'preworkout' ? 0 : 0.12;
  const diet = a.n.dietPreference;
  let best = null;
  for (const t of pool) {
    if (todayIds.has(t.id)) continue;
    const uses = st.uses.get(t.id) || [];
    if (t.weeklyMax && uses.length >= t.weeklyMax) continue;
    let s = 0;
    if (region !== 'mixed') s += t.region === region ? 3 : t.region === 'any' ? 1.5 : 0;
    else s += t.region === 'any' ? 0.5 : 0;
    // Prefer protein-rich dishes, but not beyond the day's own protein ratio —
    // small, very active or underweight people need ~8% of calories from
    // protein, and filling them up on paneer and tofu leaves no room for the
    // rice and roti their energy needs.
    const d = proteinDensity(t);
    s += proteinWeight > 0 ? proteinWeight * Math.min(d, pdHi) - 0.15 * Math.max(0, d - pdHi) : proteinWeight * d;
    // Paneer-, ghee- and coconut-heavy dishes push saturated fat over the limit.
    s -= 12 * Math.max(0, satShare(t) - (a.safety.ctx.cholesterol ? 0.07 : 0.1));
    // Pre-workout: light and carb-led (banana, dates, toast) — not a protein meal.
    if (slot === 'preworkout') s += t.slots.includes('preworkout') ? 4 : -tot(t.items).p / 10;
    // They chose non-veg / eggs — make sure those foods actually show up.
    if (diet === 'nonveg' && t.level === 'nonveg') s += 1.5;
    if ((diet === 'nonveg' || diet === 'egg') && t.level === 'egg') s += 1;
    if (uses.includes(dayIdx - 1)) s -= 8;
    if (uses.includes(dayIdx - 2)) s -= 4;
    s -= 1.5 * uses.length;
    const main = t.items.find((i) => i.role === 'P');
    if (main && todayMains.has(main.food)) s -= 3;
    // Dish must be able to shrink/grow to this meal's calories.
    if (kT > 0) {
      const lo = minKcal(t);
      const hi = maxKcal(t, capMul);
      if (lo > 1.1 * kT) s -= 6 * (lo / kT - 1);
      if (hi < 0.9 * kT) s -= 6 * (kT / hi - 1);
    }
    s += hash01(`${t.id}:${dayIdx}:${slot}`) * 1.2;
    if (!best || s > best.s) best = { t, s };
  }
  return best ? best.t : pool[dayIdx % pool.length];
}

// ---------------- portion solver ----------------
function scaleMeal(meal, capMul = 1) {
  const items = meal.items;
  const P = items.filter((i) => i.role === 'P');
  if (P.length && meal.pT > 0) {
    const t = tot(items);
    const pP = sum(P, (i) => FOODS[i.food].p * i.q);
    if (pP > 0) {
      const f = clamp((meal.pT - (t.p - pP)) / pP, 0.5, 3);
      P.forEach((i) => { i.q = snap(i.q * f, FOODS[i.food], i.role, capMul); });
    }
  }
  const C = items.filter((i) => i.role === 'C');
  const scal = C.length ? C : items.filter((i) => i.role === 'P' || i.role === 'F');
  const t = tot(items);
  const kS = sum(scal, (i) => FOODS[i.food].k * i.q);
  if (kS > 0) {
    const f = clamp((meal.kT - (t.k - kS)) / kS, 0.4, 3.5);
    scal.forEach((i) => { i.q = snap(i.q * f, FOODS[i.food], i.role, capMul); });
  }
}

function dayError(T, tg, meals, kidney) {
  const dk = (T.k - tg.kcal) / tg.kcal;
  // ICMR-NIN: ~25–30 g visible fat (5–6 tsp) a day at 2000 kcal; fibre above
  // ~60 g causes bloating — both are soft limits.
  const oilCap = Math.max(4, Math.round((tg.kcal / 2000) * 6));
  const fibCap = Math.max(45, tg.kcal / 40);
  let soft = 0;
  if (T.vf > oilCap) soft += (T.vf - oilCap) * 0.04;
  if (T.fb > fibCap) soft += ((T.fb - fibCap) / fibCap) ** 2 * 3;
  if (tg.sfMax && T.sf > tg.sfMax) soft += ((T.sf - tg.sfMax) / tg.sfMax) ** 2 * 6;
  const dp = (T.p - tg.protein) / Math.max(1, tg.protein);
  // Protein above target is harmless for healthy people up to ~2 g/kg (ISSN) —
  // only penalise beyond that band, so calories are never sacrificed to trim it.
  const hi = kidney ? tg.protein : tg.proteinHi || 1.2 * tg.protein;
  const dpOver = Math.max(0, (T.p - hi) / Math.max(1, tg.protein));
  const df = (T.f - tg.fat) / Math.max(1, tg.fat);
  const dc = tg.carbs > 0 ? (T.c - tg.carbs) / tg.carbs : 0;
  // Calories are the lever for every goal: past ±5% they dominate everything
  // else, so a hard-to-reach protein target can't drag the day over budget.
  const ak = Math.abs(dk);
  let e = dk * dk * 10 + (ak > 0.05 ? (ak - 0.05) ** 2 * 60 : 0) + df * df * 2 + dc * dc * 0.5;
  e += dp < 0 ? dp * dp * (kidney ? 0.5 : 8) : dpOver * dpOver * (kidney ? 3 : 1.5);
  let dev = 0;
  for (const m of meals) {
    if (!m.kT) continue;
    const k = tot(m.items).k;
    dev += ((k - m.kT) / m.kT) ** 2;
  }
  return e + soft + (dev / Math.max(1, meals.length)) * 0.6;
}

function optimizeDay(meals, tg, kidney, capMul = 1) {
  let T = tot(meals.flatMap((m) => m.items));
  let E = dayError(T, tg, meals, kidney);
  for (let iter = 0; iter < 160; iter++) {
    let best = null;
    for (const m of meals) {
      for (const it of m.items) {
        if (!['P', 'C', 'F'].includes(it.role)) continue;
        const f = FOODS[it.food];
        for (const dir of [1, -1]) {
          const nq = Math.round((it.q + dir * f.step) * 100) / 100;
          if (nq < f.min - 1e-9 || nq > maxFor(f, it.role, capMul) + 1e-9) continue;
          const old = it.q;
          it.q = nq;
          const dq = nq - old;
          const T2 = { k: T.k + f.k * dq, p: T.p + f.p * dq, c: T.c + f.c * dq, f: T.f + f.f * dq, fb: T.fb + f.fb * dq, sf: T.sf + f.sf * dq, vf: T.vf + (VISIBLE_FAT.has(it.food) ? dq : 0) };
          const e = dayError(T2, tg, meals, kidney);
          it.q = old;
          if (e < E - 1e-7 && (!best || e < best.e)) best = { it, nq, e, T2 };
        }
      }
    }
    if (!best) break;
    best.it.q = best.nq;
    T = best.T2;
    E = best.e;
  }
  return T;
}

// ---------------- formatting ----------------
const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
function fmtQty(q) {
  const whole = Math.floor(q + 1e-9);
  const frac = Math.round((q - whole) * 100) / 100;
  if (!frac) return String(whole);
  const sym = FRACTIONS[frac];
  if (!sym) return String(Math.round(q * 10) / 10);
  return whole ? `${whole}${sym}` : sym;
}
function qtyText(f, q) {
  if (f.kind === 'weight') return `${Math.round(q)} ${f.unit}`;
  const unit = q > 1 ? f.plural : f.unit;
  const grams = f.unit === 'katori' ? ` (${Math.round(q * f.unitG)} g)` : '';
  return `${fmtQty(q)} ${unit}${grams}`;
}

function mealOut(m, prefs) {
  const items = m.items.filter((i) => i.q > 0).map((i) => {
    const f = FOODS[i.food];
    return {
      food: i.food,
      name: prefs.jain && f.jainName ? f.jainName : f.name,
      qty: i.q,
      text: qtyText(f, i.q),
      grams: Math.round(f.kind === 'weight' ? i.q : i.q * f.unitG),
      kcal: Math.round(f.k * i.q),
      protein: Math.round(f.p * i.q * 10) / 10,
      carbs: Math.round(f.c * i.q),
      fat: Math.round(f.f * i.q * 10) / 10,
      satFat: Math.round(f.sf * i.q * 10) / 10
    };
  });
  const t = tot(m.items);
  return {
    slot: SLOT_LABEL[m.slot].toLowerCase(), slotKey: m.slot, label: SLOT_LABEL[m.slot], time: m.time,
    name: m.tpl.name, prep: m.tpl.prep, tags: m.tags,
    items,
    kcal: Math.round(t.k), protein: Math.round(t.p), carbs: Math.round(t.c), fat: Math.round(t.f), fiber: Math.round(t.fb), satFat: Math.round(t.sf * 10) / 10
  };
}

// ---------------- day builder ----------------
function slotsForDay(a, isTraining, kcal) {
  const lowCal = kcal < 1500;
  const plan = SLOT_PLANS[lowCal ? Math.min(4, a.n.mealsPerDay) : a.n.mealsPerDay] || SLOT_PLANS[4];
  const slots = plan.map(([slot, share]) => ({ slot, share, time: SLOT_TIME[slot], tags: [] }));
  if (!isTraining) return slots;
  const morning = a.n.workoutTime === 'morning';
  if (lowCal) {
    // Small calorie budgets: train 1–2 h after a regular meal instead of adding one.
    const s = morning ? slots.find((x) => x.slot === 'breakfast') : (slots.find((x) => x.slot === 'snack') || slots.find((x) => x.slot === 'dinner'));
    if (s && s.slot === 'snack') { s.slot = 'preworkout'; s.time = '17:30'; s.tags.push('pre-workout'); }
    const post = morning ? slots.find((x) => x.slot === 'breakfast') : slots.find((x) => x.slot === 'dinner');
    if (post) { post.tags.push('post-workout'); post.proteinBias = 0.05; if (morning) post.time = '08:30'; }
    return slots;
  }
  if (morning) {
    slots.forEach((s) => { s.share *= 0.94; });
    slots.unshift({ slot: 'preworkout', share: 0.06, time: '06:30', tags: ['pre-workout'] });
    const bf = slots.find((s) => s.slot === 'breakfast');
    bf.tags.push('post-workout'); bf.time = '08:30'; bf.proteinBias = 0.05;
  } else {
    const snack = slots.find((s) => s.slot === 'snack');
    if (snack) { snack.slot = 'preworkout'; snack.time = '17:30'; snack.tags.push('pre-workout'); }
    else {
      slots.forEach((s) => { s.share *= 0.94; });
      slots.splice(slots.findIndex((s) => s.slot === 'dinner'), 0, { slot: 'preworkout', share: 0.06, time: '17:30', tags: ['pre-workout'] });
    }
    const dn = slots.find((s) => s.slot === 'dinner');
    dn.tags.push('post-workout'); dn.proteinBias = 0.05;
  }
  return slots;
}

function buildDay(dayIdx, a, target, isTraining, pools, prefs, st) {
  // Kidney disease: the 0.8 g/kg limit is below what everyday Indian staples
  // supply at full calories (~11% of energy). Aim for that practical minimum —
  // calories come first, since under-eating breaks down muscle and adds to the
  // kidneys' load.
  const tg = { ...target, protein: prefs.kidney ? Math.max(target.protein, Math.round((0.11 * target.kcal) / 4)) : target.protein };
  // Upper edge of the harmless protein band: 2 g/kg, capped at 25% of energy.
  tg.proteinHi = prefs.kidney ? tg.protein : Math.max(1.2 * tg.protein, Math.min(2 * a.n.weightKg, (0.25 * tg.kcal) / 4));
  const pdHi = (tg.proteinHi * 100) / tg.kcal;
  tg.sfMax = ((prefs.lowSat ? 0.07 : 0.1) * tg.kcal) / 9;
  const slots = slotsForDay(a, isTraining, tg.kcal);
  const capMul = Math.max(1, tg.kcal / 3200);
  const todayIds = new Set();
  const todayMains = new Set();
  const meals = [];
  for (const s of slots) {
    let pool = pools[POOL_OF[s.slot]] || [];
    if (s.slot === 'preworkout') pool = [...pools.preworkout, ...pools.snack.filter((t) => tot(t.items).k < 260)];
    const tpl = chooseTemplate(pool, s.slot, dayIdx, st, todayIds, todayMains, a, tg.kcal * s.share, capMul, pdHi);
    if (!tpl) continue;
    todayIds.add(tpl.id);
    const main = tpl.items.find((i) => i.role === 'P');
    if (main) todayMains.add(main.food);
    const pShare = clamp(s.share + (s.proteinBias || 0) - (s.slot === 'preworkout' ? 0.03 : 0), 0.03, 0.5);
    meals.push({ slot: s.slot, time: s.time, tags: s.tags, tpl, kT: tg.kcal * s.share, pT: tg.protein * pShare, items: tpl.items.map((i) => ({ ...i })) });
  }
  meals.forEach((m) => scaleMeal(m, capMul));
  let T = optimizeDay(meals, tg, prefs.kidney, capMul);

  // Protein still short → add a protein add-on from the person's own foods.
  for (let k = 0; k < 2 && !prefs.kidney && T.p < 0.92 * tg.protein; k++) {
    const score = (t) => {
      const uses = st.uses.get(t.id) || [];
      return proteinDensity(t) - (uses.includes(dayIdx - 1) ? 6 : 0) - 1.5 * uses.length - 40 * Math.max(0, satShare(t) - 0.1);
    };
    const options = pools.snack
      .filter((t) => !todayIds.has(t.id) && proteinDensity(t) >= 6)
      .sort((p, q) => score(q) - score(p) || (p.id < q.id ? -1 : 1));
    const tpl = options[0];
    if (!tpl) break;
    todayIds.add(tpl.id);
    const meal = { slot: 'boost', time: SLOT_TIME.boost, tags: ['protein'], tpl, kT: 0, pT: 0, items: tpl.items.map((i) => ({ ...i })) };
    const before = meals.map((m) => m.items.map((i) => i.q));
    meals.splice(Math.max(1, meals.findIndex((m) => m.slot === 'dinner')), 0, meal);
    const T2 = optimizeDay(meals, tg, prefs.kidney, capMul);
    if (T2.k > 1.08 * tg.kcal && T.k <= 1.08 * tg.kcal) {
      // Would push the day over its calories (tiny budgets) — undo and stop.
      meals.splice(meals.indexOf(meal), 1);
      meals.forEach((m, mi) => m.items.forEach((it, ii) => { it.q = before[mi][ii]; }));
      break;
    }
    T = T2;
  }
  // Calories still short (big appetites, small meal counts) → an energy add-on.
  for (let k = 0; k < 5 && T.k < 0.97 * tg.kcal; k++) {
    const gap = tg.kcal - T.k;
    const options = pools.snack
      .filter((t) => !todayIds.has(t.id) && !(prefs.kidney && proteinDensity(t) >= 4.2))
      .map((t) => ({ t, k: tot(t.items).k, e: Math.abs(tot(t.items).k - gap) + (T.p > 0.9 * tg.proteinHi ? 30 * Math.max(0, proteinDensity(t) - pdHi) : 0) }))
      .sort((p, q) => p.e - q.e || (p.t.id < q.t.id ? -1 : 1));
    if (!options.length) break;
    const tpl = options[0].t;
    todayIds.add(tpl.id);
    const meal = { slot: 'extra', time: '11:00', tags: ['extra'], tpl, kT: gap, pT: 0, items: tpl.items.map((i) => ({ ...i })) };
    if (meals.some((m) => m.time === '11:00')) meal.time = '16:00';
    meals.push(meal);
    scaleMeal(meal, capMul);
    T = optimizeDay(meals, tg, prefs.kidney, capMul);
  }
  for (const m of meals) {
    const uses = st.uses.get(m.tpl.id) || [];
    uses.push(dayIdx);
    st.uses.set(m.tpl.id, uses);
  }
  meals.sort((p, q) => (p.time < q.time ? -1 : p.time > q.time ? 1 : 0));
  const out = meals.map((m) => mealOut(m, prefs));
  const totals = {
    kcal: sum(out, (m) => m.kcal), protein: sum(out, (m) => m.protein), carbs: sum(out, (m) => m.carbs),
    fat: sum(out, (m) => m.fat), fiber: sum(out, (m) => m.fiber), satFat: Math.round(sum(out, (m) => m.satFat))
  };
  const notes = [];
  if (prefs.kidney && totals.protein > 1.1 * target.protein) notes.push(`Protein lands at ${totals.protein} g (your limit is ${target.protein} g) — that's the lowest practical with everyday foods at your calorie needs. A renal dietitian can lower it with special low-protein foods.`);
  if (totals.protein < 0.9 * tg.protein && !prefs.kidney) {
    const gap = tg.protein - totals.protein;
    const fix = prefs.allows.includes('egg') ? 'two egg whites' : prefs.dairyFree ? 'a katori of dal or sprouts' : 'a katori of dal or curd';
    const supp = !prefs.allowSupp && !a.safety.ctx.kidney && !a.safety.ctx.pregnant && !a.safety.ctx.teen;
    notes.push(`Protein lands at ${totals.protein} g of your ${tg.protein} g target — your food choices can't fit all of it inside today's calories. Add ${fix} (~${Math.min(gap, 12)} g)${supp ? `, or turn on "OK to use ${prefs.dairyFree ? 'pea protein' : 'whey'}" in your profile` : ''}.`);
  }
  return { meals: out, totals, notes };
}

// ---------------- grocery list ----------------
const GROCERY_ORDER = ['grain', 'pulse', 'dairy', 'egg', 'meat', 'veg', 'fruit', 'nut', 'fat', 'other'];
const GROCERY_LABEL = { grain: 'Grains & flours', pulse: 'Dals, legumes & soy', dairy: 'Dairy', egg: 'Eggs', meat: 'Meat & fish', veg: 'Vegetables', fruit: 'Fruit', nut: 'Nuts & seeds', fat: 'Oils & fats', other: 'Other' };
function groceryList(days) {
  const acc = new Map();
  for (const d of days) {
    for (const m of d.meals) {
      for (const it of m.items) {
        const f = FOODS[it.food];
        for (const b of f.buy || []) {
          const key = b.name;
          const cur = acc.get(key) || { name: b.name, group: f.group, g: 0, ml: 0, n: 0 };
          if (b.g) cur.g += b.g * it.qty;
          if (b.ml) cur.ml += b.ml * it.qty;
          if (b.n) cur.n += b.n * it.qty;
          acc.set(key, cur);
        }
      }
    }
  }
  const fmt = (c) => {
    if (c.n) return c.name === 'Eggs' ? `${Math.ceil(c.n)} eggs` : `${Math.ceil(c.n)}`;
    const isLiquid = /milk|oil/i.test(c.name);
    if (c.ml || (isLiquid && c.g)) { const ml = c.ml + c.g; return ml >= 1000 ? `${Math.round(ml / 100) / 10} L` : `${Math.round(ml / 10) * 10} ml`; }
    return c.g >= 1000 ? `${Math.round(c.g / 100) / 10} kg` : `${Math.max(10, Math.round(c.g / 10) * 10)} g`;
  };
  const groups = new Map();
  for (const c of acc.values()) {
    if (!groups.has(c.group)) groups.set(c.group, []);
    groups.get(c.group).push({ name: c.name, amount: fmt(c) });
  }
  return GROCERY_ORDER.filter((g) => groups.has(g)).map((g) => ({
    category: GROCERY_LABEL[g],
    items: groups.get(g).sort((p, q) => (p.name < q.name ? -1 : 1))
  }));
}

// ---------------- top-level ----------------
function buildDietPlan(a, nutrition, workoutDays) {
  const prefs = dietPrefs(a);
  const pools = buildPools(prefs);
  const st = { uses: new Map() };
  const days = DAY_NAMES.map((dayName, i) => {
    const tg = nutrition.days[i];
    const wd = workoutDays && workoutDays[i];
    const isTraining = !!(wd && wd.kind !== 'rest' && !wd.optional && (wd.dayBurn || 0) > 0);
    const d = buildDay(i, a, tg, isTraining, pools, prefs, st);
    return {
      day: dayName,
      isTrainingDay: isTraining,
      target: { kcal: tg.kcal, protein: tg.protein, carbs: tg.carbs, fat: tg.fat, satFatMax: Math.round(((prefs.lowSat ? 0.07 : 0.1) * tg.kcal) / 9) },
      totals: d.totals,
      waterMl: isTraining ? nutrition.waterMl.training : nutrition.waterMl.rest,
      meals: d.meals,
      notes: d.notes
    };
  });
  return { days, grocery: groceryList(days) };
}

module.exports = { buildDietPlan, dietPrefs, resolveTemplate, swapFood, buildPools };
