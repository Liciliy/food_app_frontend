/**
 * Authentication Store
 * Global state management for user authentication using Zustand
 */

import { create } from 'zustand';
import { AuthService } from '../services/authService';
import {
  storeToken,
  removeToken,
  getStoredToken,
  setUnauthorizedHandler,
  TOKEN_STORAGE_KEY,
} from '../services/api';
import i18n from 'i18next';
import { useMealStore } from './mealStore';
import { apiErrorMessage, throttledMessage } from '../utils/apiErrors';
import type { 
  AuthState, 
  LoginRequest, 
  AuthResponse,
  MfaMethodName,
  RegisterRequest, 
  ApiError,
  ProfileUpdateRequest,
  User,
} from '../types';

/**
 * Authentication store actions
 */
interface AuthActions {
  login: (credentials: LoginRequest) => Promise<void>;
  verifyMfaCode: (code: string) => Promise<void>;
  resendMfaCode: () => Promise<void>;
  cancelMfaChallenge: () => void;
  /** Show a confirmation on the sign-in form (after the session was cleared). */
  setSuccessMessage: (message: string) => void;
  register: (userData: RegisterRequest) => Promise<{ requiresVerification: boolean; message: string }>;
  verifyEmail: (key: string) => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  forceLogout: () => void;
  updateProfile: (data: ProfileUpdateRequest) => Promise<User>;
  uploadHealthContextVoice: (audio: File, healthContextAppliedAt?: string) => Promise<User>;
  clearError: () => void;
  clearSuccess: () => void;
  initializeAuth: () => Promise<void>;
  setLoading: (loading: boolean) => void;
}

/**
 * Extended auth state with success message
 */
interface ExtendedAuthState extends AuthState {
  successMessage: string | null;
  /** True only while the stored token is validated on startup. */
  isInitializing: boolean;
  isLoggingOut: boolean;
  isSavingProfile: boolean;
  isUploadingHealthContext: boolean;
  /**
   * Set when the password step answered `mfa_required`. Lives in memory
   * only: the ephemeral token must never reach localStorage.
   */
  mfaChallenge: { ephemeralToken: string; method: MfaMethodName } | null;
}

/** In-flight startup validation, so React StrictMode runs it once. */
let initializationPromise: Promise<void> | null = null;

/** The profile time zone is synced at most once per session. */
let timezoneSyncAttempted = false;

/**
 * Save the browser's time zone to the profile when it differs. Runs in the
 * background: it never blocks the UI and its failures are ignored.
 */
function syncBrowserTimezone(user: User, applyZone: (userId: number, zone: string) => void): void {
  if (timezoneSyncAttempted) {
    return;
  }
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (typeof browserZone !== 'string' || browserZone.length === 0 || browserZone === user.timezone) {
    return;
  }
  timezoneSyncAttempted = true;
  AuthService.updateProfile({ timezone: browserZone })
    .then((updated) => applyZone(user.id, updated.timezone ?? browserZone))
    .catch(() => {
      // Best effort: the next session tries again.
    });
}

/** Message for a failed MFA step; `expired` means: back to the password form. */
function mfaStepError(error: ApiError): { message: string; expired: boolean } {
  const isTokenProblem = error.status === 401 && (error.detail ?? '').toLowerCase().includes('token');
  let message = i18n.t('auth:mfa.login.invalidCode');
  if (isTokenProblem) {
    message = i18n.t('auth:mfa.login.sessionExpired');
  } else if (error.status === 429) {
    message = throttledMessage(error);
  } else if (error.status === 503) {
    message = i18n.t('auth:mfa.login.sendFailed');
  } else if (error.status !== 401) {
    message = error.detail ?? message;
  }
  return { message, expired: isTokenProblem };
}

/**
 * Complete authentication store interface
 */
type AuthStore = ExtendedAuthState & AuthActions;

/**
 * Authentication store implementation
 * Manages user authentication state and provides actions for auth operations
 */
const initialToken: string | null = getStoredToken();

export const useAuthStore = create<AuthStore>()(
    (set, get) => {
      /** Keep every other field of the user as it is now. */
      const applyTimezone = (userId: number, zone: string): void => {
        set((state) => (
          state.user !== null && state.user.id === userId
            ? { user: { ...state.user, timezone: zone } }
            : {}
        ));
      };

      /** Shared by the password step and the MFA code step. */
      const completeLogin = (response: AuthResponse): void => {
        // Store token in localStorage (API returns 'token' not 'key')
        storeToken(response.token);
        useMealStore.getState().reset();
        set({
          user: response.user,
          token: response.token,
          isAuthenticated: true,
          isLoading: false,
          mfaChallenge: null,
          error: null,
        });
        syncBrowserTimezone(response.user, applyTimezone);
      };

      return {
      // ===== INITIAL STATE =====
      user: null,
      token: initialToken,
      // Optimistic while the token is validated; AuthGuard shows a spinner.
      isAuthenticated: initialToken !== null,
      isLoading: false,
      isInitializing: initialToken !== null,
      isLoggingOut: false,
      isSavingProfile: false,
      isUploadingHealthContext: false,
      mfaChallenge: null,
      error: null,
      successMessage: null,

      // ===== ACTIONS =====

      /**
       * User login action
       * Authenticates user and stores token
       */
      login: async (credentials: LoginRequest) => {
        set({ isLoading: true, error: null, successMessage: null });

        try {
          const response = await AuthService.login(credentials);

          if ('mfa_required' in response) {
            // No token yet: ask for the second factor.
            set({
              isLoading: false,
              mfaChallenge: { ephemeralToken: response.ephemeral_token, method: response.method },
            });
            return;
          }
          completeLogin(response);
        } catch (error) {
          const apiError = error as ApiError;
          let errorMessage = 'Login failed. Please check your credentials.';
          
          // Throttling and a failed code email come before the text checks:
          // "verification code" must not look like an unverified account.
          if (apiError.status === 429) {
            errorMessage = throttledMessage(apiError);
          } else if (apiError.status === 503) {
            errorMessage = i18n.t('auth:mfa.login.sendFailed');
          } else if (apiError.detail?.toLowerCase().includes('verified') || 
              apiError.detail?.toLowerCase().includes('verification')) {
            errorMessage = 'Please verify your email address before logging in. Check your inbox for the verification link.';
          } else if (apiError.detail) {
            errorMessage = apiError.detail;
          }
          
          set({
            isLoading: false,
            error: errorMessage,
            isAuthenticated: false,
            user: null,
            token: null,
          });
          throw error;
        }
      },

      /**
       * Second login step: a code from the email, the app or a backup code.
       */
      verifyMfaCode: async (code: string) => {
        const challenge = get().mfaChallenge;
        if (challenge === null) {
          return;
        }
        set({ isLoading: true, error: null, successMessage: null });
        try {
          const response = await AuthService.loginWithCode({
            ephemeral_token: challenge.ephemeralToken,
            code,
          });
          completeLogin(response);
        } catch (error) {
          const { message, expired } = mfaStepError(error as ApiError);
          set({
            isLoading: false,
            error: message,
            mfaChallenge: expired ? null : challenge,
          });
          throw error;
        }
      },

      /**
       * Send the login code again (email method).
       */
      resendMfaCode: async () => {
        const challenge = get().mfaChallenge;
        if (challenge === null) {
          return;
        }
        set({ error: null, successMessage: null });
        try {
          await AuthService.resendLoginCode(challenge.ephemeralToken);
          set({ successMessage: i18n.t('auth:mfa.login.codeSent') });
        } catch (error) {
          const { message, expired } = mfaStepError(error as ApiError);
          set({ error: message, mfaChallenge: expired ? null : challenge });
          throw error;
        }
      },

      /** Back to the password form. */
      cancelMfaChallenge: () => {
        set({ mfaChallenge: null, error: null, successMessage: null });
      },

      setSuccessMessage: (message: string) => {
        set({ successMessage: message, error: null });
      },

      /**
       * User registration action
       * Creates new user account (requires email verification before login)
       */
      register: async (userData: RegisterRequest) => {
        set({ isLoading: true, error: null, successMessage: null });

        try {
          await AuthService.register(userData);
          
          // Registration successful - user needs to verify email
          const message = 'Registration successful! Please check your email to verify your account before logging in.';
          
          set({
            isLoading: false,
            error: null,
            successMessage: message,
          });
          
          return { requiresVerification: true, message };
        } catch (error) {
          const apiError = error as ApiError;
          let errorMessage = 'Registration failed. Please try again.';
          
          // Handle specific validation errors
          if (apiError.errors) {
            const errors = Object.values(apiError.errors).flat();
            errorMessage = errors.join(' ');
          } else if (apiError.non_field_errors) {
            errorMessage = apiError.non_field_errors.join(' ');
          } else if (apiError.detail) {
            errorMessage = apiError.detail;
          }

          set({
            isLoading: false,
            error: errorMessage,
          });
          throw error;
        }
      },

      /**
       * Verify email with key from verification link
       */
      verifyEmail: async (key: string) => {
        set({ isLoading: true, error: null, successMessage: null });

        try {
          await AuthService.verifyEmail({ key });
          
          set({
            isLoading: false,
            successMessage: 'Email verified successfully! You can now log in.',
            error: null,
          });
        } catch (error) {
          const apiError = error as ApiError;
          set({
            isLoading: false,
            error: apiError.detail || 'Email verification failed. The link may be invalid or expired.',
          });
          throw error;
        }
      },

      /**
       * Resend verification email
       */
      resendVerificationEmail: async (email: string) => {
        set({ isLoading: true, error: null, successMessage: null });

        try {
          await AuthService.resendVerificationEmail({ email });
          
          set({
            isLoading: false,
            successMessage: 'Verification email sent! Please check your inbox.',
            error: null,
          });
        } catch (error) {
          const apiError = error as ApiError;
          set({
            isLoading: false,
            error: apiError.detail || 'Failed to resend verification email.',
          });
          throw error;
        }
      },

      /**
       * User logout action
       * Clears authentication state and invalidates token
       */
      logout: async () => {
        set({ isLoggingOut: true });

        try {
          // Attempt to logout on server (invalidate token)
          await AuthService.logout();
        } catch (error) {
          // Continue with logout even if server request fails
          console.warn('Server logout failed, continuing with local logout', error);
        } finally {
          // Always clear local state
          get().forceLogout();
        }
      },

      /**
       * Clear the session locally (no server call). Used by logout, by the
       * 401 interceptor and when another tab logs out.
       */
      forceLogout: () => {
        removeToken();
        useMealStore.getState().reset();
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isInitializing: false,
          isLoggingOut: false,
          isSavingProfile: false,
          isUploadingHealthContext: false,
          isLoading: false,
          mfaChallenge: null,
          error: null,
          successMessage: null,
        });
        timezoneSyncAttempted = false;
      },

      /**
       * Update current user profile.
       */
      updateProfile: async (data: ProfileUpdateRequest) => {
        set({ isSavingProfile: true, error: null, successMessage: null });

        try {
          const user = await AuthService.updateProfile(data);
          set({
            user,
            isSavingProfile: false,
            error: null,
            successMessage: 'Profile updated successfully.',
          });
          return user;
        } catch (error) {
          const apiError = error as ApiError;
          const errorMessage = apiErrorMessage(apiError, 'Failed to update profile.');
          set({
            isSavingProfile: false,
            error: errorMessage,
          });
          throw error;
        }
      },

      /**
       * Upload voice note for health context updates.
       */
      uploadHealthContextVoice: async (audio: File, healthContextAppliedAt?: string) => {
        set({ isUploadingHealthContext: true, error: null, successMessage: null });

        try {
          const response = await AuthService.uploadHealthContextVoice(audio, healthContextAppliedAt);
          set({
            user: response.profile,
            isUploadingHealthContext: false,
            error: null,
            successMessage: 'Health context updated from voice note.',
          });
          return response.profile;
        } catch (error) {
          const apiError = error as ApiError;
          const errorMessage = apiErrorMessage(apiError, 'Failed to update health context from voice note.');
          set({
            isUploadingHealthContext: false,
            error: errorMessage,
          });
          throw error;
        }
      },

      /**
       * Clear error message
       */
      clearError: () => {
        set({ error: null });
      },

      /**
       * Clear success message
       */
      clearSuccess: () => {
        set({ successMessage: null });
      },

      /**
       * Set loading state
       */
      setLoading: (loading: boolean) => {
        set({ isLoading: loading });
      },

      /**
       * Initialize authentication on app startup
       * Validates existing token and loads user data
       */
      initializeAuth: () => {
        if (initializationPromise !== null) {
          return initializationPromise;
        }
        const token = getStoredToken();

        if (token === null) {
          // Drop any stale auth state (leave forms' messages alone otherwise).
          if (get().isAuthenticated || get().user !== null || get().isInitializing) {
            get().forceLogout();
          }
          return Promise.resolve();
        }

        set({ isInitializing: true, token });

        initializationPromise = (async () => {
          try {
            // Validate token and get user data
            const user = await AuthService.validateToken();
            set({ user, isAuthenticated: true, isInitializing: false, error: null });
            syncBrowserTimezone(user, applyTimezone);
          } catch {
            // Token is invalid, clear auth state
            get().forceLogout();
          } finally {
            initializationPromise = null;
          }
        })();
        return initializationPromise;
      },
      };
    }
);

// Single place that reacts to a rejected session.
setUnauthorizedHandler(() => useAuthStore.getState().forceLogout());

// Logging out in one tab logs out the others.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event: StorageEvent) => {
    const isTokenEvent = event.key === null || event.key === TOKEN_STORAGE_KEY;
    if (isTokenEvent && getStoredToken() === null && useAuthStore.getState().isAuthenticated) {
      useAuthStore.getState().forceLogout();
    }
  });
}
