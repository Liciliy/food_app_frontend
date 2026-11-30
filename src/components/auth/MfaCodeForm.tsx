/**
 * Login step 2 for users with two-factor authentication: one code field
 * (email code, authenticator code or backup code), a resend button for the
 * email method and a way back to the password form.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { Button } from '../common/Button';
import { InputField } from '../common/InputField';
import { useAuthStore } from '../../stores/authStore';

/** Seconds before "send a new code" is offered again. */
export const RESEND_COOLDOWN_SECONDS = 30;

interface MfaCodeFormProps {
  onBack: () => void;
}

export function MfaCodeForm({ onBack }: MfaCodeFormProps) {
  const { t } = useTranslation('auth');
  const challenge = useAuthStore((state) => state.mfaChallenge);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const successMessage = useAuthStore((state) => state.successMessage);
  const verifyMfaCode = useAuthStore((state) => state.verifyMfaCode);
  const resendMfaCode = useAuthStore((state) => state.resendMfaCode);

  const [code, setCode] = useState('');
  const [isResending, setIsResending] = useState(false);
  // The first email code was sent by the password step.
  const [cooldownEndsAt, setCooldownEndsAt] = useState(() => Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (challenge === null) {
    return null;
  }

  const isEmail = challenge.method === 'email';
  const secondsLeft = Math.max(0, Math.ceil((cooldownEndsAt - now) / 1000));
  const cleanCode = code.replace(/\s+/g, '');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (cleanCode.length === 0 || isLoading) {
      return;
    }
    try {
      await verifyMfaCode(cleanCode);
    } catch {
      // The store shows the error; the typed code stays for a correction.
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    setCooldownEndsAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
    setNow(Date.now());
    try {
      await resendMfaCode();
    } catch {
      // The store shows the error.
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="card">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mb-2 text-2xl font-bold text-gray-900">{t('mfa.login.title')}</h1>
          <p className="text-gray-600">
            {isEmail ? t('mfa.login.promptEmail') : t('mfa.login.promptApp')}
          </p>
        </div>

        {successMessage && (
          <div role="status" aria-live="polite" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3">
            <p className="text-sm text-green-700">{successMessage}</p>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <InputField
            label={t('mfa.login.codeLabel')}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            helperText={t('mfa.login.codeHelp')}
          />

          <Button
            type="submit"
            className="w-full"
            isLoading={isLoading}
            disabled={isLoading || cleanCode.length === 0}
          >
            {isLoading ? t('mfa.login.verifying') : t('mfa.login.verify')}
          </Button>
        </form>

        <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          {isEmail && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResend}
              disabled={secondsLeft > 0 || isResending || isLoading}
            >
              {secondsLeft > 0
                ? t('mfa.login.resendIn', { seconds: secondsLeft })
                : t('mfa.login.resend')}
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('mfa.login.back')}
          </Button>
        </div>
      </div>
    </div>
  );
}
