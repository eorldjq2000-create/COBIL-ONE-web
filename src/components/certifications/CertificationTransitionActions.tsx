"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { CertificationStatus } from './types';

interface CertificationTransitionActionsProps {
  status: CertificationStatus;
  transitioning: boolean;
  onTransition: (next: CertificationStatus) => void;
}

export function CertificationTransitionActions({
  status,
  transitioning,
  onTransition,
}: CertificationTransitionActionsProps) {
  const { t } = useLanguage();

  return (
    <div className="p-3 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-lg">
      <span className="font-bold text-neutral-700 dark:text-neutral-300 block mb-2">
        {t('인증 상태 전이')}
      </span>
      <div className="flex flex-wrap gap-2">
        {status === 'ACTIVE' && (
          <>
            <button
              type="button"
              onClick={() => onTransition('AUDIT_PENDING')}
              disabled={transitioning}
              className="px-2.5 py-1 rounded bg-amber-600 text-white font-medium hover:bg-amber-700 disabled:opacity-50"
            >
              {t('사후/갱신심사 신청')}
            </button>
            <button
              type="button"
              onClick={() => onTransition('SUSPENDED')}
              disabled={transitioning}
              className="px-2.5 py-1 rounded bg-rose-600 text-white font-medium hover:bg-rose-700 disabled:opacity-50"
            >
              {t('효력 정지')}
            </button>
          </>
        )}
        {status === 'AUDIT_PENDING' && (
          <button
            type="button"
            onClick={() => onTransition('ACTIVE')}
            disabled={transitioning}
            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            {t('심사 합격 (유효 복귀)')}
          </button>
        )}
        {status === 'SUSPENDED' && (
          <button
            type="button"
            onClick={() => onTransition('ACTIVE')}
            disabled={transitioning}
            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            {t('정지 해제 (유효 복귀)')}
          </button>
        )}
        {status === 'EXPIRED' && (
          <button
            type="button"
            onClick={() => onTransition('ACTIVE')}
            disabled={transitioning}
            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            {t('인증서 갱신 완료')}
          </button>
        )}
        {status === 'DRAFT' && (
          <button
            type="button"
            onClick={() => onTransition('ACTIVE')}
            disabled={transitioning}
            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            {t('인증 승인 및 발급')}
          </button>
        )}
      </div>
    </div>
  );
}
