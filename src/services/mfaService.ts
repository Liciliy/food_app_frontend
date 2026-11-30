/**
 * MFA enrolment service (profile page). Paths follow the backend guide:
 * the doubled `mfa/mfa/` in three of them is how django-trench mounts them.
 */

import { apiClient } from './api';
import type { MfaActiveMethod, MfaConfig, MfaMethodName } from '../types';

interface BackupCodesResponse {
  backup_codes: string[];
}

export class MfaService {
  static async getConfig(): Promise<MfaConfig> {
    const response = await apiClient.get<MfaConfig>('/auth/mfa/mfa/config/');
    return response.data;
  }

  static async getActiveMethods(): Promise<MfaActiveMethod[]> {
    const response = await apiClient.get<MfaActiveMethod[]>('/auth/mfa/mfa/user-active-methods/');
    return response.data;
  }

  /**
   * Start enrolment. Email: a code is sent. App: returns the otpauth URI
   * (it contains the secret, so callers must never log or persist it).
   */
  static async startActivation(method: MfaMethodName): Promise<string> {
    const response = await apiClient.post<{ details: string }>(`/auth/mfa/${method}/activate/`, {});
    return response.data.details;
  }

  static async confirmActivation(method: MfaMethodName, code: string): Promise<string[]> {
    const response = await apiClient.post<BackupCodesResponse>(
      `/auth/mfa/${method}/activate/confirm/`,
      { code },
    );
    return response.data.backup_codes;
  }

  static async deactivate(method: MfaMethodName, code?: string): Promise<void> {
    await apiClient.post(`/auth/mfa/${method}/deactivate/`, code === undefined ? {} : { code });
  }

  static async regenerateBackupCodes(method: MfaMethodName, code?: string): Promise<string[]> {
    const response = await apiClient.post<BackupCodesResponse>(
      `/auth/mfa/${method}/codes/regenerate/`,
      code === undefined ? {} : { code },
    );
    return response.data.backup_codes;
  }

  /** Email a fresh code to the signed-in user (for deactivate/regenerate). */
  static async requestCode(method: MfaMethodName): Promise<void> {
    await apiClient.post('/auth/mfa/code/request/', { method });
  }
}
