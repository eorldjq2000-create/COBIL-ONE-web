'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { isLocalInstallMode } from '@/lib/local/localMode';

export default function ModuleAccessNotice() {
  const { t, lang } = useLanguage();
  const { readOnly: flagReadOnly } = useFeatureFlags();
  const base = `/${lang === 'JP' ? 'ja' : lang.toLowerCase()}`;
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    const onReadOnly = () => {
      setReadOnly(true);
      toast.error(t('결제가 정지되어 조회만 가능해요.'));
    };
    const onDisabled = () => {
      if (isLocalInstallMode()) {
        toast.error(t('이 기능은 사용 중인 모듈에 포함되어 있지 않아요.'));
        return;
      }
      toast.error(t('이 기능은 사용 중인 모듈에 포함되어 있지 않아요.'), {
        action: {
          label: t('모듈 보기'),
          onClick: () => window.location.assign(`${base}/settings/billing`),
        },
      });
    };

    window.addEventListener('cobil:module-read-only', onReadOnly);
    window.addEventListener('cobil:module-disabled', onDisabled);
    return () => {
      window.removeEventListener('cobil:module-read-only', onReadOnly);
      window.removeEventListener('cobil:module-disabled', onDisabled);
    };
  }, [t, base]);

  if (!readOnly && !flagReadOnly) return null;

  return (
    <div
      data-testid="module-read-only-banner"
      role="status"
      className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-amber-100 dark:bg-amber-900/40 px-4 py-2 text-sm text-amber-900 dark:text-amber-100"
    >
      <span>{t('결제가 정지되어 조회만 가능해요')}</span>
      {!isLocalInstallMode() && (
        <Link href={`${base}/settings/billing`} className="font-bold underline focus-visible:ring-2">
          {t('결제 화면')}
        </Link>
      )}
    </div>
  );
}
