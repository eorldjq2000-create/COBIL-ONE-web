'use client';

import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

export type FallbackChannelType = 'MANUAL_BANK' | 'MANUAL_CARD' | 'MANUAL_INSURANCE' | 'MANUAL_VAT';

interface ComplianceSectionProps {
  channelType: FallbackChannelType;
}

export function ComplianceSection({ channelType }: ComplianceSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="p-4 mt-6 text-xs border rounded-lg bg-neutral-50 border-neutral-200 text-neutral-500 dark:bg-neutral-800/50 dark:border-neutral-700 dark:text-neutral-400">
      <div className="flex items-center gap-1.5 mb-2 font-semibold text-neutral-700 dark:text-neutral-300">
        <ShieldAlert className="w-4 h-4" />
        {t('수동 폴백 무결성 방침 (Compliance)')}
      </div>
      <ul className="pl-5 space-y-1 list-disc text-neutral-500 dark:text-neutral-400">
        <li>
          {t('본 채널을 통한 수동 업로드는 시스템에 감사 식별 코드(')}
          <code>{channelType}</code>
          {t(')로 각인됩니다.')}
        </li>
        {channelType === 'MANUAL_BANK' || channelType === 'MANUAL_CARD' ? (
          <li>{t('전자금융거래법 제12조에 의거, 해당 증빙 전표는 5년간 클라우드 스토리지(Object Lock)에 영구 격리 보존됩니다.')}</li>
        ) : null}
        {channelType === 'MANUAL_INSURANCE' && (
          <li>{t('개인정보 보호법 제24조에 의거, 주민등록번호는 브라우저 단에서 뒷자리가 마스킹(RRN Masking)되어 전송되며 Access Auditor에 로그가 기록됩니다.')}</li>
        )}
        <li>{t('악의적인 위변조나 중복 입고(SHA-256 해시 대조) 시도 시 영구 차단되며 내부 감사 증거로 활용됩니다.')}</li>
      </ul>
    </div>
  );
}
