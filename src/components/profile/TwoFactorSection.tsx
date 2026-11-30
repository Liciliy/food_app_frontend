/**
 * Profile card for two-factor authentication: active methods, enrolment
 * (email code or authenticator app), deactivation and backup codes.
 */

import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { Button } from '../common/Button';
import { InputField } from '../common/InputField';
import { BackupCodesPanel } from './BackupCodesPanel';
import { CopyButton } from './CopyButton';
import { useMfaEnrolment } from '../../hooks/useMfaEnrolment';
import type { MfaMethodName } from '../../types';

const METHOD_ICONS = { email: Mail, app: Smartphone } as const;

/** The secret inside an `otpauth://` URI, for manual entry. */
function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

interface CodeFormProps {
  inputId: string;
  label: string;
  submitLabel: string;
  isBusy: boolean;
  onSubmit: (code: string) => void;
  onCancel: () => void;
  extra?: ReactNode;
}

/** One code field with confirm and cancel; shared by enrolment and actions. */
function CodeForm({ inputId, label, submitLabel, isBusy, onSubmit, onCancel, extra }: CodeFormProps) {
  const { t } = useTranslation(['auth', 'common']);
  const [code, setCode] = useState('');
  const cleanCode = code.replace(/\s+/g, '');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (cleanCode.length > 0) {
      onSubmit(cleanCode);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <InputField
        id={inputId}
        label={label}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" isLoading={isBusy} disabled={isBusy || cleanCode.length === 0}>
          {submitLabel}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isBusy}>
          {t('common:cancel')}
        </Button>
        {extra}
      </div>
    </form>
  );
}

export function TwoFactorSection() {
  const { t } = useTranslation('auth');
  const mfa = useMfaEnrolment();
  const { enrolment, pendingAction } = mfa;

  const methods: MfaMethodName[] = mfa.config?.methods ?? [];
  const methodLabel = (method: MfaMethodName): string => t(`mfa.methods.${method}`);
  const secret = enrolment?.otpauthUri != null ? secretFromUri(enrolment.otpauthUri) : '';

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" aria-labelledby="two-factor-title" role="region">
      <div className="mb-4 flex items-start gap-3">
        <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 id="two-factor-title" className="text-lg font-semibold text-gray-900">{t('mfa.profile.title')}</h2>
          <p className="text-sm text-gray-500">
            {mfa.activeMethods.length > 0 ? t('mfa.profile.statusOn') : t('mfa.profile.statusOff')}
          </p>
        </div>
      </div>

      {mfa.error && (
        <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {mfa.error}
        </div>
      )}
      {mfa.notice && (
        <div role="status" aria-live="polite" className="mb-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
          {mfa.notice}
        </div>
      )}

      {mfa.backupCodes !== null && (
        <BackupCodesPanel codes={mfa.backupCodes} onDone={mfa.dismissBackupCodes} />
      )}

      {mfa.backupCodes === null && mfa.isLoading && (
        <p className="text-sm text-gray-500">{t('mfa.profile.loading')}</p>
      )}

      {mfa.backupCodes === null && !mfa.isLoading && (
        <ul className="divide-y divide-gray-100">
          {methods.map((method) => {
            const active = mfa.activeMethods.find((entry) => entry.name === method);
            const Icon = METHOD_ICONS[method];
            const isEnrollingThis = enrolment?.method === method;
            const isActingOnThis = pendingAction?.method === method;
            return (
              <li key={method} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                    <span className="font-medium text-gray-900">{methodLabel(method)}</span>
                    {active !== undefined && (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                        {t('mfa.profile.enabled')}
                      </span>
                    )}
                    {active?.is_primary === true && mfa.activeMethods.length > 1 && (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                        {t('mfa.profile.primary')}
                      </span>
                    )}
                  </div>
                  {active === undefined && !isEnrollingThis && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={mfa.isBusy}
                      onClick={() => void mfa.startEnrolment(method)}
                      aria-label={t('mfa.profile.enableMethod', { method: methodLabel(method) })}
                    >
                      {t('mfa.profile.enable')}
                    </Button>
                  )}
                  {active !== undefined && !isActingOnThis && (
                    <div className="flex flex-wrap gap-2">
                      {mfa.config?.allow_backup_codes_regeneration === true && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={mfa.isBusy}
                          onClick={() => void mfa.beginAction('regenerate', method)}
                          aria-label={t('mfa.profile.regenerateMethod', { method: methodLabel(method) })}
                        >
                          {t('mfa.profile.regenerate')}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={mfa.isBusy}
                        onClick={() => void mfa.beginAction('deactivate', method)}
                        aria-label={t('mfa.profile.disableMethod', { method: methodLabel(method) })}
                      >
                        {t('mfa.profile.disable')}
                      </Button>
                    </div>
                  )}
                </div>

                {isEnrollingThis && enrolment !== null && (
                  <div className="mt-3 space-y-3 rounded-lg bg-gray-50 p-3">
                    {method === 'email' ? (
                      <p className="text-sm text-gray-700">{t('mfa.profile.emailSent')}</p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm text-gray-700">{t('mfa.profile.appInstructions')}</p>
                        <div>
                          <p className="text-xs font-medium text-gray-600">{t('mfa.profile.secretKey')}</p>
                          <div className="flex items-center gap-2">
                            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-sm text-gray-900" data-testid="mfa-secret">
                              {secret}
                            </code>
                            <CopyButton text={secret} label={t('mfa.profile.copySecret')} />
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-gray-600">{t('mfa.profile.setupLink')}</p>
                          <div className="flex items-center gap-2">
                            <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-xs text-gray-700" data-testid="mfa-uri">
                              {enrolment.otpauthUri}
                            </code>
                            <CopyButton text={enrolment.otpauthUri ?? ''} label={t('mfa.profile.copyLink')} />
                          </div>
                        </div>
                      </div>
                    )}
                    <CodeForm
                      inputId={`mfa-enrol-code-${method}`}
                      label={t('mfa.profile.codeLabel')}
                      submitLabel={t('mfa.profile.confirm')}
                      isBusy={mfa.isBusy}
                      onSubmit={(code) => void mfa.confirmEnrolment(code)}
                      onCancel={mfa.cancelEnrolment}
                      extra={method === 'email' && (
                        <Button type="button" variant="ghost" size="sm" disabled={mfa.isBusy} onClick={() => void mfa.resendEnrolmentCode()}>
                          {t('mfa.profile.sendNewCode')}
                        </Button>
                      )}
                    />
                  </div>
                )}

                {isActingOnThis && pendingAction !== null && (
                  <div className="mt-3 space-y-3 rounded-lg bg-gray-50 p-3">
                    <p className="text-sm text-gray-700">
                      {pendingAction.kind === 'deactivate'
                        ? t('mfa.profile.disableConfirm', { method: methodLabel(method) })
                        : t('mfa.profile.regenerateConfirm')}
                    </p>
                    {pendingAction.codeRequired ? (
                      <CodeForm
                        inputId={`mfa-action-code-${method}`}
                        label={t('mfa.profile.codeLabel')}
                        submitLabel={pendingAction.kind === 'deactivate' ? t('mfa.profile.disable') : t('mfa.profile.regenerate')}
                        isBusy={mfa.isBusy}
                        onSubmit={(code) => void mfa.confirmAction(code)}
                        onCancel={mfa.cancelAction}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" isLoading={mfa.isBusy} disabled={mfa.isBusy} onClick={() => void mfa.confirmAction()}>
                          {pendingAction.kind === 'deactivate' ? t('mfa.profile.disableYes') : t('mfa.profile.regenerateYes')}
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={mfa.isBusy} onClick={mfa.cancelAction}>
                          {t('mfa.profile.keep')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
