'use client';

import React from 'react';
import { TableProperties } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

export function FuzzyMapperSection() {
  const { t } = useLanguage();

  return (
    <div className="p-5 mt-4 border border-blue-200 rounded-lg bg-blue-50 dark:bg-blue-900/10 dark:border-blue-900/30">
      <div className="flex items-center gap-2 mb-3 text-blue-700 dark:text-blue-400">
        <TableProperties className="w-5 h-5" />
        <h4 className="font-semibold">{t('AI 퍼지 매핑 실패 - 수동 컬럼 연결')}</h4>
      </div>
      <p className="mb-4 text-sm text-blue-600 dark:text-blue-500">
        {t('엑셀 포맷이 표준과 다릅니다. 업로드한 파일의 헤더를 드래그하여 표준 필드에 직접 연결한 후 템플릿으로 저장하세요.')}
      </p>
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div className="p-3 bg-white border border-neutral-200 rounded-md dark:bg-neutral-800 dark:border-neutral-700">
          <span className="block font-medium mb-2 text-neutral-500">{t('표준 요구 필드')}</span>
          <ul className="space-y-2">
            <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('거래일시 (Date)')}</li>
            <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('거래금액 (Amount)')}</li>
            <li className="p-2 bg-neutral-100 rounded border border-neutral-200 border-dashed dark:bg-neutral-700">{t('적요/내용 (Description)')}</li>
          </ul>
        </div>
        <div className="p-3 bg-white border border-neutral-200 rounded-md dark:bg-neutral-800 dark:border-neutral-700">
          <span className="block font-medium mb-2 text-neutral-500">{t('감지된 엑셀 열 (드래그)')}</span>
          <ul className="space-y-2">
            <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('결제일자')}</li>
            <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('승인액')}</li>
            <li className="p-2 bg-blue-100 text-blue-800 rounded cursor-grab">{t('가맹점명')}</li>
          </ul>
        </div>
      </div>
      <div className="flex justify-end mt-4">
        <button className="px-4 py-2 text-sm text-white bg-blue-600 rounded hover:bg-blue-700">
          {t('매핑 저장 및 재시도')}
        </button>
      </div>
    </div>
  );
}
