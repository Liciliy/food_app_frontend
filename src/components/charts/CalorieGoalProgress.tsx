/**
 * Calorie Goal Progress Component
 * Shows progress toward monthly calorie goals
 */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Target, TrendingUp, TrendingDown } from 'lucide-react';
import type { MonthlyStats } from '../../types';
import { getLocale, getMonthString } from '../../utils';

/** Progress (percent of the expected intake so far) that counts as on track. */
const BAND_ON_TRACK_MIN = 90;
const BAND_ON_TRACK_MAX = 110;

const BAND_STYLES = {
  under: { text: 'text-yellow-600', stroke: '#eab308', labelKey: 'charts.bandUnder' },
  onTrack: { text: 'text-green-600', stroke: '#22c55e', labelKey: 'charts.bandOnTrack' },
  over: { text: 'text-red-600', stroke: '#ef4444', labelKey: 'charts.bandOver' },
} as const;

interface CalorieGoalProgressProps {
  monthlyStats: MonthlyStats | null;
  dailyGoal?: number;
  isLoading?: boolean;
}

/**
 * Calorie goal progress for monthly view
 */
export function CalorieGoalProgress({ 
  monthlyStats, 
  dailyGoal = 2000,
  isLoading 
}: CalorieGoalProgressProps) {
  const { t } = useTranslation('stats');
  
  const stats = useMemo(() => {
    const daysInMonth = monthlyStats?.days_in_month || 30;
    const totalCalories = Number(monthlyStats?.total_calories) || 0;
    const avgDaily = Number(monthlyStats?.average_daily_calories) || 0;

    // Days that count toward the expected intake: all days of a past month,
    // the days so far in the current month, none in a future month.
    const now = new Date();
    const currentMonth = getMonthString(now);
    const selectedMonth = monthlyStats?.month ?? currentMonth;
    let daysElapsed = daysInMonth;
    if (selectedMonth === currentMonth) {
      daysElapsed = now.getDate();
    } else if (selectedMonth > currentMonth) {
      daysElapsed = 0;
    }

    const expectedSoFar = dailyGoal * daysElapsed;
    const progress = expectedSoFar > 0 ? (totalCalories / expectedSoFar) * 100 : 0;
    // Average over the days that count, not over the whole month.
    const variance = daysElapsed > 0 ? totalCalories / daysElapsed - dailyGoal : 0;
    let band: 'under' | 'onTrack' | 'over' = 'onTrack';
    if (progress < BAND_ON_TRACK_MIN) {
      band = 'under';
    } else if (progress > BAND_ON_TRACK_MAX) {
      band = 'over';
    }

    return {
      totalCalories,
      avgDaily,
      daysElapsed,
      progress,
      variance,
      band,
    };
  }, [monthlyStats, dailyGoal]);

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('charts.monthlyProgress')}</h3>
        <div className="h-48 flex items-center justify-center">
          <div className="animate-pulse text-gray-400">{t('charts.loading')}</div>
        </div>
      </div>
    );
  }

  const bandStyle = BAND_STYLES[stats.band];
  const hasProgress = stats.daysElapsed > 0;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-semibold text-gray-900">{t('charts.monthlyProgress')}</h3>
        <div className="flex items-center text-sm text-gray-500">
          <Target className="w-4 h-4 mr-1" />
          {t('charts.goal')}: {dailyGoal.toLocaleString(getLocale())} {t('summary.kcal')}/{t('period.day').toLowerCase()}
        </div>
      </div>

      {/* Progress Ring */}
      <div className="flex items-center justify-center mb-6">
        <div className="relative">
          <svg className="w-32 h-32 transform -rotate-90">
            <circle
              cx="64"
              cy="64"
              r="56"
              fill="none"
              stroke="#e5e7eb"
              strokeWidth="12"
            />
            <circle
              cx="64"
              cy="64"
              r="56"
              fill="none"
              stroke={bandStyle.stroke}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 56}`}
              strokeDashoffset={`${2 * Math.PI * 56 * (1 - Math.min(stats.progress, 100) / 100)}`}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`text-2xl font-bold ${hasProgress ? bandStyle.text : 'text-gray-400'}`}>
              {hasProgress ? `${Math.round(stats.progress)}%` : '-'}
            </span>
            <span className="text-xs text-gray-500">{t('charts.ofGoal')}</span>
          </div>
        </div>
      </div>

      <p
        className={`mb-6 -mt-2 text-center text-sm font-medium ${hasProgress ? bandStyle.text : 'text-gray-500'}`}
        data-testid="goal-band"
      >
        {hasProgress ? t(bandStyle.labelKey) : t('charts.futureMonth')}
      </p>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-4">
        <div className="text-center p-3 bg-gray-50 rounded-lg">
          <p className="text-xs text-gray-500 mb-1">{t('charts.totalConsumed')}</p>
          <p className="text-lg font-bold text-gray-900">
            {stats.totalCalories.toLocaleString(getLocale())}
            <span className="text-sm font-normal text-gray-500 ml-1">{t('summary.kcal')}</span>
          </p>
        </div>
        <div className="text-center p-3 bg-gray-50 rounded-lg">
          <p className="text-xs text-gray-500 mb-1">{t('summary.dailyAverage')}</p>
          <p className="text-lg font-bold text-gray-900">
            {Math.round(stats.avgDaily).toLocaleString(getLocale())}
            <span className="text-sm font-normal text-gray-500 ml-1">{t('summary.kcal')}</span>
          </p>
        </div>
      </div>

      {/* Variance Indicator */}
      <div className="mt-4 pt-4 border-t border-gray-100">
        <div className="flex items-center justify-between">
          <span className="text-sm text-gray-600">{t('charts.dailyVariance')}</span>
          <div className={`flex items-center ${hasProgress ? bandStyle.text : 'text-gray-400'}`}>
            {stats.variance > 0 ? (
              <TrendingUp className="w-4 h-4 mr-1" />
            ) : (
              <TrendingDown className="w-4 h-4 mr-1" />
            )}
            <span className="font-medium">
              {stats.variance > 0 ? '+' : ''}{Math.round(stats.variance).toLocaleString(getLocale())} {t('summary.kcal')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
