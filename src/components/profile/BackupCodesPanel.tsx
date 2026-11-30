import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, TriangleAlert } from 'lucide-react';
import { Button } from '../common/Button';
import { CopyButton } from './CopyButton';

interface BackupCodesPanelProps {
  codes: string[];
  onDone: () => void;
}

/** Backup codes are shown once; the user confirms they saved them. */
export function BackupCodesPanel({ codes, onDone }: BackupCodesPanelProps) {
  const { t } = useTranslation('auth');
  const [hasSaved, setHasSaved] = useState(false);
  const codesText = codes.join('\n');

  const handleDownload = () => {
    const url = URL.createObjectURL(new Blob([`${codesText}\n`], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'backup-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-semibold text-amber-900">{t('mfa.profile.backupTitle')}</h3>
          <p className="text-sm text-amber-800">{t('mfa.profile.backupWarning')}</p>
        </div>
      </div>
      <ul
        aria-label={t('mfa.profile.backupTitle')}
        className="grid grid-cols-2 gap-2 rounded-md bg-white p-3 font-mono text-sm text-gray-900"
      >
        {codes.map((code) => (
          <li key={code} className="select-all">{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={codesText} label={t('mfa.profile.copyBackupCodes')} />
        <Button type="button" variant="outline" size="sm" onClick={handleDownload}>
          <Download className="mr-1 h-4 w-4" aria-hidden="true" />
          {t('mfa.profile.download')}
        </Button>
      </div>
      <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-gray-800 sm:min-h-0">
        <input
          type="checkbox"
          checked={hasSaved}
          onChange={(event) => setHasSaved(event.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
        />
        {t('mfa.profile.backupSaved')}
      </label>
      <Button type="button" size="sm" onClick={onDone} disabled={!hasSaved}>
        {t('mfa.profile.backupDone')}
      </Button>
    </div>
  );
}
