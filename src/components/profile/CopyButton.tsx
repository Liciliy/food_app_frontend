import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy } from 'lucide-react';
import { Button } from '../common/Button';

interface CopyButtonProps {
  text: string;
  /** Accessible name; the visible text is the generic "Copy". */
  label: string;
}

/** Copies text to the clipboard and confirms for two seconds. */
export function CopyButton({ text, label }: CopyButtonProps) {
  const { t } = useTranslation('auth');
  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked; the text stays selectable.
    }
  };

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleCopy} aria-label={label}>
      {isCopied ? <Check className="mr-1 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-1 h-4 w-4" aria-hidden="true" />}
      {isCopied ? t('mfa.profile.copied') : t('mfa.profile.copy')}
    </Button>
  );
}
