/**
 * API Configuration and Base Setup
 * 
 * This module configures the Axios HTTP client with:
 * - Base URL from environment variables
 * - Automatic authentication token injection
 * - Consistent error handling and formatting
 * - Request/response interceptors
 * 
 * @module services/api
 */

import axios, { type AxiosResponse, type AxiosError } from 'axios';
import type { ApiError } from '../types';

/**
 * Base URL for the Food Tracking API
 * Configured via VITE_API_BASE_URL environment variable
 * Defaults to localhost:8000/api for development
 * 
 * @example
 * // In .env file:
 * // VITE_API_BASE_URL=https://api.yourfoodtracker.com/api
 */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

/**
 * Configured Axios instance for API calls
 * 
 * Features:
 * - Automatic token injection via request interceptor
 * - Global 401 handling (redirects to login)
 * - Consistent error formatting
 * - 30 second timeout for standard requests
 * 
 * @example
 * ```ts
 * const response = await apiClient.get('/food/meals/');
 * ```
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30 seconds timeout
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Storage key for authentication token
 */
export const TOKEN_STORAGE_KEY = 'food_app_auth_token';

/**
 * Called when the API rejects the session (401). The auth store registers
 * its `forceLogout` here, so this module never imports the stores.
 */
let unauthorizedHandler: (() => void) | null = null;

export const setUnauthorizedHandler = (handler: (() => void) | null): void => {
  unauthorizedHandler = handler;
};

/**
 * Calls made without a session: they never carry the token and a 401 from
 * them does not end the session. `/auth/login/` also covers the MFA code
 * step (`/auth/login/code/`).
 */
const SESSIONLESS_URL_PREFIXES = ['/auth/login/', '/auth/registration/', '/auth/password/reset/'];

/** Client-side error codes, next to the backend `code` values. */
export const CLIENT_ERROR_CODES = {
  network: 'network_error',
  timeout: 'timeout',
} as const;

/**
 * Get authentication token from localStorage
 */
export const getStoredToken = (): string | null => {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
};

/**
 * Store authentication token in localStorage
 */
export const storeToken = (token: string): void => {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
};

/**
 * Remove authentication token from localStorage
 */
export const removeToken = (): void => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
};

/**
 * Request interceptor to automatically add authentication token
 */
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    const url = config.url ?? '';
    const isSessionless = SESSIONLESS_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
    if (token && !isSessionless) {
      config.headers.Authorization = `Token ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * Response interceptor for consistent error handling
 */
apiClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError) => {
    // Handle authentication errors globally
    if (error.response?.status === 401) {
      const url = error.config?.url ?? '';
      const isSessionless = SESSIONLESS_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
      const sentAuthorization = error.config?.headers?.Authorization;
      const currentToken = getStoredToken();
      // A late 401 for an old token must not log out a newer session.
      const isStale = typeof sentAuthorization === 'string'
        && currentToken !== null
        && sentAuthorization !== `Token ${currentToken}`;
      if (!isSessionless && !isStale) {
        removeToken();
        // The store clears its state; AuthGuard then navigates to /auth.
        unauthorizedHandler?.();
      }
    }

    // Format error for consistent handling
    const apiError: ApiError = {
      detail: 'An unexpected error occurred',
      message: 'Please try again later',
    };

    if (error.response === undefined) {
      const isTimeout = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
      apiError.code = isTimeout ? CLIENT_ERROR_CODES.timeout : CLIENT_ERROR_CODES.network;
    } else {
      apiError.status = error.response.status;
      const retryAfter = Number(error.response.headers?.['retry-after']);
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        apiError.retryAfterSeconds = retryAfter;
      }
    }

    if (error.response?.data) {
      const errorData = error.response.data as ApiError & Record<string, unknown>;
      // DRF returns field errors at the top level, e.g. { email: ['...'] }.
      const fieldErrors: Record<string, string[]> = {};
      for (const [key, value] of Object.entries(errorData)) {
        if (!['detail', 'message', 'errors', 'non_field_errors'].includes(key) && Array.isArray(value)) {
          fieldErrors[key] = value.map(String);
        }
      }
      apiError.errors = errorData.errors ?? (Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined);
      apiError.non_field_errors = errorData.non_field_errors;
      if (typeof errorData.code === 'string') {
        apiError.code = errorData.code;
      }
      // Form-level errors (e.g. bad credentials) come in non_field_errors.
      // django-trench answers `{ "error": "..." }` for enrolment problems.
      const trenchError = typeof errorData.error === 'string' ? errorData.error : undefined;
      apiError.detail =
        errorData.detail || errorData.message || errorData.non_field_errors?.[0] || trenchError || apiError.detail;
    } else if (error.message) {
      apiError.detail = error.message;
    }

    return Promise.reject(apiError);
  }
);

/**
 * Helper function to handle multipart form data uploads
 */
export const createFormData = (data: Record<string, unknown>): FormData => {
  const formData = new FormData();
  
  Object.entries(data).forEach(([key, value]) => {
    if (value instanceof File) {
      formData.append(key, value);
    } else if (value !== null && value !== undefined) {
      formData.append(key, String(value));
    }
  });
  
  return formData;
};
