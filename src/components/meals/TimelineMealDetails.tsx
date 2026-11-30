/**
 * Expanded part of a timeline meal: description, food items, macros,
 * micronutrients, and the delete flow (inline confirm, 3-hour window).
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Trash2, Loader2, Utensils } from 'lucide-react';
import type { Meal } from '../../types';
import { useMealStore } from '../../stores/mealStore';
import { formatCalories, formatMacros } from '../../utils';
import { MicronutrientsSection } from './MicronutrientsSection';
import { canDeleteMeal } from './timelineLayout';

/** Visible meal items before "+N more" */
const MAX_VISIBLE_ITEMS = 5;

/** 44 px tap target on phones, compact from `sm` up */
const ICON_BUTTON_CLASS = 'flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded p-1 text-gray-400 transition-colors sm:min-h-0 sm:min-w-0';

interface TimelineMealDetailsProps {
  meal: Meal;
  id: string;
  onClose: () => void;
}

interface MacroBarProps {
  label: string;
  grams: number;
  barMax: number;
  valueClass: string;
  barClass: string;
}

function MacroBar({ label, grams, barMax, valueClass, barClass }: MacroBarProps) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-sm font-medium ${valueClass}`}>{formatMacros(grams)}</p>
      <div className="mt-1 h-1 w-full rounded-full bg-gray-200">
        <div
          className={`h-full rounded-full ${barClass}`}
          style={{ width: `${Math.min((grams / barMax) * 100, 100)}%` }}
        />
      </div>
    </div>
  );
}

export function TimelineMealDetails({ meal, id, onClose }: TimelineMealDetailsProps) {
  const { t } = useTranslation('meals');
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const { deleteMeal, deleteError } = useMealStore();

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    const success = await deleteMeal(meal.id);
    setIsDeleting(false);
    setShowDeleteConfirm(false);
    if (success) {
      onClose();
    }
  };

  return (
    <div id={id} className="min-w-0 border-t border-gray-100 p-3 sm:p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm text-gray-700">
          {meal.description}
        </p>
        <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-1">
          {canDeleteMeal(meal) && !showDeleteConfirm && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className={`${ICON_BUTTON_CLASS} hover:bg-red-50 hover:text-red-500`}
              title={t('dayTimeline.deleteMeal')}
              aria-label={t('dayTimeline.deleteMeal')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${ICON_BUTTON_CLASS} hover:bg-gray-100 hover:text-gray-600`}
            aria-label={t('dayTimeline.closeMeal')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {deleteError !== null && deleteError.mealId === meal.id && (
        <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
          {deleteError.message}
        </div>
      )}

      {showDeleteConfirm && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2">
          <p className="mb-2 text-xs text-red-700">{t('dayTimeline.deleteConfirm')} {t('dayTimeline.deleteWarning')}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="flex min-h-[2.75rem] flex-1 items-center justify-center rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50 sm:min-h-0"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" />
                  {t('dayTimeline.deleting')}
                </>
              ) : (
                t('common:delete')
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(false)}
              disabled={isDeleting}
              className="min-h-[2.75rem] flex-1 rounded bg-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-300 disabled:opacity-50 sm:min-h-0"
            >
              {t('common:cancel')}
            </button>
          </div>
        </div>
      )}

      {meal.items && meal.items.length > 0 && (
        <div className="mb-3 space-y-2">
          <div className="flex items-center text-xs text-gray-500">
            <Utensils className="mr-1 h-3 w-3" aria-hidden="true" />
            {t('mealCard.itemsCount', { count: meal.items.length })}
          </div>
          <div className="flex flex-wrap gap-1">
            {meal.items.slice(0, MAX_VISIBLE_ITEMS).map((item) => (
              <span
                key={item.id}
                className="inline-flex max-w-full items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700"
              >
                <span className="truncate">{item.name_in_english || item.name}</span>
                <span className="ml-1 shrink-0 text-gray-500">({formatCalories(item.calories_total)})</span>
              </span>
            ))}
            {meal.items.length > MAX_VISIBLE_ITEMS && (
              <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                {t('mealCard.moreItems', { count: meal.items.length - MAX_VISIBLE_ITEMS })}
              </span>
            )}
          </div>
        </div>
      )}

      {meal.macros && (
        <div className="grid grid-cols-3 gap-3 border-t border-gray-100 pt-2">
          <MacroBar label={t('macros.protein')} grams={meal.macros.protein ?? 0} barMax={50} valueClass="text-blue-600" barClass="bg-blue-500" />
          <MacroBar label={t('macros.carbs')} grams={meal.macros.carbs ?? 0} barMax={100} valueClass="text-yellow-600" barClass="bg-yellow-500" />
          <MacroBar label={t('macros.fat')} grams={meal.macros.fat ?? 0} barMax={50} valueClass="text-red-600" barClass="bg-red-500" />
        </div>
      )}

      <MicronutrientsSection meal={meal} className="mt-4" />
    </div>
  );
}
