/**
 * Day Timeline Component
 * Today's meals. Below `lg`: a plain list in time order. From `lg` up: an
 * hour ruler with the meals laid out in flow next to their hour, so meals
 * close in time never cover each other, and a "now" line.
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Coffee } from 'lucide-react';
import type { Meal } from '../../types';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useNow } from '../../hooks/useNow';
import { formatHourLabel, getLocale } from '../../utils';
import { TimelineMealEntry } from './TimelineMealEntry';
import { getTimePeriod, getVisibleHourRange, mealsInHour, sortMealsByTime } from './timelineLayout';

/** Matches Tailwind's `lg` breakpoint */
const RULER_MEDIA_QUERY = '(min-width: 1024px)';

/** Height of an hour row without meals, in rem */
const EMPTY_HOUR_MIN_HEIGHT = 'min-h-[2rem]';

interface DayTimelineProps {
  meals: Meal[];
  isLoading?: boolean;
}

export function DayTimeline({ meals, isLoading }: DayTimelineProps) {
  const { t } = useTranslation('meals');
  const locale = getLocale();
  const showRuler = useMediaQuery(RULER_MEDIA_QUERY);
  const now = useNow();
  const [expandedMealId, setExpandedMealId] = useState<number | null>(null);

  const sortedMeals = useMemo(() => sortMealsByTime(meals), [meals]);
  const { startHour, endHour } = useMemo(() => getVisibleHourRange(sortedMeals), [sortedMeals]);
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, index) => startHour + index),
    [startHour, endHour],
  );

  const toggleMeal = (mealId: number) => {
    setExpandedMealId((current) => (current === mealId ? null : mealId));
  };

  const renderEntry = (meal: Meal) => (
    <TimelineMealEntry
      meal={meal}
      isExpanded={expandedMealId === meal.id}
      onToggle={() => toggleMeal(meal.id)}
    />
  );

  const header = (
    <div className="mb-4 flex items-center space-x-2">
      <Clock className="h-5 w-5 text-indigo-600" aria-hidden="true" />
      <h2 className="text-lg font-semibold text-gray-900">{t('dayTimeline.title')}</h2>
      {!isLoading && (
        <span className="ml-auto text-sm text-gray-500">
          {t('dayTimeline.mealCount', { count: meals.length })}
        </span>
      )}
    </div>
  );

  if (isLoading) {
    return (
      <div className="rounded-lg bg-white p-4 shadow-sm">
        {header}
        <div className="flex h-32 items-center justify-center text-gray-400">
          {t('dayTimeline.loading')}
        </div>
      </div>
    );
  }

  if (sortedMeals.length === 0) {
    return (
      <div className="rounded-lg bg-white p-4 shadow-sm">
        {header}
        <div className="py-6 text-center text-gray-400">
          <Coffee className="mx-auto mb-2 h-10 w-10 opacity-50" aria-hidden="true" />
          <p className="text-sm">{t('dayTimeline.noMeals')}</p>
        </div>
      </div>
    );
  }

  if (!showRuler) {
    return (
      <div className="rounded-lg bg-white p-4 shadow-sm">
        {header}
        <ul aria-label={t('dayTimeline.title')} className="space-y-2">
          {sortedMeals.map((meal) => (
            <li key={meal.id} className="min-w-0">{renderEntry(meal)}</li>
          ))}
        </ul>
      </div>
    );
  }

  const currentHour = now.getHours();
  const nowOffsetPercent = (now.getMinutes() / 60) * 100;

  return (
    <div className="rounded-lg bg-white p-4 shadow-sm">
      {header}
      <ol aria-label={t('dayTimeline.title')} className="overflow-hidden rounded-lg">
        {hours.map((hour) => {
          const period = getTimePeriod(hour);
          const hourMeals = mealsInHour(sortedMeals, hour);
          return (
            <li
              key={hour}
              className={`relative grid grid-cols-[3.5rem_minmax(0,1fr)] ${period.bgColor} ${EMPTY_HOUR_MIN_HEIGHT}`}
            >
              <div className={`pr-2 pt-1 text-right text-xs font-medium ${period.textColor}`}>
                {formatHourLabel(hour, locale)}
              </div>
              <ul className="relative z-10 min-w-0 space-y-2 border-l-2 border-gray-300 py-1 pl-3 pr-1">
                {hourMeals.map((meal) => (
                  <li key={meal.id} className="min-w-0">{renderEntry(meal)}</li>
                ))}
              </ul>
              {hour === currentHour && (
                <div
                  data-testid="timeline-now"
                  className="pointer-events-none absolute left-0 right-0 z-0 flex items-center"
                  style={{ top: `${nowOffsetPercent}%` }}
                >
                  <div className="w-12" />
                  <div className="-ml-1 h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" />
                  <div className="flex-1 border-t-2 border-dashed border-red-500 opacity-60" />
                  <div className="mr-1 rounded bg-red-500 px-1.5 py-0.5 text-xs font-bold text-white">
                    {t('dayTimeline.now')}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
