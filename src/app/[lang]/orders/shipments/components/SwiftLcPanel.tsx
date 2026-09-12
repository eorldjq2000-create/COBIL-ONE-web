"use client";

import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';

export function SwiftLcPanel() {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const [swiftText, setSwiftText] = useState(
    ':20:LC-TEST-99281\n:31D:2026-12-31\n:44C:2026-07-15\n:48:21\n:57A:KORBKRSE\n:71B:BEN'
  );
  const [swiftResult, setSwiftResult] = useState('');
  const [apiLoading, setApiLoading] = useState(false);

  const handleParseSwiftLc = async () => {
    if (!currentUser) {
      setSwiftResult('로그인이 필요합니다');
      return;
    }

    setApiLoading(true);
    setSwiftResult('');
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/trade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'PARSE_SWIFT_LC',
          payload: { swiftText },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          const lcNumber = data.parsedData?.lcNumber || '-';
          const expiryDate = data.parsedData?.expiryDate || '-';
          const feeRiskAlert = data.feeRiskAlert || '-';
          setSwiftResult(
            `파싱 성공: 신용장 번호: ${lcNumber} | 만기: ${expiryDate}\n` +
            `수수료 리스크 경보: ${feeRiskAlert}`
          );
        } else {
          setSwiftResult(data.error || '파싱에 실패했습니다');
        }
      } else if (res.status === 401) {
        setSwiftResult('로그인이 필요합니다');
      } else {
        const data = await res.json().catch(() => null);
        setSwiftResult(data?.error || '파싱에 실패했습니다');
      }
    } catch (err: any) {
      setSwiftResult(err?.message ? `파싱에 실패했습니다: ${err.message}` : '파싱에 실패했습니다');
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
