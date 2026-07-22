'use client';

import React from 'react';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { useLanguage } from "@/contexts/LanguageContext";

export default function BankFallbackPage() {
    const { t } = useLanguage();
  const bankOptions = [
    { label: '국민은행 기업뱅킹', portalUrl: 'https://obiz.kbstar.com' },
    { label: '신한은행 기업뱅킹', portalUrl: 'https://bizbank.shinhan.com' },
    { label: '우리은행 기업뱅킹', portalUrl: 'https://pcbiz.wooribank.com' },
    { label: '하나은행 기업뱅킹', portalUrl: 'https://biz.kebhana.com' },
    { label: 'IBK기업은행', portalUrl: 'https://ibz.ibk.co.kr' },
    { label: 'NH농협 기업뱅킹', portalUrl: 'https://ibz.nonghyup.com' },
  ];

  const handleBankFileUpload = async (file: File, provider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', provider);
    formData.append('channelType', 'MANUAL_BANK');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `업로드 실패 (${res.status})`);
    }

    alert('오픈뱅킹 수동 입출금 내역 처리가 성공적으로 완료되었습니다.');
  };

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">{t('오픈뱅킹 수동 폴백')}</h1>
      <ApiFallbackView
        title={t('은행 입출금 내역 수동 연동')}
        description={t('펌뱅킹 인증서 갱신 또는 API 장애로 실시간 연동이 중단되었습니다. 은행 포털에서 다운로드한 엑셀 명세서를 업로드하여 주십시오.')}
        dropdownOptions={bankOptions}
        onFileUpload={handleBankFileUpload}
        channelType="MANUAL_BANK"
      />
    </div>
  );
}
