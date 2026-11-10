"use client";

import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { parseSwiftTag57Secure, parseSwiftTagsSecure } from '@/lib/swift/swiftParser';

export function SwiftLcPanel() {
  const { t } = useLanguage();
  const [swiftText, setSwiftText] = useState(
    ':20:LC-TEST-99281\n:31D:2026-12-31\n:44C:2026-07-15\n:48:21\n:57A:KORBKRSE\n:71B:BEN'
  );
  const [swiftResult, setSwiftResult] = useState('');
  const [apiLoading, setApiLoading] = useState(false);

  const handleParseSwiftLc = () => {
    setApiLoading(true);
    setSwiftResult('');
    try {
      const tags = parseSwiftTagsSecure(swiftText, ["20", "31D", "44C", "48", "71B"]);
      const tag20 = tags["20"];
      const tag31D = tags["31D"];
      const tag71B = tags["71B"] || "";
      const parsedBank = parseSwiftTag57Secure(swiftText);

      let feeRiskAlert = t('정상 경로');
      if (parsedBank.isVerified) {
        feeRiskAlert = `${t('경고: 제2통지은행(')}${parsedBank.tag}${t(')이 지정되었습니다.')} \n${t('지점 정보:')} \n${parsedBank.bankDetails}\n`;
        if (tag71B.includes("BEN") || tag71B.includes("OUR")) {
          feeRiskAlert += `${t('수수료 조건(')}${tag71B}${t(')에 따라 수출자 또는 바이어에게 중개 수수료 리스크가 부과됩니다.')}`;
        }
      }

      const lcNumber = tag20 !== 'N/A' ? tag20 : '-';
      const expiryDate = tag31D !== 'N/A' ? tag31D : '-';
      setSwiftResult(
        `${t('파싱 성공: 신용장 번호:')} ${lcNumber} | ${t('만기:')} ${expiryDate}\n` +
        `${t('수수료 리스크 경보:')} ${feeRiskAlert}`
      );
    } catch (err: any) {
      setSwiftResult(err?.message ? `${t('파싱에 실패했습니다:')} ${err.message}` : t('파싱에 실패했습니다'));
    } finally {
      setApiLoading(false);
    }
  };

  return (
    <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
      <h3 className="text-xs font-bold text-gray-850 dark:text-neutral-200 flex items-center gap-1.5">
        <BookOpen className="w-4 h-4 text-indigo-600" /> {t('SWIFT MT700 L/C 전문 파싱')}
      </h3>
      <textarea
        className="w-full h-16 border p-1 rounded bg-transparent font-mono text-[10px]"
        value={swiftText}
        onChange={(e) => setSwiftText(e.target.value)}
      />
      <button
        onClick={handleParseSwiftLc}
        disabled={apiLoading}
        className="w-full py-1.5 bg-indigo-600 text-white rounded text-[10px] font-bold cursor-pointer disabled:opacity-50"
      >
        {t('전문 파싱 및 수수료 분석')}
      </button>
      {swiftResult && (
        <div className="p-2 bg-neutral-50 dark:bg-neutral-850/50 rounded text-[9px] font-mono whitespace-pre-line">
          {swiftResult}
        </div>
      )}
    </div>
  );
}
