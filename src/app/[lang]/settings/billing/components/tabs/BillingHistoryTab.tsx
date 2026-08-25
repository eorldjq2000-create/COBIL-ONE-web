'use client';

import React from 'react';
import { CreditCard, FileText, ShieldCheck } from 'lucide-react';
import BillingHistoryContent from '../../history/components/BillingHistoryContent';

interface BillingHistoryTabProps {
  t: (key: string) => string;
}

export function BillingHistoryTab({ t }: BillingHistoryTabProps) {
  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* 결제 수단 관리 카드 */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t('정기 결제 수단 관리')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('PortOne 보안 결제 모듈을 통해 안전하게 암호화 관리됩니다.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-900/40">
            <ShieldCheck className="w-4 h-4" />
            <span>{t('보안 토큰 인증')}</span>
          </div>
        </div>
      </div>

      {/* 결제 내역 테이블 */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <FileText className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('과거 결제 및 영수증 내역')}
          </h3>
        </div>

        <BillingHistoryContent />
      </div>
    </div>
  );
}
