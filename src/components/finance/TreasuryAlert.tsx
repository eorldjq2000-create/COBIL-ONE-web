'use client';

import { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();


interface SolvencyData {
  cashAvailable: number;
  expectedReceivables: number;
  expectedPayables: number;
  csScore: number;
  isRedAlert: boolean;
}

export function TreasuryAlert() {
    const { t } = useLanguage();
  const [solvency, setSolvency] = useState<SolvencyData | null>(null);

  useEffect(() => {
    // 실무에서는 FaaS API /api/finance/treasury 에서 Pre-aggregation 요약본을 가져옴
    // 여기서는 예시로 시뮬레이션
    const fetchTreasury = async () => {
      try {
        const cashAvailable = 5000000;
        const expectedReceivables = 10000000;
        const expectedPayables = 16000000;
        
        const csScore = (cashAvailable + expectedReceivables) / (expectedPayables || 1);
        
        setSolvency({
          cashAvailable,
          expectedReceivables,
          expectedPayables,
          csScore,
          isRedAlert: csScore <= 1.0
        });

        // 푸시 알람 전송 로직 시뮬레이션
        if (csScore <= 1.0) {
          console.warn('[긴급] 흑자 부도 위험 감지! CEO 푸시 알람 발송');
        }
      } catch (e) {
        console.error(e);
      }
    };

    fetchTreasury();
    const interval = setInterval(fetchTreasury, 60000); // 1분 단위 갱신
    return () => clearInterval(interval);
  }, []);

  if (!solvency || !solvency.isRedAlert) return null;

  return (
    <div className="bg-red-50 dark:bg-red-900/30 border-l-4 border-red-500 p-4 mb-6 rounded-r-lg shadow-sm">
      <div className="flex items-start">
        <div className="flex-shrink-0">
          <AlertTriangle className="h-6 w-6 text-red-500 animate-pulse" />
        </div>
        <div className="ml-3">
          <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
            {t('[긴급] 자금 경색(부도) 위험 경고')}</h3>
          <div className="mt-2 text-sm text-red-700 dark:text-red-400">
            <p>{t('자금 건전성 점수(CS Score)가')}<strong>{solvency.csScore.toFixed(2)}</strong>{t('로 1.0 미만입니다.')}</p>
            <ul className="list-disc pl-5 mt-1 space-y-1">
              <li>{t('가용 잔액: ')}{formatCurrency(solvency.cashAvailable)}</li>
              <li>{t('14일 내 수금 예정: ')}{formatCurrency(solvency.expectedReceivables)}</li>
              <li>{t('14일 내 지출 예정(고정비 포함): ')}{formatCurrency(solvency.expectedPayables)}</li>
            </ul>
            <p className="mt-2 font-semibold">{t('※ CEO 모바일 기기로 긴급 푸시 알람이 발송되었습니다.')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
