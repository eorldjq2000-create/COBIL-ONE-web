 "use client";

import { useState, useEffect } from "react";

export type ContractType = "SimpleRent" | "PeriodicRent" | "FinancialLease";

export interface AgingInput {
  billingDate: string; // 청구예정일 (YYYY-MM-DD)
  contractType: ContractType; // 계약 유형
  demandSentDate?: string; // 최고(催告) 송달 확인일 (YYYY-MM-DD, 옵션)
}

export function useRentalAging(input: AgingInput) {
  const [ageDays, setAgeDays] = useState(0);
  const [expirationLimit, setExpirationLimit] = useState(1095); // 기본 3년
  const [isExpired, setIsExpired] = useState(false);
  
  // 최고(催告) 관련 상태
  const [demandRemainingDays, setDemandRemainingDays] = useState<number | null>(null);
  const [demandProgress, setDemandProgress] = useState<number>(100); // 100% ~ 0%

  useEffect(() => {
    // 1. 타임존 불일치 방어용 UTC 절삭 하루 단위 연산
    const billing = new Date(input.billingDate + "T00:00:00Z");
    const today = new Date();
    const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));

    const diffTime = todayUtc.getTime() - billing.getTime();
    const calculatedAge = Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
    setAgeDays(calculatedAge);

    // 2. 계약 유형별 소멸시효 기한(L) 매핑
    let limit = 1095; // PeriodicRent 기본 3년
    if (input.contractType === "SimpleRent") {
      limit = 365; // 1년
    } else if (input.contractType === "FinancialLease") {
      limit = 1825; // 5년
    }
    setExpirationLimit(limit);
    setIsExpired(calculatedAge >= limit);

    // 3. 최고(催告) 발생 시 180일(6개월) 재판상 청구 카운트다운 추적
    if (input.demandSentDate) {
      const demandDate = new Date(input.demandSentDate + "T00:00:00Z");
      const demandDiff = todayUtc.getTime() - demandDate.getTime();
      const passedDays = Math.floor(demandDiff / (1000 * 60 * 60 * 24));
      
      const remaining = Math.max(0, 180 - passedDays);
      setDemandRemainingDays(remaining);
      setDemandProgress(parseFloat(((remaining / 180) * 100).toFixed(1)));
    } else {
      setDemandRemainingDays(null);
      setDemandProgress(100);
    }

  }, [input.billingDate, input.contractType, input.demandSentDate]);

  return {
    ageDays,
    expirationLimit,
    isExpired,
    demandRemainingDays,
    demandProgress
  };
}
