import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, GOALS, makeExplanation, scoreNutrition, validateNutrition, validateProfile } from '../nutrition.js';

const profile = (goal = 'Muscle Gain', weight = 72) => ({ age: 28, height: 175, weight, goal });
const banana = { foodDescription: 'Banana', foodCategory: 'individual food', calories: 105, protein: 1.3, carbohydrates: 27, fat: 0.4 };

test('profile validation handles valid numeric strings and rejects missing, null, malformed, and out-of-range values', () => {
  assert.deepEqual(validateProfile({ age: '28', height: '175', weight: '72', goal: 'Fat Loss' }), profile('Fat Loss'));
  for (const field of ['age', 'height', 'weight', 'goal']) {
    const missing = { ...profile() }; delete missing[field];
    const empty = { ...profile(), [field]: null };
    assert.throws(() => validateProfile(missing), Error, `${field} should be required`);
    assert.throws(() => validateProfile(empty), Error, `${field} should not be null`);
  }
  assert.throws(() => validateProfile(null));
  assert.throws(() => validateProfile({ ...profile(), age: 'not a number' }));
  for (const [field, value] of [['age', 0], ['age', 121], ['height', 49], ['height', 301], ['weight', 9], ['weight', 501]]) {
    assert.throws(() => validateProfile({ ...profile(), [field]: value }), Error, `${field}=${value} is outside its range`);
  }
  assert.equal(validateProfile({ age: 1, height: 50, weight: 10, goal: 'Muscle Gain' }).weight, 10);
  assert.equal(validateProfile({ age: 120, height: 300, weight: 500, goal: 'Maintenance' }).weight, 500);
});

test('only supported goals are accepted', () => {
  for (const goal of GOALS) assert.equal(validateProfile({ ...profile(), goal }).goal, goal);
  assert.throws(() => validateProfile({ ...profile(), goal: 'Bulk' }), /select Muscle Gain/);
});

test('nutrition validation rejects malformed fields, categories, numbers, bounds, and inconsistent macros', () => {
  assert.deepEqual(validateNutrition(banana), banana);
  for (const bad of [null, [], { ...banana, foodDescription: '' }, { ...banana, foodCategory: 'meal-ish' },
    { ...banana, calories: -1 }, { ...banana, protein: 1001 }, { ...banana, carbohydrates: Infinity },
    { ...banana, fat: '0.4' }, { ...banana, calories: 10001 }, { ...banana, calories: 50, fat: 100 }]) {
    assert.throws(() => validateNutrition(bad));
  }
});

const contexts = {
  'individual food': { foodDescription: 'Banana', calories: 105, protein: 1.3, carbohydrates: 27, fat: 0.4 },
  snack: { foodDescription: 'Yogurt and fruit', calories: 250, protein: 15, carbohydrates: 35, fat: 5 },
  'complete meal': { foodDescription: 'Chicken with rice', calories: 550, protein: 40, carbohydrates: 65, fat: 12 },
};

test('all goals and food categories yield deterministic integer scores from 0 through 10', () => {
  for (const goal of GOALS) for (const category of CATEGORIES) {
    const food = { ...contexts[category], foodCategory: category };
    const first = scoreNutrition(food, profile(goal));
    assert.equal(first, scoreNutrition(food, profile(goal)));
    assert.ok(Number.isInteger(first) && first >= 0 && first <= 10, `${goal} / ${category}: ${first}`);
  }
});

test('category changes protein expectations: low-protein food is penalized more as a complete meal', () => {
  const lowProtein = { ...banana, calories: 300, carbohydrates: 70, fat: 1 };
  const individual = scoreNutrition({ ...lowProtein, foodCategory: 'individual food' }, profile('Muscle Gain'));
  const meal = scoreNutrition({ ...lowProtein, foodCategory: 'complete meal' }, profile('Muscle Gain'));
  assert.ok(individual > meal, `individual=${individual}, complete meal=${meal}`);
  assert.ok(scoreNutrition(banana, profile('Fat Loss')) >= 6, 'banana is scored as an individual-food contribution');
});

test('Muscle Gain favors a protein and carbohydrate contribution over an empty item in every category', () => {
  for (const category of CATEGORIES) {
    const supported = { ...contexts[category], foodCategory: category };
    const empty = { foodDescription: 'Plain item', foodCategory: category, calories: 0, protein: 0, carbohydrates: 0, fat: 0 };
    assert.ok(scoreNutrition(supported, profile('Muscle Gain')) > scoreNutrition(empty, profile('Muscle Gain')), category);
  }
});

test('Fat Loss favors a moderate protein-containing option over an energy-dense low-protein option in every category', () => {
  for (const category of CATEGORIES) {
    const moderate = category === 'complete meal'
      ? { foodDescription: 'Lean meal', foodCategory: category, calories: 450, protein: 35, carbohydrates: 40, fat: 10 }
      : category === 'snack'
        ? { foodDescription: 'Protein snack', foodCategory: category, calories: 200, protein: 15, carbohydrates: 20, fat: 4 }
        : { foodDescription: 'Small protein food', foodCategory: category, calories: 100, protein: 10, carbohydrates: 5, fat: 3 };
    const energyDense = category === 'complete meal'
      ? { foodDescription: 'Rich meal', foodCategory: category, calories: 900, protein: 10, carbohydrates: 90, fat: 40 }
      : category === 'snack'
        ? { foodDescription: 'Rich snack', foodCategory: category, calories: 500, protein: 5, carbohydrates: 50, fat: 25 }
        : { foodDescription: 'Rich individual food', foodCategory: category, calories: 350, protein: 2, carbohydrates: 40, fat: 18 };
    assert.ok(scoreNutrition(moderate, profile('Fat Loss')) > scoreNutrition(energyDense, profile('Fat Loss')), category);
  }
});

test('Maintenance favors balanced macro shares over an unbalanced mix at similar energy in every category', () => {
  for (const category of CATEGORIES) {
    const calories = category === 'complete meal' ? 550 : category === 'snack' ? 280 : 130;
    const balanced = { foodDescription: 'Balanced food', foodCategory: category, calories, protein: calories * 0.25 / 4, carbohydrates: calories * 0.45 / 4, fat: calories * 0.3 / 9 };
    const unbalanced = { foodDescription: 'Unbalanced food', foodCategory: category, calories, protein: calories * 0.15 / 4, carbohydrates: calories * 0.8 / 4, fat: calories * 0.05 / 9 };
    assert.ok(scoreNutrition(balanced, profile('Maintenance')) > scoreNutrition(unbalanced, profile('Maintenance')), category);
  }
});

test('scoreNutrition rejects unsupported goals, categories, and invalid or non-finite values', () => {
  assert.throws(() => scoreNutrition(banana, profile('Unknown')), /select Muscle Gain/);
  assert.throws(() => scoreNutrition({ ...banana, foodCategory: 'plate' }, profile()), /category/);
  assert.throws(() => scoreNutrition({ ...banana, protein: NaN }, profile()), /protein/);
  assert.throws(() => scoreNutrition(banana, { ...profile(), weight: Infinity }), /weight/);
});

test('explanation uses validated profile, selected goal, and matching calculated score', () => {
  const validatedProfile = validateProfile({ age: '31', height: '168', weight: '64', goal: 'Maintenance' });
  const validatedFood = validateNutrition(banana);
  const calculatedScore = scoreNutrition(validatedFood, validatedProfile);
  const explanation = makeExplanation(validatedFood, validatedProfile, calculatedScore);
  assert.match(explanation, /64 kg/);
  assert.match(explanation, new RegExp(`${calculatedScore}\\/10`));
  assert.match(explanation, /Maintenance/);
  assert.doesNotMatch(explanation, /72 kg|daily calorie target of/i);
  assert.throws(() => makeExplanation(validatedFood, { ...validatedProfile, goal: 'Unknown' }, calculatedScore));
  assert.throws(() => makeExplanation(validatedFood, { ...validatedProfile, weight: null }, calculatedScore));
  assert.throws(() => makeExplanation(validatedFood, validatedProfile, (calculatedScore + 1) % 11), /match the calculated/);
});
