/**
 * Message shown by ErrorBoundary: a full-screen page with a reload action,
 * or a small card for one failed widget.
 */

import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';

interface FallbackProps {
  variant: 'page' | 'widget';
  onRetry: () => void;
}

export function ErrorFallback({ variant, onRetry }: FallbackProps) {
  const { t } = useTranslation('common');

  if (variant === 'page') {
    return (
      <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 px-4 text-center">
        <AlertTriangle className="h-10 w-10 text-amber-500" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-gray-900">{t('errorBoundary.pageTitle')}</h1>
        <p className="max-w-md text-sm text-gray-600">{t('errorBoundary.pageMessage')}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[2.75rem] rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 sm:min-h-0"
        >
          {t('errorBoundary.reload')}
        </button>
      </div>
    );
  }

  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
      <AlertTriangle className="h-6 w-6 text-amber-500" aria-hidden="true" />
      <p className="text-sm text-amber-800">{t('errorBoundary.widgetMessage')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-[2.75rem] rounded-lg border border-amber-300 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 sm:min-h-0"
      >
        {t('errorBoundary.widgetRetry')}
      </button>
    </div>
  );
}
