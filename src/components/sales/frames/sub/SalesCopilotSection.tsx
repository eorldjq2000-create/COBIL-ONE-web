"use client";

import React, { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface SalesCopilotSectionProps {
  salesOrders: any[];
  clientReceivables: any[];
  branch: string;
}

export default function SalesCopilotSection({ salesOrders, clientReceivables, branch }: SalesCopilotSectionProps) {
    const { t, formatCurrency } = useLanguage();
  const insights = useMemo(() => {
    const results: string[] = [];
    
    if (clientReceivables.length > 0) {
      const topReceivable = clientReceivables[0];
      if (topReceivable.receivable > 0) {
        results.push(`⚠️ ${topReceivable.name}의 미수금이 ${formatCurrency(topReceivable.receivable)}으로 누적되었습니다. 우선 수금 안내를 권장합니다.`);
      }
    }

    // 간단한 발주 분석 (이번 달 vs 지난 달 비율 비교 시뮬레이션 - 실데이터 기반 Rule)
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    
    let thisMonthRevenue = 0;
    let thisMonthCount = 0;

    salesOrders.forEach(order => {
       if (order.type === 'SALE' && order.status === 'APPROVED') {
          const time = order.created_at?.toMillis?.() || 0;
          if (time >= thisMonthStart) {
             thisMonthRevenue += Number(order.amount || 0);
             thisMonthCount++;
          }
       }
    });

    if (thisMonthCount > 5) {
       results.push(`💡 이번 달 ${branch === "ALL" ? "전체" : branch} 신규 발주 건수가 ${thisMonthCount}건 활성화되었습니다. 안정적인 영업 흐름을 보이고 있습니다.`);
    } else if (thisMonthCount > 0) {
       results.push(`💡 현재 ${thisMonthCount}건의 신규 발주가 진행 중입니다. VIP 고객 대상 안부 연락을 추천합니다.`);
    } else {
       results.push(`💡 이번 달 신규 확정 발주 건수가 없습니다. 적극적인 영업 리드 발굴이 필요한 시점입니다.`);
    }

    return results;
  }, [salesOrders, clientReceivables, branch]);

  return (
    <div className="bg-[#111] border border-neutral-800 rounded-2xl p-5 w-full shadow-lg h-full">
      <h3 className="font-bold text-sm text-white flex items-center gap-2 mb-4">
        <Sparkles className="w-4 h-4 text-indigo-400" />
        {t('AI 영업 코파일럿 제안')}</h3>
      <ul className="space-y-3">
        {insights.map((insight, idx) => (
          <li key={idx} className="text-xs text-neutral-300 leading-relaxed font-medium">
            {insight}
          </li>
        ))}
      </ul>
    </div>
  );
}
