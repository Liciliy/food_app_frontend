/**
 * State and actions of the profile page's two-factor section: which methods
 * are active, enrolment (start, confirm), deactivation and backup codes.
 * The backup codes and the app secret live in this hook's state only.
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MfaService } from '../services/mfaService';
import { apiErrorMessage } from '../utils/apiErrors';
import type { ApiError, MfaActiveMethod, MfaConfig, MfaMethodName } from '../types';

export interface Enrolment {
  method: MfaMethodName;
  /** `otpauth://` URI (contains the secret) for the app method. */
  otpauthUri: string | null;
}

export interface PendingAction {
  kind: 'deactivate' | 'regenerate';
  method: MfaMethodName;
  codeRequired: boolean;
}

export function useMfaEnrolment() {
  const { t } = useTranslation('auth');
  const [config, setConfig] = useState<MfaConfig | null>(null);
  const [activeMethods, setActiveMethods] = useState<MfaActiveMethod[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  const describeError = useCallback((cause: unknown): string => {
    const apiError = cause as ApiError;
    let message = apiErrorMessage(apiError, t('mfa.profile.genericError'));
    if (apiError.status === 400 && apiError.errors?.code !== undefined) {
      message = t('mfa.profile.invalidCode');
    } else if (apiError.status === 400 && (apiError.detail ?? '').toLowerCase().includes('primary')) {
      message = t('mfa.profile.primaryBlocked');
    }
    return message;
  }, [t]);

  const refreshMethods = useCallback(async (): Promise<void> => {
    setActiveMethods(await MfaService.getActiveMethods());
  }, []);

  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      try {
        const [loadedConfig, methods] = await Promise.all([
          MfaService.getConfig(),
          MfaService.getActiveMethods(),
        ]);
        if (isCurrent) {
          setConfig(loadedConfig);
          setActiveMethods(methods);
        }
      } catch (cause) {
        if (isCurrent) {
          setError(describeError(cause));
        }
      } finally {
        if (isCurrent) {
          setIsLoading(false);
        }
      }
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [describeError]);

  /** Run a request with the shared busy and error handling. */
  const run = useCallback(async (work: () => Promise<void>): Promise<boolean> => {
    setIsBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (cause) {
      setError(describeError(cause));
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [describeError]);

  const startEnrolment = useCallback(async (method: MfaMethodName): Promise<void> => {
    setNotice(null);
    setPendingAction(null);
    await run(async () => {
      const details = await MfaService.startActivation(method);
      setEnrolment({ method, otpauthUri: method === 'app' ? details : null });
    });
  }, [run]);

  /** Send the email code again while enrolling. */
  const resendEnrolmentCode = useCallback(async (): Promise<void> => {
    if (enrolment === null) {
      return;
    }
    const sent = await run(async () => {
      await MfaService.startActivation(enrolment.method);
    });
    if (sent) {
      setNotice(t('mfa.profile.codeSent'));
    }
  }, [enrolment, run, t]);

  const confirmEnrolment = useCallback(async (code: string): Promise<void> => {
    if (enrolment === null) {
      return;
    }
    setNotice(null);
    await run(async () => {
      const codes = await MfaService.confirmActivation(enrolment.method, code);
      setBackupCodes(codes);
      setEnrolment(null);
      await refreshMethods();
    });
  }, [enrolment, refreshMethods, run]);

  const cancelEnrolment = useCallback((): void => {
    setEnrolment(null);
    setError(null);
    setNotice(null);
  }, []);

  const beginAction = useCallback(async (kind: PendingAction['kind'], method: MfaMethodName): Promise<void> => {
    if (config === null) {
      return;
    }
    setNotice(null);
    setError(null);
    setEnrolment(null);
    const codeRequired = kind === 'deactivate'
      ? config.confirm_disable_with_code
      : config.confirm_regeneration_with_code;
    setPendingAction({ kind, method, codeRequired });
    if (codeRequired && method === 'email') {
      await run(async () => {
        await MfaService.requestCode(method);
      });
    }
  }, [config, run]);

  const confirmAction = useCallback(async (code?: string): Promise<void> => {
    if (pendingAction === null) {
      return;
    }
    const { kind, method } = pendingAction;
    const sentCode = pendingAction.codeRequired ? code : undefined;
    await run(async () => {
      if (kind === 'deactivate') {
        await MfaService.deactivate(method, sentCode);
        setNotice(t('mfa.profile.deactivated', { method: t(`mfa.methods.${method}`) }));
      } else {
        setBackupCodes(await MfaService.regenerateBackupCodes(method, sentCode));
      }
      setPendingAction(null);
      await refreshMethods();
    });
  }, [pendingAction, refreshMethods, run, t]);

  const cancelAction = useCallback((): void => {
    setPendingAction(null);
    setError(null);
  }, []);

  const dismissBackupCodes = useCallback((): void => {
    setBackupCodes(null);
  }, []);

  return {
    config,
    activeMethods,
    isLoading,
    isBusy,
    error,
    notice,
    enrolment,
    pendingAction,
    backupCodes,
    startEnrolment,
    resendEnrolmentCode,
    confirmEnrolment,
    cancelEnrolment,
    beginAction,
    confirmAction,
    cancelAction,
    dismissBackupCodes,
  };
}
