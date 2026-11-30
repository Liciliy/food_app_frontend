/**
 * Utility Functions
 * Common helper functions used throughout the application
 */

import { clsx, type ClassValue } from 'clsx';
import i18n from 'i18next';

// Re-export logger for convenient access
export { logger } from './logger';

/**
 * Utility function to merge CSS classes
 * Combines clsx for conditional classes with proper string handling
 */
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/**
 * BCP 47 locale for Intl formatting, following the active UI language
 */
export function getLocale(): string {
  return i18n.language?.startsWith('uk') ? 'uk-UA' : 'en-US';
}

/**
 * Format date to readable string
 * @param date - Date to format
 * @param options - Intl.DateTimeFormat options
 * @returns Formatted date string
 */
export function formatDate(
  date: Date | string,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  },
  locale = getLocale()
): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, options).format(dateObj);
}

/**
 * Weekday name for a YYYY-MM-DD date, read as a local calendar date
 * @param isoDate - Date in YYYY-MM-DD format
 * @param style - 'short' (Mon) or 'long' (Monday)
 */
export function formatWeekday(isoDate: string, style: 'short' | 'long' = 'short', locale = getLocale()): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { weekday: style }).format(new Date(year, month - 1, day));
}

/**
 * Short month and day for a YYYY-MM-DD date, read as a local calendar date
 */
export function formatShortDate(isoDate: string, locale = getLocale()): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

/**
 * A YYYY-MM-DD date, read as a local calendar date, in the active language
 */
export function formatIsoDate(
  isoDate: string,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
  locale = getLocale(),
): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, options).format(new Date(year, month - 1, day));
}

/**
 * Readable label for a report period key: "2026-W42" becomes
 * "Week 42, Oct 12 - Oct 18", "2026-10" becomes "October 2026" and
 * "2026-10-14" a full date. Unknown formats are returned unchanged.
 */
export function formatPeriodKey(periodKey: string, locale = getLocale()): string {
  const weekMatch = /^(\d{4})-W(\d{2})$/.exec(periodKey);
  if (weekMatch !== null) {
    const isoYear = Number(weekMatch[1]);
    const week = Number(weekMatch[2]);
    // ISO week 1 contains Jan 4; step back to its Monday.
    const jan4 = new Date(Date.UTC(isoYear, 0, 4));
    const mondayOffset = (jan4.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(isoYear, 0, 4 - mondayOffset + (week - 1) * 7));
    const sunday = new Date(monday.getTime() + 6 * 86400000);
    const toIso = (date: Date): string => date.toISOString().slice(0, 10);
    const range = `${formatShortDate(toIso(monday), locale)} - ${formatShortDate(toIso(sunday), locale)}`;
    return i18n.t('stats:period.weekLabel', { week, range });
  }
  if (/^\d{4}-\d{2}$/.test(periodKey)) {
    return formatIsoDate(`${periodKey}-01`, { month: 'long', year: 'numeric' }, locale);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(periodKey)) {
    return formatIsoDate(periodKey, { year: 'numeric', month: 'long', day: 'numeric' }, locale);
  }
  return periodKey;
}

/**
 * Hour-of-day axis label: "8 AM" in English, "8:00" in 24-hour locales
 */
export function formatHourLabel(hour: number, locale = getLocale()): string {
  const date = new Date(2000, 0, 1, hour);
  return locale === 'en-US'
    ? new Intl.DateTimeFormat(locale, { hour: 'numeric' }).format(date)
    : new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

/**
 * Local calendar date as YYYY-MM-DD (toISOString() would give the UTC date)
 * @param date - Date to format (default: now)
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format time from date
 * @param date - Date to extract time from
 * @returns Time string in HH:MM format
 */
export function formatTime(date: Date | string): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(getLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dateObj);
}

/**
 * Format meal time with timezone awareness
 * @param consumedAt - ISO date string of when meal was consumed
 * @param userTimezone - User's timezone at meal logging (IANA format)
 * @returns Formatted date and time string
 */
export function formatMealTime(
  consumedAt: string,
  userTimezone?: string | null
): string {
  const dateObj = new Date(consumedAt);
  
  // If we have the user's timezone, format in that timezone
  if (userTimezone) {
    return dateObj.toLocaleString(getLocale(), {
      timeZone: userTimezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  
  // Fallback to browser's timezone
  return dateObj.toLocaleString(getLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Format calories with proper rounding
 * @param calories - Calorie value to format (number or string)
 * @returns Formatted calorie string
 */
export function formatCalories(calories: number | string | null | undefined): string {
  if (calories == null) return '0';
  const num = typeof calories === 'string' ? parseFloat(calories) : calories;
  return isNaN(num) ? '0' : Math.round(num).toLocaleString(getLocale());
}

/**
 * Format grams in the active language ("38.0g" / "38,0г")
 * @param value - Amount in grams
 * @param digits - Decimal places
 */
export function formatGrams(value: number, digits = 1): string {
  const amount = value.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${amount}${i18n.t('common:gramsShort')}`;
}

/**
 * Format macros to one decimal place
 * @param value - Macro value to format (number or string)
 * @returns Formatted macro string with a localized gram suffix
 */
export function formatMacros(value: number | string | null | undefined): string {
  const num = value == null ? 0 : typeof value === 'string' ? parseFloat(value) : value;
  return formatGrams(isNaN(num) ? 0 : num);
}

/**
 * Capitalize first letter of string
 * @param str - String to capitalize
 * @returns Capitalized string, or empty string if input is nullish
 */
export function capitalize(str: string | null | undefined): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Validate email format
 * @param email - Email to validate
 * @returns True if email is valid
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * ISO 8601 week string in YYYY-WNN format (Monday start; week 1 contains
 * Jan 4), as the backend uses, from the local calendar date.
 * @param date - Date to get the week for
 */
export function getWeekString(date: Date): string {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const isoWeekday = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - isoWeekday); // Thursday of this week
  const isoYear = target.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const weekNumber = Math.ceil(((target.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${isoYear}-W${weekNumber.toString().padStart(2, '0')}`;
}

/**
 * Get month string from date
 * @param date - Date to get month string for
 * @returns Month string in YYYY-MM format
 */
export function getMonthString(date: Date): string {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Debounce function
 * @param func - Function to debounce
 * @param wait - Wait time in milliseconds
 * @returns Debounced function
 */
export function debounce<T extends (...args: never[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}
