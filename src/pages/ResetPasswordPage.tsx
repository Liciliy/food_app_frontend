/**
 * Reset-password page: opened from the emailed link
 * `/reset-password/:uid/:token`. Public, for signed-in and signed-out users.
 */

import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Eye, EyeOff, Lock, LinkIcon } from 'lucide-react';
import { Button } from '../components/common/Button';
import { InputField } from '../components/common/InputField';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';
import { AuthService } from '../services/authService';
import { useAuthStore } from '../stores/authStore';
import { apiErrorMessage } from '../utils/apiErrors';
import type { ApiError } from '../types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Same password rules and messages as registration. */
const createResetSchema = (t: Translate) => z.object({
  new_password1: z
    .string()
    .min(1, t('validation.passwordRequired'))
    .min(8, t('validation.passwordMin', { min: 8 }))
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, t('validation.passwordStrength')),
  new_password2: z.string().min(1, t('validation.passwordConfirmRequired')),
}).refine((data) => data.new_password1 === data.new_password2, {
  message: t('validation.passwordMismatch'),
  path: ['new_password2'],
});

export function ResetPasswordPage() {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const { uid = '', token = '' } = useParams();
  const forceLogout = useAuthStore((state) => state.forceLogout);
  const setSuccessMessage = useAuthStore((state) => state.setSuccessMessage);

  const [showPasswords, setShowPasswords] = useState(false);
  const [isLinkInvalid, setIsLinkInvalid] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const schema = useMemo(() => createResetSchema(t), [t]);
  type ResetFormData = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetFormData>({ resolver: zodResolver(schema), mode: 'onBlur' });

  const onSubmit = async (data: ResetFormData) => {
    setFormError(null);
    setServerErrors({});
    setIsSaving(true);
    try {
      await AuthService.confirmPasswordReset({ uid, token, ...data });
      // The backend ended every session of this user: do the same here.
      forceLogout();
      setSuccessMessage(t('reset.confirm.success'));
      navigate('/auth', { replace: true });
    } catch (error) {
      const apiError = error as ApiError;
      const fields = apiError.errors ?? {};
      if (fields.uid !== undefined || fields.token !== undefined) {
        setIsLinkInvalid(true);
      } else if (Object.keys(fields).length > 0) {
        setServerErrors(Object.fromEntries(
          Object.entries(fields).map(([key, messages]) => [key, messages.join(' ')]),
        ));
      } else {
        setFormError(apiErrorMessage(apiError, t('reset.confirm.failed')));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const toggle = (
    <button
      type="button"
      onClick={() => setShowPasswords((current) => !current)}
      className="inline-flex min-h-[2.75rem] items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:min-h-0"
      aria-pressed={showPasswords}
    >
      {showPasswords ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      {showPasswords ? t('reset.confirm.hidePasswords') : t('reset.confirm.showPasswords')}
    </button>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-secondary-50 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-4 flex justify-end sm:fixed sm:top-4 sm:right-4 sm:z-50 sm:mb-0">
          <LanguageSwitcher />
        </div>

        <div className="card">
          {isLinkInvalid ? (
            <div role="alert" className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
                <LinkIcon className="h-8 w-8 text-red-600" aria-hidden="true" />
              </div>
              <h1 className="mb-2 text-2xl font-bold text-gray-900">{t('reset.confirm.invalidTitle')}</h1>
              <p className="mb-6 text-gray-600">{t('reset.confirm.invalidMessage')}</p>
              <Link
                to="/auth"
                state={{ mode: 'forgot' }}
                className="inline-flex min-h-[2.75rem] items-center justify-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 sm:min-h-0"
              >
                {t('reset.confirm.requestNew')}
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 text-center">
                <h1 className="mb-2 text-2xl font-bold text-gray-900">{t('reset.confirm.title')}</h1>
                <p className="text-gray-600">{t('reset.confirm.subtitle')}</p>
              </div>

              {formError && (
                <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-sm text-red-700">{formError}</p>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <InputField
                  label={t('reset.confirm.newPassword')}
                  type={showPasswords ? 'text' : 'password'}
                  leftIcon={<Lock />}
                  autoComplete="new-password"
                  placeholder={t('register.passwordPlaceholder')}
                  error={errors.new_password1?.message ?? serverErrors.new_password1}
                  {...register('new_password1')}
                />
                <InputField
                  label={t('reset.confirm.confirmPassword')}
                  type={showPasswords ? 'text' : 'password'}
                  leftIcon={<Lock />}
                  autoComplete="new-password"
                  placeholder={t('register.confirmPasswordPlaceholder')}
                  error={errors.new_password2?.message ?? serverErrors.new_password2}
                  {...register('new_password2')}
                />
                {toggle}
                <Button type="submit" className="w-full" isLoading={isSaving} disabled={isSaving}>
                  {isSaving ? t('reset.confirm.saving') : t('reset.confirm.submit')}
                </Button>
              </form>

              <div className="mt-4 text-center">
                <Link to="/auth" className="text-sm font-medium text-primary-600 hover:text-primary-500">
                  {t('reset.backToLogin')}
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
