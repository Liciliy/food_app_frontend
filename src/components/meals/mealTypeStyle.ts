/**
 * Meal type styling shared by the meal card and the day timeline
 */

export interface MealTypeStyle {
  bgColor: string;
  textColor: string;
  icon: string;
  translationKey: string;
}

/**
 * Badge colours, icon and translation key for a meal type
 */
export function getMealTypeStyle(mealType: string): MealTypeStyle {
  switch (mealType) {
    case 'breakfast':
      return { bgColor: 'bg-yellow-100', textColor: 'text-yellow-700', icon: '🌅', translationKey: 'mealTypes.breakfast' };
    case 'lunch':
      return { bgColor: 'bg-orange-100', textColor: 'text-orange-700', icon: '☀️', translationKey: 'mealTypes.lunch' };
    case 'dinner':
      return { bgColor: 'bg-purple-100', textColor: 'text-purple-700', icon: '🌙', translationKey: 'mealTypes.dinner' };
    case 'snack':
      return { bgColor: 'bg-green-100', textColor: 'text-green-700', icon: '🍎', translationKey: 'mealTypes.snack' };
    case 'water':
      return { bgColor: 'bg-cyan-100', textColor: 'text-cyan-700', icon: '💧', translationKey: 'mealTypes.water' };
    case 'drinks':
      return { bgColor: 'bg-sky-100', textColor: 'text-sky-700', icon: '🥤', translationKey: 'mealTypes.drinks' };
    default:
      return { bgColor: 'bg-gray-100', textColor: 'text-gray-700', icon: '🍽️', translationKey: 'mealTypes.unknown' };
  }
}

const DOT_COLORS: Record<string, string> = {
  breakfast: 'bg-amber-500',
  lunch: 'bg-orange-500',
  dinner: 'bg-purple-500',
  snack: 'bg-green-500',
  water: 'bg-cyan-500',
  drinks: 'bg-sky-500',
};

/**
 * Solid colour of the dot that marks a meal on the timeline
 */
export function getMealTypeDotColor(mealType: string): string {
  return DOT_COLORS[mealType] ?? 'bg-gray-500';
}
