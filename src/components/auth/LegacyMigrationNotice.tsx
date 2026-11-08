'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { notifyLegacyResponse } from '@/lib/v2/legacyMigration';

export function LegacyMigrationNotice() {
  const pathname = usePathname();
  const { t } = useLanguage();
  const [failedPath, setFailedPath] = useState<string | null>(null);
  useEffect(() => {
    const onLegacy = () => setFailedPath(window.location.pathname);
    window.addEventListener('cobil:legacy-api-unavailable', onLegacy);
    const original = window.fetch;
    const wrapped: typeof fetch = async (input, init) => {
      const requestPath = window.location.pathname;
      const response = await original(input, init);
      if (requestPath === window.location.pathname) notifyLegacyResponse(input, response);
      return response;
    };
    window.fetch = wrapped;
    return () => {
      window.removeEventListener('cobil:legacy-api-unavailable', onLegacy);
      if (window.fetch === wrapped) window.fetch = original;
    };
  }, []);
  return failedPath === pathname ? <p role="status" aria-live="polite"
    className="m-4 p-4 rounded border border-amber-300 bg-amber-50 text-amber-950">
    {t('auth.legacyMigration')}
  </p> : null;
}
