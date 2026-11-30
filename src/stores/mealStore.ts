/**
 * Meal Store
 * Global state management for meals and dashboard data using Zustand
 */

import { create } from 'zustand';
import { MealService } from '../services/mealService';
import { logger } from '../utils/logger';
import { getLocalDateString, getWeekString } from '../utils';
import { apiErrorMessage } from '../utils/apiErrors';
import type { 
  Meal, 
  DashboardOverview, 
  DailyStats,
  WeeklyStats,
  MonthlyStats,
} from '../types';

function getLocalClientTimestamp(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

/**
 * Meal store state
 */
interface MealState {
  // Data
  meals: Meal[];
  currentMeal: Meal | null;
  dashboardData: DashboardOverview | null;
  /** Dashboard "today" and "this week"; the statistics page never writes these. */
  todayStats: DailyStats | null;
  thisWeekStats: WeeklyStats | null;
  /** Statistics page period browsing. */
  dailyStats: DailyStats | null;
  weeklyStats: WeeklyStats | null;
  monthlyStats: MonthlyStats | null;

  // UI State
  /** True while at least one (non-silent) fetch is in flight. */
  isLoading: boolean;
  pendingFetches: number;
  isUploading: boolean;
  uploadProgress: number;
  /** Upload and undo errors: shown in the voice recorder card. */
  error: string | null;
  /** Data fetch errors: shown as an inline message on the page. */
  fetchError: string | null;
  /** Delete failure for one meal: shown next to the timeline. */
  deleteError: { mealId: number; message: string } | null;
  successMessage: string | null;
}

/**
 * Meal store actions
 */
interface MealActions {
  // Voice recording & meal creation
  uploadVoiceRecording: (audioFile: File) => Promise<Meal | null>;
  submitTextMeal: (text: string, language?: string) => Promise<Meal | null>;

  // Meal management
  revertMeal: (mealId: number) => Promise<boolean>;
  deleteMeal: (mealId: number) => Promise<boolean>;

  // Meal fetching
  fetchMeals: (params?: { date?: string; date_from?: string; date_to?: string }) => Promise<void>;
  fetchMealById: (mealId: number) => Promise<void>;

  // Dashboard & stats
  fetchDashboard: (silent?: boolean) => Promise<void>;
  fetchTodayStats: () => Promise<void>;
  fetchThisWeekStats: () => Promise<void>;
  fetchDailyStats: (date?: string) => Promise<void>;
  fetchWeeklyStats: (week?: string) => Promise<void>;
  fetchMonthlyStats: (month?: string) => Promise<void>;
  refreshDashboardData: () => Promise<void>;

  // UI helpers
  clearError: () => void;
  clearSuccess: () => void;
  resetUploadState: () => void;
  /** Restore the initial state and discard results of in-flight requests. */
  reset: () => void;
}

/**
 * Complete meal store type
 */
type MealStore = MealState & MealActions;

const INITIAL_STATE: MealState = {
  meals: [],
  currentMeal: null,
  dashboardData: null,
  todayStats: null,
  thisWeekStats: null,
  dailyStats: null,
  weeklyStats: null,
  monthlyStats: null,
  isLoading: false,
  pendingFetches: 0,
  isUploading: false,
  uploadProgress: 0,
  error: null,
  fetchError: null,
  deleteError: null,
  successMessage: null,
};

type FetchSlot =
  | 'meals'
  | 'meal'
  | 'dashboard'
  | 'today'
  | 'thisWeek'
  | 'daily'
  | 'weekly'
  | 'monthly';

/** Bumped by reset(); a request from an older session drops its result. */
let sessionId = 0;

/** Latest request number per slot; only the latest response is applied. */
const latestRequest: Record<FetchSlot, number> = {
  meals: 0,
  meal: 0,
  dashboard: 0,
  today: 0,
  thisWeek: 0,
  daily: 0,
  weekly: 0,
  monthly: 0,
};

type SetState = (
  partial: Partial<MealState> | ((state: MealStore) => Partial<MealState>),
) => void;

function errorDetail(error: unknown, fallback: string): string {
  return apiErrorMessage(error, fallback);
}

function withoutMeal<T extends { meals?: Meal[] }>(stats: T | null, mealId: number): T | null {
  return stats === null
    ? null
    : { ...stats, meals: stats.meals?.filter((meal) => meal.id !== mealId) ?? [] };
}

/**
 * Run one fetch: tracks the in-flight count, ignores superseded responses
 * for the same slot and responses that belong to a previous session.
 */
async function runFetch<T>(
  slot: FetchSlot,
  set: SetState,
  load: () => Promise<T>,
  apply: (value: T) => Partial<MealState>,
  fallbackMessage: string,
  silent: boolean,
): Promise<void> {
  const session = sessionId;
  latestRequest[slot] += 1;
  const requestId = latestRequest[slot];

  if (!silent) {
    set((state) => ({
      pendingFetches: state.pendingFetches + 1,
      isLoading: true,
      fetchError: null,
    }));
  }

  let update: Partial<MealState> = {};
  try {
    const value = await load();
    if (session === sessionId && requestId === latestRequest[slot]) {
      update = apply(value);
    }
  } catch (error) {
    if (!silent && session === sessionId && requestId === latestRequest[slot]) {
      update = { fetchError: errorDetail(error, fallbackMessage) };
    }
  }

  if (session !== sessionId) {
    return;
  }
  set((state) => {
    const pendingFetches = silent ? state.pendingFetches : Math.max(0, state.pendingFetches - 1);
    return { ...update, pendingFetches, isLoading: pendingFetches > 0 };
  });
}

/**
 * Meal store implementation
 */
export const useMealStore = create<MealStore>((set, get) => ({
  // ===== INITIAL STATE =====
  ...INITIAL_STATE,

  // ===== ACTIONS =====

  submitTextMeal: async (text, language) => {
    logger.state('mealStore', 'submitTextMeal:start', { textLength: text.length, language });
    const session = sessionId;

    set({
      isUploading: true,
      uploadProgress: 0,
      error: null,
      successMessage: null,
    });

    try {
      set({ uploadProgress: 30 });

      const clientTimestamp = getLocalClientTimestamp();
      const clientTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const payload = {
        text,
        language,
        client_timestamp: clientTimestamp,
        client_timezone: clientTimezone,
      };

      logger.api('POST', '/food/voice-inputs/text/', payload);
      const meal = await MealService.submitTextMeal(payload);
      logger.apiResponse('POST', '/food/voice-inputs/text/', 201, meal);
      if (session !== sessionId) {
        return null;
      }

      set({ uploadProgress: 100 });

      const currentMeals = get().meals;
      const calories = meal.total_calories != null ? Number(meal.total_calories) : null;
      const caloriesText = calories != null && !isNaN(calories)
        ? `${Math.round(calories)} calories recorded.`
        : 'Meal recorded.';

      logger.state('mealStore', 'submitTextMeal:success', { mealId: meal.id, calories: meal.total_calories });

      set({
        meals: [meal, ...currentMeals],
        currentMeal: meal,
        isUploading: false,
        uploadProgress: 0,
        successMessage: `Meal logged! ${caloriesText}`,
      });

      get().refreshDashboardData().catch(() => {
        // Silently ignore dashboard refresh errors
      });

      return meal;
    } catch (error) {
      logger.error('submitTextMeal failed:', error);
      if (session !== sessionId) {
        return null;
      }
      set({
        isUploading: false,
        uploadProgress: 0,
        error: errorDetail(error, 'Failed to process meal text. Please try again.'),
      });
      return null;
    }
  },

  /**
   * Upload voice recording and create meal
   */
  uploadVoiceRecording: async (audioFile: File) => {
    logger.state('mealStore', 'uploadVoiceRecording:start', { fileName: audioFile.name, size: audioFile.size });
    const session = sessionId;

    set({
      isUploading: true,
      uploadProgress: 0,
      error: null,
      successMessage: null
    });

    try {
      // Simulate progress (actual progress tracking would require XHR)
      set({ uploadProgress: 30 });

      logger.api('POST', '/food/voice-inputs/upload/', { fileName: audioFile.name });
      const meal = await MealService.uploadVoiceRecording(audioFile);
      logger.apiResponse('POST', '/food/voice-inputs/upload/', 200, meal);
      logger.debug('Meal object received:', meal);
      if (session !== sessionId) {
        return null;
      }

      set({ uploadProgress: 100 });

      // Add new meal to the list
      const currentMeals = get().meals;

      // Format success message - handle total_calories as string or number
      const calories = meal.total_calories != null ? Number(meal.total_calories) : null;
      const caloriesText = calories != null && !isNaN(calories)
        ? `${Math.round(calories)} calories recorded.`
        : 'Meal recorded.';

      logger.state('mealStore', 'uploadVoiceRecording:success', { mealId: meal.id, calories: meal.total_calories });

      set({
        meals: [meal, ...currentMeals],
        currentMeal: meal,
        isUploading: false,
        uploadProgress: 0,
        successMessage: `Meal logged! ${caloriesText}`,
      });

      // Refresh dashboard views in the background so charts and timelines stay current.
      get().refreshDashboardData().catch(() => {
        // Silently ignore dashboard refresh errors
      });

      return meal;
    } catch (error) {
      logger.error('uploadVoiceRecording failed:', error);
      if (session !== sessionId) {
        return null;
      }
      set({
        isUploading: false,
        uploadProgress: 0,
        error: errorDetail(error, 'Failed to process voice recording. Please try again.'),
      });
      return null;
    }
  },

  /**
   * Revert (undo) a recently created meal
   */
  revertMeal: async (mealId: number) => {
    logger.state('mealStore', 'revertMeal:start', { mealId });
    const session = sessionId;

    try {
      logger.api('POST', `/food/meals/${mealId}/revert/`, {});
      const response = await MealService.revertMeal(mealId);
      logger.apiResponse('POST', `/food/meals/${mealId}/revert/`, 200, response);
      if (session !== sessionId) {
        return false;
      }

      const currentMeal = get().currentMeal;
      logger.state('mealStore', 'revertMeal:success', { mealId, foodItemsDeleted: response.food_items_deleted });

      set((state) => ({
        meals: state.meals.filter((meal) => meal.id !== mealId),
        currentMeal: currentMeal?.id === mealId ? null : currentMeal,
        todayStats: withoutMeal(state.todayStats, mealId),
        dailyStats: withoutMeal(state.dailyStats, mealId),
        successMessage: `Meal undone. ${response.food_items_deleted} food items removed.`,
      }));

      // Refresh dashboard views in the background to get updated totals.
      get().refreshDashboardData().catch(() => {
        // Silently ignore dashboard refresh errors
      });

      return true;
    } catch (error) {
      logger.error('revertMeal failed:', error);
      if (session === sessionId) {
        set({ error: errorDetail(error, 'Failed to undo meal. The undo window may have expired.') });
      }
      return false;
    }
  },

  /**
   * Delete a meal within the allowed time window (3 hours)
   */
  deleteMeal: async (mealId: number) => {
    logger.state('mealStore', 'deleteMeal:start', { mealId });
    const session = sessionId;
    set({ deleteError: null });

    try {
      logger.api('DELETE', `/food/meals/${mealId}/delete/`, {});
      const response = await MealService.deleteMeal(mealId);
      logger.apiResponse('DELETE', `/food/meals/${mealId}/delete/`, 200, response);
      if (session !== sessionId) {
        return false;
      }

      const currentMeal = get().currentMeal;
      logger.state('mealStore', 'deleteMeal:success', { mealId, foodItemsDeleted: response.food_items_deleted });

      set((state) => ({
        meals: state.meals.filter((meal) => meal.id !== mealId),
        currentMeal: currentMeal?.id === mealId ? null : currentMeal,
        todayStats: withoutMeal(state.todayStats, mealId),
        dailyStats: withoutMeal(state.dailyStats, mealId),
        successMessage: `Meal deleted. ${response.food_items_deleted} food items removed.`,
      }));

      // Refresh dashboard views in the background to get updated totals.
      get().refreshDashboardData().catch(() => {
        // Silently ignore dashboard refresh errors
      });

      return true;
    } catch (error) {
      logger.error('deleteMeal failed:', error);
      if (session === sessionId) {
        set({
          deleteError: {
            mealId,
            message: errorDetail(error, 'Failed to delete meal. The delete window may have expired.'),
          },
        });
      }
      return false;
    }
  },

  fetchMeals: (params) => runFetch(
    'meals', set, () => MealService.getMeals(params),
    (meals) => ({ meals }), 'Failed to fetch meals.', false,
  ),

  fetchMealById: (mealId: number) => runFetch(
    'meal', set, () => MealService.getMealById(mealId),
    (currentMeal) => ({ currentMeal }), 'Failed to fetch meal details.', false,
  ),

  /**
   * @param silent - If true, don't update loading/error state (background refreshes)
   */
  fetchDashboard: (silent = false) => runFetch(
    'dashboard', set, () => MealService.getDashboardOverview(),
    (dashboardData) => ({ dashboardData }), 'Failed to fetch dashboard data.', silent,
  ),

  // The dashboard asks for the browser's local date, not the server's UTC date.
  fetchTodayStats: () => runFetch(
    'today', set, () => MealService.getDailyStats(getLocalDateString()),
    (todayStats) => ({ todayStats }), 'Failed to fetch daily statistics.', false,
  ),

  fetchThisWeekStats: () => runFetch(
    'thisWeek', set, () => MealService.getWeeklyStats(getWeekString(new Date())),
    (thisWeekStats) => ({ thisWeekStats }), 'Failed to fetch weekly statistics.', false,
  ),

  fetchDailyStats: (date?: string) => runFetch(
    'daily', set, () => MealService.getDailyStats(date),
    (dailyStats) => ({ dailyStats }), 'Failed to fetch daily statistics.', false,
  ),

  fetchWeeklyStats: (week?: string) => runFetch(
    'weekly', set, () => MealService.getWeeklyStats(week),
    (weeklyStats) => ({ weeklyStats }), 'Failed to fetch weekly statistics.', false,
  ),

  fetchMonthlyStats: (month?: string) => runFetch(
    'monthly', set, () => MealService.getMonthlyStats(month),
    (monthlyStats) => ({ monthlyStats }), 'Failed to fetch monthly statistics.', false,
  ),

  /**
   * Refresh the dashboard's own data without touching loading or error
   * state. The statistics page's period data is not overwritten.
   */
  refreshDashboardData: async () => {
    await Promise.all([
      get().fetchDashboard(true),
      runFetch('today', set, () => MealService.getDailyStats(getLocalDateString()),
        (todayStats) => ({ todayStats }), '', true),
      runFetch('thisWeek', set, () => MealService.getWeeklyStats(getWeekString(new Date())),
        (thisWeekStats) => ({ thisWeekStats }), '', true),
      runFetch('meals', set, () => MealService.getMeals(),
        (meals) => ({ meals }), '', true),
    ]);
  },

  clearError: () => set({ error: null }),

  clearSuccess: () => set({ successMessage: null }),

  resetUploadState: () => set({
    isUploading: false,
    uploadProgress: 0,
    currentMeal: null,
  }),

  reset: () => {
    sessionId += 1;
    set({ ...INITIAL_STATE });
  },
}));
