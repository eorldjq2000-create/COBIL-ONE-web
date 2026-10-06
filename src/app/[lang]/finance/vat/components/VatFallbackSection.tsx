"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { CheckCircle2 } from 'lucide-react';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';

interface VatFallbackSectionProps {
  isApiConnected: boolean | null;
  onFileUpload: (file: File, selectedProvider: string) => Promise<void>;
}

export function VatFallbackSection({ isApiConnected, onFileUpload }: VatFallbackSectionProps) {
  const { t } = useLanguage();

  if (isApiConnected === null) {
    return (
      <div className="h-40 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (isApiConnected) {
    return (
      <div className="bg-white dark:bg-neutral-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-neutral-700/50">
        <div className="text-center py-12">
          <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            {t('수동 업로드 모드 (홈택스에서 받은 합계표를 올려 주세요)')}
          </h2>
          <p className="text-gray-500 mt-2">
            {t('매일 새벽 4~6시 사이 백그라운드 스케줄러를 통해 국세청 데이터가 자동 수합됩니다.')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center pt-2">
      <ApiFallbackView
        title={t('국세청/홈택스 API 미등록 — VAT 세금계산서 수동 폴백 모드')}
        description={t(
          '홈택스 인증서 또는 API 키가 등록되지 않았습니다. 국세청 홈택스에서 매입/매출 세금계산서 합계표(Excel/CSV)를 다운로드하여 아래에 수동으로 업로드하십시오.'
        )}
        channelType="MANUAL_VAT"
        dropdownOptions={[
          { label: '국세청 홈택스 (매입 세금계산서)', portalUrl: 'https://www.hometax.go.kr' },
          { label: '국세청 홈택스 (매출 세금계산서)', portalUrl: 'https://www.hometax.go.kr' },
          { label: '위수탁 세금계산서 포털', portalUrl: 'https://www.hometax.go.kr' },
        ]}
        onFileUpload={onFileUpload}
      />
    </div>
  );
}
