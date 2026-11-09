"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { verifyPaymentResult, clearPaymentAttempt } from '../../components/paymentSession';

export function BillingSuccessView() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const paymentId = searchParams.get('paymentId');

  const [checking, setChecking] = useState(true);
  const [verified, setVerified] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const checkPayment = async () => {
    setChecking(true);
    setErrorMessage(null);
    const result = await verifyPaymentResult(paymentId);
    if (result.verified) {
      setVerified(true);
      clearPaymentAttempt();
    } else {
      setVerified(false);
      setErrorMessage(result.message || t('결제 정보를 준비하지 못했습니다.'));
    }
    setChecking(false);
  };

  useEffect(() => {
    void checkPayment();
  }, [paymentId]);

  if (checking) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
        <Loader2 className="w-16 h-16 text-blue-500 animate-spin mb-6" />
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">
          {t('결제는 완료됐고 모듈 개통을 확인 중입니다. 잠시 후 새로고침하세요.')}
        </h1>
        <p className="text-neutral-500 text-sm">
          {t('결제 진행 중...')}
        </p>
      </div>
    );
  }

  if (!verified) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
        <AlertTriangle className="w-20 h-20 text-amber-500 mb-6" />
        <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">
          {t('결제 실패')}
        </h1>
        <p className="text-neutral-600 dark:text-neutral-300 max-w-md mb-6 font-medium">
          {errorMessage || t('결제 정보를 준비하지 못했습니다.')}
        </p>
        <div className="flex gap-4">
          <button
            type="button"
            onClick={checkPayment}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors"
          >
            {t('다시 시도')}
          </button>
          <Link
            href="/billing"
            className="px-6 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 font-bold rounded-xl transition-colors"
          >
            {t('돌아가기')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      <CheckCircle2 className="w-20 h-20 text-green-500 mb-6" />
      <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">
        {t('결제가 완료되었습니다!')}
      </h1>
      <p className="text-neutral-500 mb-8 font-medium">
        {t('요금제가 성공적으로 변경되었습니다. 감사합니다.')}
      </p>
      <Link
        href="/billing"
        className="px-6 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 font-bold rounded-xl transition-colors inline-block"
      >
        {t('돌아가기')}
      </Link>
    </div>
  );
}
