"use client";

import { useMemo } from "react";

// ─────────────────────────────────────────────
// 검색어 기반 다운로드 의도 분석 훅 (Fuzzy)
// ─────────────────────────────────────────────
export function useDownloadTriggers(searchQuery: string, lists: any[]) {
  return useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase().trim();
    const isDownloadIntent = /(다운로드|백업|다운|엑셀|excel|내려|받게|저장|정리|출력|만들어|보고|양식)/.test(q);
    if (!isDownloadIntent) return null;

    const matchedWarehouse = lists.find((l) => q.includes(l.list_name?.toLowerCase?.() || ""));
    const hasTaxIntent = /(세무|지출|비용|돈|회계)/.test(q) && !/(전표|장부)/.test(q);
    const allWarehouses = q.includes("창고") && !matchedWarehouse;

    const rangeMatch = q.match(/(\d+)\s*월\s*(?:부터|~|-|에서|까지)\s*(\d+)\s*월/);
    const singleMatch = q.match(/(\d+)\s*월/);
    const isJournalIntent = /(전표|장부|분개)/.test(q);
    let startMonth = 0,
      endMonth = 0;
    if (rangeMatch) {
      startMonth = parseInt(rangeMatch[1]);
      endMonth = parseInt(rangeMatch[2]);
    } else if (singleMatch) {
      startMonth = parseInt(singleMatch[1]);
      endMonth = startMonth;
    }

    return {
      warehouse: matchedWarehouse || null,
      allWarehouses,
      tax: hasTaxIntent,
      journal: isJournalIntent && startMonth > 0 && endMonth > 0 ? { startMonth, endMonth } : null,
      payroll: /(급여|월급|명세서|페이롤)/.test(q) ? { month: startMonth || new Date().getMonth() + 1 } : null,
      attendance: /(근태|출퇴근|출근|퇴근|근무)/.test(q) ? { month: startMonth || new Date().getMonth() + 1 } : null,
      leave: /(휴가|연차|월차|반차|조퇴)/.test(q),
      sales: /(수주|발주|주문|오더|납품|판매)/.test(q),
      production: /(생산|공정|지시|제조)/.test(q),
      bom: /(bom|자재명세|봄)/.test(q),
      client: /(거래처|고객|회사|파트너)/.test(q),
    };
  }, [searchQuery, lists]);
}
