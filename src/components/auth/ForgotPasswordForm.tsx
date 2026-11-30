/**
 * "Forgot password" request form. The confirmation is always the same
 * neutral text, so it never reveals whether an account exists.
 */

import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Mail, MailCheck } from 'lucide-react';
import { Button } from '../common/Button';
import { InputField } from '../common/InputField';
import { AuthService } from '../../services/authService';
import { apiErrorMessage } from '../../utils/apiErrors';
import type { ApiError } from '../../types';

interface ForgotPasswordFormProps {
  onBack: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordForm({ onBack }: ForgotPasswordFormProps) {
  const { t } = useTranslation('auth');
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();
    setFormError(null);
    if (trimmed.length === 0) {
      setFieldError(t('validation.emailRequired'));
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFieldError(t('validation.emailInvalid'));
      return;
    }
    setFieldError(null);
    setIsSending(true);
    try {
      await AuthService.requestPasswordReset(trimmed);
      setIsSent(true);
    } catch (error) {
      const apiError = error as ApiError;
      const serverEmailError = apiError.errors?.email?.[0];
      if (serverEmailError !== undefined) {
        setFieldError(serverEmailError);
      } else {
        setFormError(apiErrorMessage(apiError, t('reset.request.failed')));
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="card">
        {isSent ? (
          <div role="status" aria-live="polite" className="text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
              <MailCheck className="h-8 w-8 text-green-600" aria-hidden="true" />
            </div>
            <h1 className="mb-2 text-2xl font-bold text-gray-900">{t('reset.request.sentTitle')}</h1>
            <p className="mb-6 text-gray-600">{t('reset.request.sentMessage')}</p>
          </div>
        ) : (
          <>
            <div className="mb-6 text-center">
              <h1 className="mb-2 text-2xl font-bold text-gray-900">{t('reset.request.title')}</h1>
              <p className="text-gray-600">{t('reset.request.subtitle')}</p>
            </div>

            {formError && (
              <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-sm text-red-700">{formError}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <InputField
                label={t('login.email')}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t('login.emailPlaceholder')}
                leftIcon={<Mail />}
                autoComplete="email"
                error={fieldError ?? undefined}
              />
              <Button type="submit" className="w-full" isLoading={isSending} disabled={isSending}>
                {isSending ? t('reset.request.sending') : t('reset.request.submit')}
              </Button>
            </form>
          </>
        )}

        <div className="mt-4 flex justify-center">
          <Button type="button" variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('reset.backToLogin')}
          </Button>
        </div>
      </div>
    </div>
  );
}
