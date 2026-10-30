export const GOALS = ['Muscle Gain', 'Fat Loss', 'Maintenance'];
export const CATEGORIES = ['individual food', 'snack', 'complete meal'];

const bounds = { age: [1, 120], height: [50, 300], weight: [10, 500] };

export function validateProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Please provide your age, height, weight, and fitness goal.');
  const profile = {};
  for (const [field, [min, max]] of Object.entries(bounds)) {
    const raw = input[field];
    if (raw === undefined || raw === null || typeof raw === 'boolean' || String(raw).trim() === '') throw new Error(`Please provide a valid ${field}.`);
    const value = Number(raw);
    if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Please provide a valid ${field}.`);
    profile[field] = value;
  }
  const goal = String(input.goal ?? '').trim();
  if (!GOALS.includes(goal)) throw new Error('Please select Muscle Gain, Fat Loss, or Maintenance.');
  return { ...profile, goal };
}

export function validateNutrition(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Malformed nutrition response.');
  if (typeof raw.foodDescription !== 'string' || !raw.foodDescription.trim() || raw.foodDescription.length > 300) throw new Error('Invalid food description.');
  if (!CATEGORIES.includes(raw.foodCategory)) throw new Error('Invalid food category.');
  const result = { foodDescription: raw.foodDescription.trim(), foodCategory: raw.foodCategory };
  for (const [field, max] of Object.entries({ calories: 10000, protein: 1000, carbohydrates: 1500, fat: 1000 })) {
    const value = raw[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new Error(`Invalid ${field} estimate.`);
    result[field] = Math.round(value * 10) / 10;
  }
  const macroCalories = 4 * result.protein + 4 * result.carbohydrates + 9 * result.fat;
  if (macroCalories > result.calories * 1.8 + 100 || result.calories > macroCalories * 2.5 + 200) throw new Error('Nutrition estimates are inconsistent.');
  return result;
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const ramp = (v, low, high) => clamp((v - low) / (high - low), 0, 1);

/**
 * Deterministic goal fit rubric (0–10), with up to 3 points each for energy
 * and balance plus up to 4 points for protein. Protein points are category
 * specific: complete meal = 4*q, snack = 1+3*q, individual food = 2+2*q,
 * where q is estimated protein divided by a context threshold, capped at 1.
 * The fixed snack/individual points credit a useful contribution without
 * expecting a single food to provide meal-sized protein. Energy points use
 * the goal/category thresholds below. Balance points use goal-specific macro
 * rules: Muscle Gain weights carbs 70% and lower fat 30%; Fat Loss weights
 * protein quality 75% and lower fat 25% (protein intentionally contributes
 * both to the protein component and here); Maintenance compares carb/fat
 * calorie shares with 45%/30% reference shares. Scores round to the nearest
 * integer and clamp to 0–10. Weight scales only the protein context threshold;
 * age/height do not affect scoring, and no daily calorie target is inferred.
 */
export function scoreNutrition(food, profile) {
  const validatedProfile = validateProfile(profile);
  const validatedFood = validateNutrition(food);
  if (!GOALS.includes(validatedProfile.goal)) throw new Error('Please select Muscle Gain, Fat Loss, or Maintenance.');
  if (!CATEGORIES.includes(validatedFood.foodCategory)) throw new Error('Invalid food category.');
  profile = validatedProfile;
  food = validatedFood;
  const category = food.foodCategory;
  const scale = category === 'complete meal' ? 1 : category === 'snack' ? 0.55 : 0.3;
  const proteinTarget = Math.max(4, profile.weight * (category === 'complete meal' ? 0.3 : category === 'snack' ? 0.15 : 0.08));
  const proteinQuality = ramp(food.protein, 0, proteinTarget);
  // Small foods receive neutral credit for being a useful contribution; they
  // are not expected to supply complete-meal protein by themselves.
  const proteinPoints = category === 'complete meal' ? 4 * proteinQuality
    : category === 'snack' ? 1 + 3 * proteinQuality : 2 + 2 * proteinQuality;
  let energyPoints;
  let balancePoints;
  const calories = food.calories;
  const carbs = food.carbohydrates;
  const fat = food.fat;
  if (profile.goal === 'Muscle Gain') {
    energyPoints = 3 * (category === 'complete meal' ? ramp(calories, 150, 650) : ramp(calories, 20, category === 'snack' ? 300 : 200));
    balancePoints = 3 * (0.7 * ramp(carbs, 0, category === 'complete meal' ? 60 : 25 * scale) + 0.3 * (1 - ramp(fat, category === 'complete meal' ? 45 : 18 * scale, category === 'complete meal' ? 100 : 40 * scale)));
  } else if (profile.goal === 'Fat Loss') {
    energyPoints = 3 * (category === 'complete meal' ? (1 - ramp(calories, 450, 1000)) : (1 - ramp(calories, category === 'snack' ? 180 : 120, category === 'snack' ? 500 : 350)));
    balancePoints = 3 * (0.75 * proteinQuality + 0.25 * (1 - ramp(fat, category === 'complete meal' ? 35 : category === 'snack' ? 22 : 16, category === 'complete meal' ? 80 : category === 'snack' ? 50 : 38)));
  } else {
    const center = category === 'complete meal' ? 550 : category === 'snack' ? 280 : 130;
    const tolerance = category === 'complete meal' ? 900 : category === 'snack' ? 500 : 300;
    energyPoints = 3 * (1 - Math.abs(calories - center) / tolerance);
    const carbShare = calories > 0 ? 4 * carbs / calories : 0;
    const fatShare = calories > 0 ? 9 * fat / calories : 0;
    balancePoints = 3 * clamp(1 - (Math.abs(carbShare - 0.45) + Math.abs(fatShare - 0.3)) / 1.5, 0, 1);
  }
  return clamp(Math.round(proteinPoints + energyPoints + balancePoints), 0, 10);
}

export function makeExplanation(food, profile, rating) {
  const validatedProfile = validateProfile(profile);
  const validatedFood = validateNutrition(food);
  if (!Number.isInteger(rating) || rating < 0 || rating > 10 || rating !== scoreNutrition(validatedFood, validatedProfile)) {
    throw new Error('Explanation score must match the calculated nutrition score.');
  }
  profile = validatedProfile;
  food = validatedFood;
  const context = food.foodCategory === 'complete meal' ? 'As a complete meal' : food.foodCategory === 'snack' ? 'As a snack' : 'As an individual food';
  const goalReason = profile.goal === 'Muscle Gain'
    ? `${food.protein} g estimated protein and ${food.carbohydrates} g carbohydrates contribute to a muscle-gain goal.`
    : profile.goal === 'Fat Loss'
      ? `${food.calories} estimated kcal and ${food.protein} g protein shape its fit for a fat-loss goal.`
      : `${food.protein} g protein, ${food.carbohydrates} g carbohydrates, and ${food.fat} g fat inform its balance for maintenance.`;
  const bodyContext = ` Your submitted weight is ${profile.weight} kg; this is used only to scale the protein contribution, not to infer a daily calorie target.`;
  return `${context}, this scores ${rating}/10 for ${profile.goal}. ${goalReason}${bodyContext} Nutrition and portion values are approximate.`;
}
