'use client';

import React from 'react';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { useLanguage } from "@/contexts/LanguageContext";

export default function InsurancesFallbackPage() {
    const { t } = useLanguage();
  const insuranceOptions = [
    { label: '4대사회보험 정보연계센터', portalUrl: 'https://www.4insure.or.kr' },
  ];

  const handleInsuranceFileUpload = async (file: File, provider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', provider);
    formData.append('channelType', 'MANUAL_INSURANCE');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `업로드 실패 (${res.status})`);
    }

    alert('4대보험 수동 고지/산출 내역 처리가 성공적으로 완료되었습니다.');
  };

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">{t('4대보험 수동 폴백')}</h1>
      <ApiFallbackView
        title={t('4대보험 산출 내역 수동 연동')}
        description={t('공단 스크래핑 오류로 인해 자동 수집이 지연되고 있습니다. 공단 포털에서 다운로드한 엑셀(CSV) 명세서를 업로드하여 주십시오. (주민등록번호는 브라우저 단에서 안전하게 마스킹됩니다)')}
        dropdownOptions={insuranceOptions}
        onFileUpload={handleInsuranceFileUpload}
        channelType="MANUAL_INSURANCE"
      />
    </div>
  );
}
