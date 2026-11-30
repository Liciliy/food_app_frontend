/**
 * Authentication Service
 * Handles user authentication, registration, and profile management
 */

import { apiClient } from './api';
import { createFormData } from './api';
import type { 
  User, 
  AuthResponse, 
  LoginResponse,
  MfaLoginCodeRequest,
  PasswordResetConfirmRequest,
  LoginRequest, 
  RegisterRequest,
  RegisterResponse,
  VerifyEmailRequest,
  ResendVerificationRequest,
  ProfileUpdateRequest,
  HealthContextVoiceUploadResponse,
} from '../types';

/**
 * Authentication service class
 * Provides methods for all authentication-related API operations
 */
export class AuthService {
  /**
   * User login
   * @param credentials - Email and password
   * @returns Promise with user data and authentication token
   */
  static async login(credentials: LoginRequest): Promise<LoginResponse> {
    const response = await apiClient.post<LoginResponse>('/auth/login/', credentials);
    return response.data;
  }

  /**
   * Second login step for users with MFA: ephemeral token plus a code
   * (or a backup code). Answers like a normal login.
   */
  static async loginWithCode(data: MfaLoginCodeRequest): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>('/auth/login/code/', data);
    return response.data;
  }

  /** Send the login code again (email method only; harmless for app). */
  static async resendLoginCode(ephemeralToken: string): Promise<void> {
    await apiClient.post('/auth/login/code/resend/', { ephemeral_token: ephemeralToken });
  }

  /** Ask the backend to email a reset link. Always answers 200 for valid emails. */
  static async requestPasswordReset(email: string): Promise<void> {
    await apiClient.post('/auth/password/reset/', { email });
  }

  /** Set a new password with the uid and token from the emailed link. */
  static async confirmPasswordReset(data: PasswordResetConfirmRequest): Promise<void> {
    await apiClient.post('/auth/password/reset/confirm/', data);
  }

  /**
   * User registration
   * Note: Token is NOT returned until email is verified
   * @param userData - Email, names, and password confirmation
   * @returns Promise with registration confirmation
   */
  static async register(userData: RegisterRequest): Promise<RegisterResponse> {
    const response = await apiClient.post<RegisterResponse>('/auth/registration/', userData);
    return response.data;
  }

  /**
   * Verify email with key from verification email
   * @param data - Verification key from email link
   * @returns Promise that resolves when email is verified
   */
  static async verifyEmail(data: VerifyEmailRequest): Promise<{ detail: string }> {
    const response = await apiClient.post<{ detail: string }>('/auth/registration/verify-email/', data);
    return response.data;
  }

  /**
   * Resend verification email
   * @param data - Email address to resend verification to
   * @returns Promise that resolves when email is sent
   */
  static async resendVerificationEmail(data: ResendVerificationRequest): Promise<{ detail: string }> {
    const response = await apiClient.post<{ detail: string }>('/auth/registration/resend-email/', data);
    return response.data;
  }

  /**
   * User logout
   * Invalidates the current session token on the server
   * @returns Promise that resolves when logout is complete
   */
  static async logout(): Promise<void> {
    await apiClient.post('/auth/logout/');
  }

  /**
   * Get current user profile
   * @returns Promise with current user information
   */
  static async getCurrentUser(): Promise<User> {
    const response = await apiClient.get<User>('/auth/profile/');
    return response.data;
  }

  /**
   * Update current user profile and health context fields.
   */
  static async updateProfile(data: ProfileUpdateRequest): Promise<User> {
    const response = await apiClient.patch<User>('/auth/profile/update/', data);
    return response.data;
  }

  /**
   * Upload voice audio for health context updates.
   */
  static async uploadHealthContextVoice(audio: File, healthContextAppliedAt?: string): Promise<HealthContextVoiceUploadResponse> {
    const formData = createFormData({
      audio,
      health_context_applied_at: healthContextAppliedAt,
    });

    const response = await apiClient.post<HealthContextVoiceUploadResponse>('/auth/profile/health-context/voice/', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 60000,
    });

    return response.data;
  }

  /**
   * Validate if current token is still valid
   * @returns Promise that resolves if token is valid, rejects otherwise
   */
  static async validateToken(): Promise<User> {
    return this.getCurrentUser();
  }
}
