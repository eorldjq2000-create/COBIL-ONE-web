"use client";

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { XCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { clearPaymentAttempt } from '../../components/paymentSession';

export function BillingFailView() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const message = searchParams.get('message');
  const code = searchParams.get('code');

  useEffect(() => {
    clearPaymentAttempt();
  }, []);

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      <XCircle className="w-20 h-20 text-red-500 mb-6" />
      <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">{t('결제 실패')}</h1>
      <p className="text-neutral-500 mb-2 font-medium">
        {message || t('결제 과정에서 문제가 발생했습니다. 다시 시도해주세요.')}
      </p>
      {code && (
        <p className="text-xs font-mono text-neutral-400 mb-8">
          {t('오류 코드')}: {code}
        </p>
      )}
      {!code && <div className="mb-6" />}
      <Link
        href="/billing"
        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors inline-block"
      >
        {t('요금제 페이지로 돌아가기')}
      </Link>
    </div>
  );
}
