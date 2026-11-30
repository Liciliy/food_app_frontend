/**
 * Pure helpers for the day timeline: time periods, visible hour range,
 * grouping meals by hour, and the delete window.
 */

import { Moon, Sunrise, Sun, Sunset } from 'lucide-react';
import type { Meal } from '../../types';

/** Delete window in seconds (3 hours) */
export const DELETE_WINDOW_SECONDS = 3 * 60 * 60;

/** Hours shown when the day has no meals to anchor the range */
const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 22;

export interface TimelinePeriod {
  nameKey: string;
  start: number;
  end: number;
  icon: typeof Sun;
  bgColor: string;
  textColor: string;
}

// Softer color scheme for time periods
export const TIME_PERIODS: TimelinePeriod[] = [
  { nameKey: 'timePeriods.night', start: 0, end: 6, icon: Moon, bgColor: 'bg-slate-200/50', textColor: 'text-slate-500' },
  { nameKey: 'timePeriods.morning', start: 6, end: 12, icon: Sunrise, bgColor: 'bg-amber-100/50', textColor: 'text-amber-700' },
  { nameKey: 'timePeriods.afternoon', start: 12, end: 18, icon: Sun, bgColor: 'bg-sky-100/50', textColor: 'text-sky-700' },
  { nameKey: 'timePeriods.evening', start: 18, end: 21, icon: Sunset, bgColor: 'bg-orange-100/50', textColor: 'text-orange-700' },
  { nameKey: 'timePeriods.night', start: 21, end: 24, icon: Moon, bgColor: 'bg-slate-200/50', textColor: 'text-slate-500' },
];

/**
 * Get the time period for a given hour
 */
export function getTimePeriod(hour: number): TimelinePeriod {
  return TIME_PERIODS.find((period) => hour >= period.start && hour < period.end) ?? TIME_PERIODS[0];
}

/**
 * Check if a meal can be deleted. The backend measures the 3-hour window
 * from creation (`created_at`), not from when the meal was eaten.
 */
export function canDeleteMeal(meal: Meal): boolean {
  const createdAt = meal.created_at ?? meal.consumed_at;
  let canDelete = false;
  if (createdAt) {
    const elapsedSeconds = (Date.now() - new Date(createdAt).getTime()) / 1000;
    canDelete = elapsedSeconds < DELETE_WINDOW_SECONDS;
  }
  return canDelete;
}

/**
 * Meals that have a time, earliest first
 */
export function sortMealsByTime(meals: Meal[]): Meal[] {
  return meals
    .filter((meal) => meal.consumed_at)
    .sort((a, b) => new Date(a.consumed_at).getTime() - new Date(b.consumed_at).getTime());
}

/**
 * Visible hour range: one hour before the first meal to one hour after the
 * last, widened to a calm 8:00 to 22:00 where meals allow.
 * `endHour` is exclusive: the last row shown starts at `endHour - 1`.
 */
export function getVisibleHourRange(meals: Meal[]): { startHour: number; endHour: number } {
  const mealHours = meals
    .filter((meal) => meal.consumed_at)
    .map((meal) => new Date(meal.consumed_at).getHours());

  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;

  if (mealHours.length > 0) {
    const minHour = Math.min(...mealHours);
    const maxHour = Math.max(...mealHours);

    startHour = Math.max(0, minHour - 1);
    endHour = Math.min(24, maxHour + 2);

    // Start at 8 AM for a cleaner look, but keep a one-hour buffer.
    if (startHour >= 7) {
      startHour = DEFAULT_START_HOUR;
    }
    if (minHour - startHour < 1) {
      startHour = Math.max(0, minHour - 1);
    }
    // Without late meals, run to 10 PM.
    if (endHour <= DEFAULT_END_HOUR && maxHour < DEFAULT_END_HOUR - 1) {
      endHour = DEFAULT_END_HOUR;
    }
  }

  return { startHour, endHour };
}

/**
 * The meals eaten during a given hour of the day, earliest first
 */
export function mealsInHour(sortedMeals: Meal[], hour: number): Meal[] {
  return sortedMeals.filter((meal) => new Date(meal.consumed_at).getHours() === hour);
}
