/**
 * One meal on the day timeline: a button that shows time, type, calories
 * and macros, and expands in place to show the details.
 */

import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import type { Meal } from '../../types';
import { formatGrams, formatTime } from '../../utils';
import { cn } from '../../utils';
import { getMealTypeDotColor, getMealTypeStyle } from './mealTypeStyle';
import { TimelineMealDetails } from './TimelineMealDetails';

interface TimelineMealEntryProps {
  meal: Meal;
  isExpanded: boolean;
  onToggle: () => void;
}

function toNumber(value: number | string | null | undefined): number | null {
  const parsed = typeof value === 'string' ? parseFloat(value) : value;
  return parsed === null || parsed === undefined || Number.isNaN(parsed) ? null : parsed;
}

export function TimelineMealEntry({ meal, isExpanded, onToggle }: TimelineMealEntryProps) {
  const { t } = useTranslation('meals');
  const detailsId = `timeline-meal-details-${meal.id}`;
  const mealType = meal.meal_type || 'unknown';
  const calories = toNumber(meal.total_calories);

  return (
    <div
      data-testid="timeline-meal"
      className={cn(
        'min-w-0 rounded-lg border bg-white shadow-sm transition-shadow hover:shadow-md',
        isExpanded ? 'border-indigo-500' : 'border-gray-200 hover:border-indigo-300',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? detailsId : undefined}
        className="flex min-h-[2.75rem] w-full min-w-0 items-start gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 sm:min-h-0"
      >
        <span className="mt-1 w-11 shrink-0 text-xs font-medium tabular-nums text-gray-500">
          {meal.consumed_at ? formatTime(meal.consumed_at) : '--:--'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={`h-2 w-2 shrink-0 rounded-full ${getMealTypeDotColor(mealType)}`} aria-hidden="true" />
              <span className="truncate text-sm font-semibold text-gray-800">
                {t(getMealTypeStyle(mealType).translationKey)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {calories !== null && (
                <span className="text-sm font-bold text-gray-700">
                  {calories.toFixed(0)}
                  <span className="ml-0.5 text-xs font-normal text-gray-500">{t('common:calories_short')}</span>
                </span>
              )}
              <ChevronDown
                className={cn('h-4 w-4 text-gray-400 transition-transform', isExpanded && 'rotate-180')}
                aria-hidden="true"
              />
            </span>
          </span>
          {meal.macros && (
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-medium">
              <span className="text-blue-600">{t('macros.protein')} {formatGrams(meal.macros.protein ?? 0, 0)}</span>
              <span className="text-amber-600">{t('macros.carbs')} {formatGrams(meal.macros.carbs ?? 0, 0)}</span>
              <span className="text-rose-600">{t('macros.fat')} {formatGrams(meal.macros.fat ?? 0, 0)}</span>
            </span>
          )}
        </span>
      </button>
      {isExpanded && <TimelineMealDetails meal={meal} id={detailsId} onClose={onToggle} />}
    </div>
  );
}
