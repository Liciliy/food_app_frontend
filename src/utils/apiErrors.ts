/**
 * Turns an API error (built in services/api.ts) into a translated message.
 *
 * Order: known backend or client `code`, then 429, then the first field
 * error, then the backend `detail`, then the caller's fallback text.
 */

import i18n from 'i18next';
import type { ApiError } from '../types';

/** Longest text the meal text endpoint accepts. */
export const MEAL_TEXT_MAX_CHARACTERS = 2000;

/** Codes that have a translation under `common:apiErrors`. */
const TRANSLATED_CODES: readonly string[] = [
  'transcription_unavailable',
  'analysis_invalid',
  'ai_service_unavailable',
  'text_too_long',
  'audio_too_large',
  'network_error',
  'timeout',
];

const THROTTLED_STATUS = 429;

export function throttledMessage(error: ApiError): string {
  return error.retryAfterSeconds === undefined
    ? i18n.t('common:apiErrors.throttled')
    : i18n.t('common:apiErrors.throttledWait', { seconds: error.retryAfterSeconds });
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  const apiError: ApiError = typeof error === 'object' && error !== null ? error : {};
  let message: string = fallback;
  const firstFieldError = Object.values(apiError.errors ?? {}).flat()[0];

  if (apiError.code !== undefined && TRANSLATED_CODES.includes(apiError.code)) {
    message = i18n.t(`common:apiErrors.${apiError.code}`, { max: MEAL_TEXT_MAX_CHARACTERS });
  } else if (apiError.status === THROTTLED_STATUS) {
    message = throttledMessage(apiError);
  } else if (typeof firstFieldError === 'string' && firstFieldError.length > 0) {
    message = firstFieldError;
  } else if (typeof apiError.detail === 'string' && apiError.detail.length > 0) {
    message = apiError.detail;
  }
  return message;
}
