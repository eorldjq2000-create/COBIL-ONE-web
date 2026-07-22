'use client';

import React from 'react';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { useLanguage } from "@/contexts/LanguageContext";

export default function CardsFallbackPage() {
    const { t } = useLanguage();
  const cardOptions = [
    { label: '신한 법인카드', portalUrl: 'https://www.shinhancard.com' },
    { label: '현대 법인카드', portalUrl: 'https://www.hyundaicard.com' },
    { label: '삼성 법인카드', portalUrl: 'https://www.samsungcard.com' },
    { label: '롯데 법인카드', portalUrl: 'https://www.lottecard.co.kr' },
    { label: 'KB국민 법인카드', portalUrl: 'https://card.kbcard.com' },
  ];

  const handleCardFileUpload = async (file: File, provider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', provider);
    formData.append('channelType', 'MANUAL_CARD');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `업로드 실패 (${res.status})`);
    }

    alert('법인카드 수동 결제 내역 처리가 성공적으로 완료되었습니다.');
  };

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">{t('법인카드 수동 폴백')}</h1>
      <ApiFallbackView
        title={t('법인카드 이용대금 명세서 수동 연동')}
        description={t('카드사 스크래핑 오류로 자동 수집이 지연되고 있습니다. 각 카드사 포털에서 엑셀 명세서를 다운로드하여 드롭해 주십시오.')}
        dropdownOptions={cardOptions}
        onFileUpload={handleCardFileUpload}
        channelType="MANUAL_CARD"
      />
    </div>
  );
}
