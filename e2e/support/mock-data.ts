/**
 * Builders for mock API payloads.
 *
 * Shapes mirror what the real Django backend returns (captured from the
 * fake-LLM backend), NOT the frontend's TypeScript types. Where the two
 * disagree (e.g. backend `items` vs frontend `food_items`), the mock follows
 * the backend so mock-mode tests see what production sees.
 */

export const TIMEZONE = 'Europe/Kyiv';

export interface BackendUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  health_context: string | null;
  health_context_applied_at: string | null;
  health_context_structured: Record<string, unknown>;
  health_context_parse_status: 'ok' | 'failed';
  timezone: string;
  is_active: boolean;
  date_joined: string;
  last_login: string | null;
}

export interface BackendMeal {
  id: number;
  consumed_at: string;
  meal_type: string;
  description: string;
  total_calories: string;
  macros: { protein: number; carbs: number; fat: number };
  items: Record<string, unknown>[];
  micronutrients: Record<string, unknown>[];
  [key: string]: unknown;
}

export interface MealSpec {
  description: string;
  consumedAt: Date;
  /** When the backend created the meal; defaults to consumedAt. */
  createdAt?: Date;
  mealType?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface ReportSpec {
  id: number;
  reportType: 'daily' | 'weekly' | 'monthly';
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  isRead: boolean;
  summary: string;
  missingDates?: string[];
}

/** YYYY-MM-DD of an instant in the app's test timezone. */
export function localDate(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** ISO week key (YYYY-Www) and its Monday..Sunday bounds. */
export function isoWeek(isoDate: string): { key: string; start: string; end: string } {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(isoDate, -weekday);
  const thursday = new Date(`${addDays(start, 3)}T00:00:00Z`);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week1Monday = addDays(
    jan4.toISOString().slice(0, 10),
    -((jan4.getUTCDay() + 6) % 7),
  );
  const week =
    Math.round(
      (Date.parse(`${start}T00:00:00Z`) - Date.parse(`${week1Monday}T00:00:00Z`)) /
        (7 * 86_400_000),
    ) + 1;
  return { key: `${year}-W${String(week).padStart(2, '0')}`, start, end: addDays(start, 6) };
}

export function weekBoundsFromKey(key: string): { start: string; end: string } {
  const [yearPart, weekPart] = key.split('-W');
  const jan4 = new Date(Date.UTC(Number(yearPart), 0, 4));
  const week1Monday = addDays(
    jan4.toISOString().slice(0, 10),
    -((jan4.getUTCDay() + 6) % 7),
  );
  const start = addDays(week1Monday, (Number(weekPart) - 1) * 7);
  return { start, end: addDays(start, 6) };
}

export function buildUser(overrides: Partial<BackendUser> = {}): BackendUser {
  return {
    id: 1,
    email: 'e2e@example.com',
    first_name: 'E2E',
    last_name: 'Tester',
    health_context: null,
    health_context_applied_at: null,
    health_context_structured: {},
    health_context_parse_status: 'ok',
    // What Chromium reports for the configured Europe/Kyiv zone, so no sync PATCH by default.
    timezone: 'Europe/Kiev',
    is_active: true,
    date_joined: '2026-01-01T10:00:00Z',
    last_login: null,
    ...overrides,
  };
}

const MOCK_ITEMS = [
  { name: 'Oatmeal', calories_total: '300.00', protein_grams: '12.00', carbs_grams: '50.00', fat_grams: '6.00' },
  { name: 'Banana', calories_total: '60.00', protein_grams: '1.00', carbs_grams: '3.00', fat_grams: '2.00' },
  { name: 'Peanut butter', calories_total: '60.00', protein_grams: '3.00', carbs_grams: '2.00', fat_grams: '6.00' },
];

export function buildMeal(id: number, spec: MealSpec): BackendMeal {
  const stamp = spec.consumedAt.toISOString();
  const createdStamp = (spec.createdAt ?? spec.consumedAt).toISOString();
  const calories = spec.calories ?? 420;
  return {
    id,
    user: 1,
    voice_input: id,
    llm_analysis: id,
    consumed_at: stamp,
    meal_type: spec.mealType ?? 'breakfast',
    description: spec.description,
    description_en: spec.description,
    cuisine: 'homemade',
    cuisine_en: 'homemade',
    portion_size: '1 bowl',
    portion_size_en: '1 bowl',
    additional_info: '',
    additional_info_en: '',
    total_calories: calories.toFixed(2),
    consumed_weight_grams: '326.00',
    macros: {
      protein: spec.protein ?? 16,
      carbs: spec.carbs ?? 55,
      fat: spec.fat ?? 14,
    },
    language: 'en',
    notes: '',
    user_timezone: TIMEZONE,
    consumed_at_raw: null,
    items: MOCK_ITEMS.map((item, index) => ({
      id: id * 10 + index,
      name_in_english: item.name,
      brand: null,
      quantity: '1.00',
      unit: 'portion',
      unit_in_english: 'portion',
      consumed_weight_grams: '100.00',
      extra_details: {},
      micronutrients: [],
      created_at: stamp,
      updated_at: stamp,
      ...item,
    })),
    micronutrients: [
      { id: id * 10, nutrient_code: 'iron', nutrient_name: 'Iron', amount: '3.200', unit: 'mg', food_item: null },
      { id: id * 10 + 1, nutrient_code: 'vitamin_c', nutrient_name: 'Vitamin C', amount: '9.000', unit: 'mg', food_item: null },
    ],
    created_at: createdStamp,
    updated_at: createdStamp,
  };
}

export function nutrientTotals(meals: BackendMeal[]): Record<string, unknown> {
  const totals: Record<string, { name: string; unit: string; amount: number }> = {};
  for (const meal of meals) {
    for (const entry of meal.micronutrients as { nutrient_code: string; nutrient_name: string; unit: string; amount: string }[]) {
      const current = totals[entry.nutrient_code] ?? { name: entry.nutrient_name, unit: entry.unit, amount: 0 };
      current.amount += Number(entry.amount);
      totals[entry.nutrient_code] = current;
    }
  }
  return totals;
}

function sumCalories(meals: BackendMeal[]): number {
  return meals.reduce((sum, meal) => sum + Number(meal.total_calories), 0);
}

function mealBreakdown(meals: BackendMeal[]): Record<string, { count: number; calories: number; meals: BackendMeal[] }> {
  const breakdown: Record<string, { count: number; calories: number; meals: BackendMeal[] }> = {};
  for (const meal of meals) {
    const entry = breakdown[meal.meal_type] ?? { count: 0, calories: 0, meals: [] };
    entry.count += 1;
    entry.calories += Number(meal.total_calories);
    entry.meals.push(meal);
    breakdown[meal.meal_type] = entry;
  }
  return breakdown;
}

export function dailyStats(date: string, meals: BackendMeal[]): Record<string, unknown> {
  const breakdown = mealBreakdown(meals);
  return {
    date,
    total_calories: sumCalories(meals),
    macros: {
      protein: meals.reduce((sum, meal) => sum + meal.macros.protein, 0),
      carbs: meals.reduce((sum, meal) => sum + meal.macros.carbs, 0),
      fat: meals.reduce((sum, meal) => sum + meal.macros.fat, 0),
    },
    meal_count: meals.length,
    nutrient_totals: nutrientTotals(meals),
    meal_breakdown: breakdown,
    meals,
  };
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function weeklyStats(
  key: string,
  start: string,
  mealsByDate: (date: string) => BackendMeal[],
): Record<string, unknown> {
  const breakdown: Record<string, unknown> = {};
  let total = 0;
  let count = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(start, offset);
    const meals = mealsByDate(date);
    total += sumCalories(meals);
    count += meals.length;
    breakdown[date] = { date, day_name: DAY_NAMES[offset], calories: sumCalories(meals), meal_count: meals.length };
  }
  return {
    week: key,
    week_start: start,
    week_end: addDays(start, 6),
    total_calories: total,
    average_daily_calories: total / 7,
    meal_count: count,
    nutrient_totals: {},
    daily_breakdown: breakdown,
  };
}

export function monthlyStats(month: string, meals: BackendMeal[]): Record<string, unknown> {
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const total = sumCalories(meals);
  return {
    month,
    year,
    month_number: monthNumber,
    month_name: new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }),
    total_calories: total,
    average_daily_calories: total / daysInMonth,
    meal_count: meals.length,
    days_in_month: daysInMonth,
    meal_breakdown: mealBreakdown(meals),
    nutrient_totals: nutrientTotals(meals),
  };
}

export function reportPayload(spec: ReportSpec, meals: BackendMeal[]): Record<string, unknown> {
  return {
    report_available: true,
    report_id: spec.id,
    is_read: spec.isRead,
    generated_at: '2026-01-01T20:00:00Z',
    report_type: spec.reportType,
    period_key: spec.periodKey,
    period_start: spec.periodStart,
    period_end: spec.periodEnd,
    meal_count: meals.length,
    total_calories: sumCalories(meals),
    macros: { protein: 40, carbs: 160, fat: 35 },
    meal_type_breakdown: { breakfast: 1 },
    nutrient_totals: nutrientTotals(meals),
    health_context: 'Vegetarian, improving iron.',
    health_context_applied_at: '2026-01-01',
    health_context_structured: { dietary_patterns: ['vegetarian'], health_focus: ['iron_support'] },
    logging_coverage: {
      logged_days_count: 1,
      missing_days_count: spec.missingDates?.length ?? 0,
      logged_dates: [spec.periodStart],
      missing_dates: spec.missingDates ?? [],
      coverage_ratio: spec.missingDates?.length ? 0.5 : 1,
    },
    report: {
      flags: [
        {
          severity: 'high',
          type: 'low_intake',
          nutrient_code: 'vitamin_d',
          nutrient_name: 'Vitamin D',
          average_daily_amount: 0.5,
          unit: 'mcg',
          target_daily_amount: 15,
          message: 'Average intake appears low for Vitamin D.',
          recommendation: 'Consider increasing food sources rich in Vitamin D.',
        },
      ],
      llm_summary: {
        summary: spec.summary,
        risks: ['Mock risk: low vitamin D'],
        recommendations: ['Mock recommendation: eat oily fish'],
        follow_up: ['Mock follow-up: check vitamin D levels'],
      },
      disclaimer: 'This report is informational only and does not diagnose medical conditions.',
    },
  };
}
