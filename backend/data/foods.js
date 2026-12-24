// FitFix food database — Indian staples with household portions.
//
// Values are per household unit (roti, katori, egg, tsp …) or per 100 g / 100 ml
// for foods measured by weight. Sources: IFCT 2017 (NIN, Hyderabad) for Indian
// grains, pulses and dairy; USDA FoodData Central where IFCT has no entry.
// Cooked pulses are anchored to their DRY weight (1 katori dal ≈ 30 g dry) and
// rice to cooked weight (1 katori ≈ 150 g cooked ≈ 50 g raw), which is how the
// numbers stay honest whatever the cooking water.
//
// k = kcal, p = protein g, c = carbs g, f = fat g, fb = fibre g
// diet:  'vegan' | 'veg' (dairy) | 'egg' | 'nonveg'     (the most restrictive diet that may eat it)
// al:    allergens — dairy, gluten, nuts (incl. peanuts), soy, egg, fish, shellfish
// root:  root/bulb vegetable — excluded for Jain diets
// gi:    glycaemic index band for carb foods ('low' | 'med' | 'high')
// sat:   high in saturated fat (limited for high cholesterol)
// supp:  a supplement (only used when the user allows supplements)
// buy:   raw grocery amount per unit, for the weekly shopping list

const UNIT = 'unit';
const WEIGHT = 'weight';

const RAW = [
  // ---------------- grains & staples ----------------
  { id: 'roti', name: 'Whole-wheat roti', short: 'roti', group: 'grain', kind: UNIT, unit: 'roti', plural: 'roti', unitG: 30,
    k: 100, p: 3.5, c: 20.5, f: 0.6, fb: 3.2, step: 1, min: 1, max: 8, al: ['gluten'], gi: 'med', buy: [{ name: 'Whole-wheat atta', g: 30 }] },
  { id: 'paratha', name: 'Whole-wheat paratha (dough)', short: 'paratha', group: 'grain', kind: UNIT, unit: 'paratha', plural: 'parathas', unitG: 30,
    k: 100, p: 3.5, c: 20.5, f: 0.6, fb: 3.2, step: 1, min: 1, max: 4, al: ['gluten'], gi: 'med', buy: [{ name: 'Whole-wheat atta', g: 30 }] },
  { id: 'jowar_roti', name: 'Jowar roti', short: 'jowar roti', group: 'grain', kind: UNIT, unit: 'roti', plural: 'roti', unitG: 30,
    k: 100, p: 3.0, c: 20.3, f: 0.5, fb: 3.0, step: 1, min: 1, max: 8, gi: 'low', buy: [{ name: 'Jowar flour', g: 30 }] },
  { id: 'bajra_roti', name: 'Bajra roti', short: 'bajra roti', group: 'grain', kind: UNIT, unit: 'roti', plural: 'roti', unitG: 30,
    k: 104, p: 3.3, c: 18.5, f: 1.6, fb: 3.4, step: 1, min: 1, max: 5, gi: 'med', buy: [{ name: 'Bajra flour', g: 30 }] },
  { id: 'rice_white', name: 'Cooked white rice', short: 'rice', group: 'grain', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 195, p: 4.0, c: 42, f: 0.4, fb: 0.6, step: 0.5, min: 0.5, max: 4, gi: 'high', buy: [{ name: 'Rice (raw)', g: 50 }] },
  { id: 'rice_brown', name: 'Cooked brown rice', short: 'brown rice', group: 'grain', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 172, p: 3.9, c: 36, f: 1.3, fb: 2.7, step: 0.5, min: 0.5, max: 4, gi: 'med', buy: [{ name: 'Brown rice (raw)', g: 50 }] },
  { id: 'quinoa', name: 'Cooked quinoa', short: 'quinoa', group: 'grain', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 180, p: 6.6, c: 32, f: 2.9, fb: 4.2, step: 0.5, min: 0.5, max: 3, gi: 'low', buy: [{ name: 'Quinoa (raw)', g: 50 }] },
  { id: 'idli', name: 'Idli', short: 'idli', group: 'grain', kind: UNIT, unit: 'idli', plural: 'idlis', unitG: 40,
    k: 55, p: 1.9, c: 11.5, f: 0.2, fb: 0.5, step: 1, min: 2, max: 8, gi: 'high', buy: [{ name: 'Idli/dosa batter', g: 40 }] },
  { id: 'dosa', name: 'Plain dosa', short: 'dosa', group: 'grain', kind: UNIT, unit: 'dosa', plural: 'dosas', unitG: 75,
    k: 120, p: 3.0, c: 22, f: 2.0, fb: 0.8, step: 1, min: 1, max: 5, gi: 'high', buy: [{ name: 'Idli/dosa batter', g: 75 }] },
  { id: 'bread_ww', name: 'Whole-wheat bread', short: 'toast', group: 'grain', kind: UNIT, unit: 'slice', plural: 'slices', unitG: 28,
    k: 70, p: 3.5, c: 12, f: 1.0, fb: 1.9, step: 1, min: 1, max: 6, al: ['gluten'], gi: 'med', buy: [{ name: 'Whole-wheat bread', g: 28 }] },
  { id: 'oats', name: 'Rolled oats (dry)', short: 'oats', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 379, p: 13.2, c: 67.7, f: 6.5, fb: 10.1, step: 10, min: 20, max: 120, gi: 'low', buy: [{ name: 'Rolled oats', g: 1 }] },
  { id: 'poha', name: 'Poha (dry)', short: 'poha', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 350, p: 6.6, c: 77, f: 1.2, fb: 2.0, step: 10, min: 30, max: 120, gi: 'med', buy: [{ name: 'Poha (thick)', g: 1 }] },
  { id: 'rava', name: 'Rava / sooji (dry)', short: 'upma', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 348, p: 10.4, c: 72, f: 0.8, fb: 3.9, step: 10, min: 30, max: 100, al: ['gluten'], gi: 'med', buy: [{ name: 'Rava / sooji', g: 1 }] },
  { id: 'daliya', name: 'Daliya / broken wheat (dry)', short: 'daliya', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 342, p: 12.3, c: 75.9, f: 1.3, fb: 18.3, step: 10, min: 30, max: 110, al: ['gluten'], gi: 'low', buy: [{ name: 'Daliya (broken wheat)', g: 1 }] },
  { id: 'ragi_flour', name: 'Ragi flour', short: 'ragi', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 320, p: 7.2, c: 66.8, f: 1.9, fb: 11.2, step: 5, min: 25, max: 70, gi: 'med', buy: [{ name: 'Ragi flour', g: 1 }] },
  { id: 'makhana', name: 'Roasted makhana (fox nuts)', short: 'makhana', group: 'grain', kind: WEIGHT, unit: 'g',
    k: 347, p: 9.7, c: 76.9, f: 0.1, fb: 14.5, step: 5, min: 15, max: 50, gi: 'low', buy: [{ name: 'Makhana', g: 1 }] },
  { id: 'potato', name: 'Potato', short: 'potato', group: 'veg', kind: WEIGHT, unit: 'g',
    k: 77, p: 2.0, c: 17, f: 0.1, fb: 2.2, step: 25, min: 50, max: 250, root: true, gi: 'high', buy: [{ name: 'Potatoes', g: 1 }] },

  // ---------------- pulses, legumes & soy ----------------
  { id: 'dal_toor', name: 'Toor dal (cooked)', short: 'dal', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 100, p: 6.5, c: 16.6, f: 0.5, fb: 2.7, step: 0.5, min: 0.5, max: 3, gi: 'low', buy: [{ name: 'Toor dal', g: 30 }] },
  { id: 'dal_moong', name: 'Moong dal (cooked)', short: 'moong dal', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 100, p: 7.2, c: 16.5, f: 0.4, fb: 2.8, step: 0.5, min: 0.5, max: 3, gi: 'low', buy: [{ name: 'Moong dal (yellow)', g: 30 }] },
  { id: 'dal_masoor', name: 'Masoor dal (cooked)', short: 'masoor dal', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 97, p: 7.3, c: 15.7, f: 0.2, fb: 3.1, step: 0.5, min: 0.5, max: 3, gi: 'low', buy: [{ name: 'Masoor dal', g: 30 }] },
  { id: 'rajma', name: 'Rajma curry', short: 'rajma', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 120, p: 8.0, c: 19.4, f: 0.7, fb: 6.6, step: 0.5, min: 0.5, max: 2.5, gi: 'low', buy: [{ name: 'Rajma', g: 40 }] },
  { id: 'chole', name: 'Chole (chickpea curry)', short: 'chole', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 134, p: 7.5, c: 19, f: 2.0, fb: 6.5, step: 0.5, min: 0.5, max: 2.5, gi: 'low', buy: [{ name: 'Kabuli chana', g: 40 }] },
  { id: 'sprouts', name: 'Moong sprouts', short: 'sprouts', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 100,
    k: 94, p: 6.8, c: 14.2, f: 0.3, fb: 5.1, step: 0.5, min: 0.5, max: 2, gi: 'low', buy: [{ name: 'Whole moong (for sprouting)', g: 30 }] },
  { id: 'sambar', name: 'Sambar', short: 'sambar', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 95, p: 4.5, c: 13.5, f: 2.5, fb: 3.5, step: 0.5, min: 0.5, max: 2.5, gi: 'low', buy: [{ name: 'Toor dal', g: 15 }, { name: 'Mixed vegetables', g: 75 }] },
  { id: 'kadhi', name: 'Kadhi (besan & curd)', short: 'kadhi', group: 'pulse', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 120, p: 5.0, c: 10, f: 6.5, fb: 1.0, step: 0.5, min: 0.5, max: 2, diet: 'veg', al: ['dairy'], buy: [{ name: 'Besan', g: 15 }, { name: 'Curd', g: 100 }] },
  { id: 'besan', name: 'Besan (gram flour)', short: 'besan', group: 'pulse', kind: WEIGHT, unit: 'g',
    k: 387, p: 22.4, c: 57.8, f: 6.7, fb: 10.8, step: 5, min: 20, max: 80, gi: 'low', buy: [{ name: 'Besan', g: 1 }] },
  { id: 'moong_dal_raw', name: 'Moong dal (soaked, for chilla)', short: 'moong dal', group: 'pulse', kind: WEIGHT, unit: 'g',
    k: 330, p: 24, c: 53, f: 1.3, fb: 9.4, step: 5, min: 25, max: 90, gi: 'low', buy: [{ name: 'Moong dal (yellow)', g: 1 }] },
  { id: 'roasted_chana', name: 'Roasted chana', short: 'roasted chana', group: 'pulse', kind: WEIGHT, unit: 'g',
    k: 369, p: 22, c: 56, f: 5.2, fb: 15, step: 5, min: 20, max: 60, gi: 'low', buy: [{ name: 'Roasted chana', g: 1 }] },
  { id: 'soya_chunks', name: 'Soya chunks (dry)', short: 'soya', group: 'pulse', kind: WEIGHT, unit: 'g',
    k: 345, p: 52, c: 33, f: 0.5, fb: 13, step: 5, min: 15, max: 60, al: ['soy'], buy: [{ name: 'Soya chunks', g: 1 }] },
  { id: 'tofu', name: 'Firm tofu', short: 'tofu', group: 'pulse', kind: WEIGHT, unit: 'g',
    k: 144, p: 17.3, c: 2.8, f: 8.7, fb: 2.3, step: 25, min: 50, max: 250, al: ['soy'], buy: [{ name: 'Firm tofu', g: 1 }] },
  { id: 'soy_milk', name: 'Soy milk (unsweetened)', short: 'soy milk', group: 'pulse', kind: WEIGHT, unit: 'ml',
    k: 33, p: 2.9, c: 1.7, f: 1.6, fb: 0.5, step: 50, min: 100, max: 500, al: ['soy'], buy: [{ name: 'Soy milk (unsweetened)', g: 1 }] },

  // ---------------- dairy ----------------
  { id: 'milk', name: 'Toned milk', short: 'milk', group: 'dairy', kind: WEIGHT, unit: 'ml',
    k: 58, p: 3.1, c: 4.7, f: 3.0, fb: 0, step: 50, min: 100, max: 500, diet: 'veg', al: ['dairy'], buy: [{ name: 'Toned milk', g: 1 }] },
  { id: 'curd', name: 'Curd (dahi)', short: 'curd', group: 'dairy', kind: WEIGHT, unit: 'g',
    k: 60, p: 3.1, c: 4.7, f: 3.1, fb: 0, step: 50, min: 50, max: 300, diet: 'veg', al: ['dairy'], buy: [{ name: 'Curd (dahi)', g: 1 }] },
  { id: 'greek_yogurt', name: 'Hung curd / Greek yogurt (low-fat)', short: 'hung curd', group: 'dairy', kind: WEIGHT, unit: 'g',
    k: 73, p: 9.9, c: 3.9, f: 1.9, fb: 0, step: 50, min: 100, max: 300, diet: 'veg', al: ['dairy'], buy: [{ name: 'Greek yogurt / hung curd', g: 1 }] },
  { id: 'paneer', name: 'Paneer', short: 'Paneer', group: 'dairy', kind: WEIGHT, unit: 'g',
    k: 265, p: 18.3, c: 1.2, f: 20.8, fb: 0, step: 25, min: 50, max: 200, diet: 'veg', al: ['dairy'], sat: true, buy: [{ name: 'Paneer', g: 1 }] },
  { id: 'buttermilk', name: 'Buttermilk (chaas)', short: 'buttermilk', group: 'dairy', kind: WEIGHT, unit: 'ml',
    k: 20, p: 1.2, c: 1.8, f: 0.9, fb: 0, step: 50, min: 200, max: 400, diet: 'veg', al: ['dairy'], buy: [{ name: 'Curd (for chaas)', g: 0.33 }] },
  { id: 'whey', name: 'Whey protein', short: 'whey', group: 'dairy', kind: UNIT, unit: 'scoop', plural: 'scoops', unitG: 30,
    k: 120, p: 24, c: 3, f: 1.5, fb: 0, step: 1, min: 1, max: 2, diet: 'veg', al: ['dairy'], supp: true, buy: [{ name: 'Whey protein', g: 30 }] },
  // Pea-protein isolate (~80% protein): the dairy-free, soy-free protein powder.
  { id: 'pea_protein', name: 'Pea protein (unflavoured)', short: 'pea', group: 'pulse', kind: UNIT, unit: 'scoop', plural: 'scoops', unitG: 30,
    k: 115, p: 24, c: 1.5, f: 2, fb: 0.5, step: 1, min: 1, max: 2, diet: 'vegan', al: [], supp: true, buy: [{ name: 'Pea protein powder', g: 30 }] },

  // ---------------- eggs, meat & fish ----------------
  { id: 'egg', name: 'Whole egg', short: 'egg', group: 'egg', kind: UNIT, unit: 'egg', plural: 'eggs', unitG: 50,
    k: 72, p: 6.3, c: 0.4, f: 4.8, fb: 0, step: 1, min: 1, max: 4, diet: 'egg', al: ['egg'], buy: [{ name: 'Eggs', n: 1 }] },
  { id: 'egg_white', name: 'Egg white', short: 'egg white', group: 'egg', kind: UNIT, unit: 'white', plural: 'whites', unitG: 33,
    k: 17, p: 3.6, c: 0.2, f: 0.1, fb: 0, step: 1, min: 1, max: 8, diet: 'egg', al: ['egg'], buy: [{ name: 'Eggs', n: 1 }] },
  { id: 'chicken_breast', name: 'Chicken breast (raw weight)', short: 'chicken', group: 'meat', kind: WEIGHT, unit: 'g',
    k: 120, p: 22.5, c: 0, f: 2.6, fb: 0, step: 25, min: 75, max: 250, diet: 'nonveg', buy: [{ name: 'Chicken breast (boneless)', g: 1 }] },
  { id: 'chicken', name: 'Chicken, skinless curry cut (raw edible weight)', short: 'chicken', group: 'meat', kind: WEIGHT, unit: 'g',
    k: 125, p: 20, c: 0, f: 4.5, fb: 0, step: 25, min: 75, max: 250, diet: 'nonveg', buy: [{ name: 'Chicken curry cut (skinless)', g: 1.25 }] },
  { id: 'fish', name: 'Fish — rohu / pomfret / surmai (raw)', short: 'fish', group: 'meat', kind: WEIGHT, unit: 'g',
    k: 105, p: 19, c: 0, f: 3.0, fb: 0, step: 25, min: 75, max: 250, diet: 'nonveg', al: ['fish'], buy: [{ name: 'Fish (rohu / pomfret / surmai)', g: 1.2 }] },
  { id: 'prawns', name: 'Prawns (raw, cleaned)', short: 'prawn', group: 'meat', kind: WEIGHT, unit: 'g',
    k: 85, p: 20, c: 0.2, f: 0.5, fb: 0, step: 25, min: 75, max: 200, diet: 'nonveg', al: ['shellfish'], buy: [{ name: 'Prawns (cleaned)', g: 1 }] },
  { id: 'mutton', name: 'Lean mutton (raw)', short: 'mutton', group: 'meat', kind: WEIGHT, unit: 'g',
    k: 140, p: 20.5, c: 0, f: 6.5, fb: 0, step: 25, min: 75, max: 200, diet: 'nonveg', sat: true, buy: [{ name: 'Mutton (lean)', g: 1.2 }] },

  // ---------------- vegetables & fruit ----------------
  { id: 'sabzi', name: 'Mixed vegetable sabzi', short: 'sabzi', group: 'veg', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 50, p: 2.2, c: 9, f: 0.4, fb: 3.5, step: 0.5, min: 0.5, max: 2, buy: [{ name: 'Seasonal vegetables', g: 150 }] },
  { id: 'leafy_sabzi', name: 'Palak / methi sabzi', short: 'palak', group: 'veg', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 40, p: 3.5, c: 5.5, f: 0.6, fb: 3.3, step: 0.5, min: 0.5, max: 2, buy: [{ name: 'Spinach / methi', g: 150 }] },
  { id: 'veg_mix', name: 'Chopped vegetables', short: 'vegetables', group: 'veg', kind: WEIGHT, unit: 'g',
    k: 35, p: 1.8, c: 7, f: 0.2, fb: 2.5, step: 25, min: 25, max: 200, buy: [{ name: 'Seasonal vegetables', g: 1 }] },
  { id: 'salad', name: 'Salad (cucumber, tomato, onion)', jainName: 'Salad (cucumber, tomato)', short: 'salad', group: 'veg', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 100,
    k: 22, p: 1.0, c: 4.5, f: 0.2, fb: 1.5, step: 0.5, min: 0.5, max: 2, buy: [{ name: 'Salad vegetables', g: 100 }] },
  { id: 'banana', name: 'Banana', short: 'banana', group: 'fruit', kind: UNIT, unit: 'banana', plural: 'bananas', unitG: 100,
    k: 89, p: 1.1, c: 22.8, f: 0.3, fb: 2.6, step: 0.5, min: 0.5, max: 3, gi: 'med', buy: [{ name: 'Bananas', n: 1 }] },
  { id: 'apple', name: 'Apple', short: 'apple', group: 'fruit', kind: UNIT, unit: 'apple', plural: 'apples', unitG: 150,
    k: 78, p: 0.4, c: 21, f: 0.3, fb: 3.6, step: 0.5, min: 0.5, max: 2, gi: 'low', buy: [{ name: 'Apples', n: 1 }] },
  { id: 'fruit', name: 'Seasonal fruit (papaya, guava, orange…)', short: 'fruit', group: 'fruit', kind: UNIT, unit: 'katori', plural: 'katori', unitG: 150,
    k: 70, p: 1.2, c: 16.5, f: 0.4, fb: 3.5, step: 0.5, min: 0.5, max: 2, gi: 'low', buy: [{ name: 'Seasonal fruit', g: 150 }] },
  { id: 'dates', name: 'Dates', short: 'dates', group: 'fruit', kind: UNIT, unit: 'date', plural: 'dates', unitG: 8,
    k: 23, p: 0.2, c: 6, f: 0, fb: 0.6, step: 1, min: 2, max: 4, gi: 'high', buy: [{ name: 'Dates', n: 1 }] },
  { id: 'coffee', name: 'Black coffee / green tea', short: 'coffee', group: 'other', kind: UNIT, unit: 'cup', plural: 'cups', unitG: 150,
    k: 2, p: 0.1, c: 0, f: 0, fb: 0, step: 1, min: 1, max: 1 },

  // ---------------- fats, nuts & seeds ----------------
  { id: 'oil', name: 'Cooking oil (mustard / groundnut / rice-bran)', short: 'oil', group: 'fat', kind: UNIT, unit: 'tsp', plural: 'tsp', unitG: 5,
    k: 45, p: 0, c: 0, f: 5, fb: 0, step: 0.5, min: 0.5, max: 4, buy: [{ name: 'Cooking oil', ml: 5 }] },
  { id: 'ghee', name: 'Ghee', short: 'ghee', group: 'fat', kind: UNIT, unit: 'tsp', plural: 'tsp', unitG: 5,
    k: 45, p: 0, c: 0, f: 5, fb: 0, step: 0.5, min: 0.5, max: 2, diet: 'veg', al: ['dairy'], sat: true, buy: [{ name: 'Ghee', g: 5 }] },
  { id: 'peanuts', name: 'Peanuts', short: 'peanuts', group: 'nut', kind: WEIGHT, unit: 'g',
    k: 567, p: 25.8, c: 16.1, f: 49.2, fb: 8.5, step: 5, min: 5, max: 50, al: ['nuts'], buy: [{ name: 'Peanuts', g: 1 }] },
  { id: 'almonds', name: 'Almonds', short: 'almonds', group: 'nut', kind: WEIGHT, unit: 'g',
    k: 579, p: 21.2, c: 21.6, f: 49.9, fb: 12.5, step: 5, min: 5, max: 30, al: ['nuts'], buy: [{ name: 'Almonds', g: 1 }] },
  { id: 'walnuts', name: 'Walnuts', short: 'walnuts', group: 'nut', kind: WEIGHT, unit: 'g',
    k: 654, p: 15.2, c: 13.7, f: 65.2, fb: 6.7, step: 5, min: 5, max: 30, al: ['nuts'], buy: [{ name: 'Walnuts', g: 1 }] },
  { id: 'peanut_butter', name: 'Peanut butter (no added sugar)', short: 'peanut butter', group: 'nut', kind: UNIT, unit: 'tbsp', plural: 'tbsp', unitG: 16,
    k: 94, p: 3.6, c: 3.5, f: 8, fb: 1.0, step: 0.5, min: 0.5, max: 2, al: ['nuts'], buy: [{ name: 'Peanut butter', g: 16 }] },
  { id: 'pumpkin_seeds', name: 'Pumpkin seeds', short: 'pumpkin seeds', group: 'nut', kind: WEIGHT, unit: 'g',
    k: 559, p: 30, c: 10.7, f: 49, fb: 6.0, step: 5, min: 5, max: 30, buy: [{ name: 'Pumpkin seeds', g: 1 }] },
  { id: 'flax', name: 'Flax seeds (ground)', short: 'flax seeds', group: 'nut', kind: UNIT, unit: 'tbsp', plural: 'tbsp', unitG: 10,
    k: 53, p: 1.8, c: 2.9, f: 4.2, fb: 2.7, step: 1, min: 1, max: 2, buy: [{ name: 'Flax seeds', g: 10 }] },
  { id: 'coconut_chutney', name: 'Coconut chutney', short: 'coconut chutney', group: 'fat', kind: UNIT, unit: 'tbsp', plural: 'tbsp', unitG: 15,
    k: 35, p: 0.5, c: 1.3, f: 3.2, fb: 0.9, step: 1, min: 1, max: 3, sat: true, buy: [{ name: 'Fresh coconut', g: 10 }] },
  { id: 'mint_chutney', name: 'Mint-coriander chutney', short: 'green chutney', group: 'other', kind: UNIT, unit: 'tbsp', plural: 'tbsp', unitG: 15,
    k: 5, p: 0.3, c: 0.8, f: 0.1, fb: 0.4, step: 1, min: 1, max: 3, buy: [{ name: 'Mint & coriander', g: 10 }] }
];

// Normalise: weight/volume foods carry per-gram (or per-ml) values so every
// food is "nutrition per unit of qty".
const FOODS = {};
// Share of each food's fat that is saturated (typical IFCT 2017 / USDA values).
// Dairy fat is ~62% saturated, coconut ~87%; vegetable oils, nuts and seeds
// are mostly unsaturated. Used to keep saturated fat under the ICMR-NIN limit
// (<10% of energy; <7% with high cholesterol).
const SFA_SHARE_ID = {
  ghee: 0.62, coconut_chutney: 0.87, kadhi: 0.4, egg: 0.33, chicken: 0.29, chicken_breast: 0.28, fish: 0.22,
  prawns: 0.3, mutton: 0.45, oil: 0.17, peanuts: 0.14, almonds: 0.08, walnuts: 0.09, peanut_butter: 0.2,
  pumpkin_seeds: 0.18, flax: 0.09, quinoa: 0.12, tofu: 0.14, soy_milk: 0.13, soya_chunks: 0.14, besan: 0.1,
  banana: 0.33, coffee: 0
};
const SFA_SHARE_GROUP = { dairy: 0.62, egg: 0.33, meat: 0.3, nut: 0.12, fat: 0.17, pulse: 0.16, grain: 0.2, veg: 0.15, fruit: 0.15, other: 0.15 };

for (const r of RAW) {
  const per = r.kind === WEIGHT ? 1 / 100 : 1;
  const sfaShare = SFA_SHARE_ID[r.id] ?? SFA_SHARE_GROUP[r.group] ?? 0.2;
  FOODS[r.id] = {
    diet: 'vegan', al: [], root: false, gi: null, sat: false, supp: false, buy: [], plural: r.unit,
    ...r,
    unitG: r.kind === WEIGHT ? 1 : r.unitG,
    k: r.k * per, p: r.p * per, c: r.c * per, f: r.f * per, fb: (r.fb || 0) * per,
    sf: r.f * per * sfaShare // saturated fat, g per unit / per gram
  };
}

// Preference -> diets it may eat.
const DIET_ALLOWS = {
  vegan: ['vegan'],
  veg: ['vegan', 'veg'],
  jain: ['vegan', 'veg'],
  egg: ['vegan', 'veg', 'egg'],
  nonveg: ['vegan', 'veg', 'egg', 'nonveg']
};

module.exports = { FOODS, DIET_ALLOWS };
