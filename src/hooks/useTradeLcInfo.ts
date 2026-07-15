 "use client";

import { useState, useEffect } from "react";

export interface LcInput {
  presentationDate: string; // 서류 제시일 (YYYY-MM-DD)
  onboardDate: string; // B/L 선적일 (YYYY-MM-DD)
  presentationPeriod?: number; // 제시 기간 (SWIFT Tag 48, 미지정 시 21일)
  discrepancyNoticesCount: number; // 수신한 불일치(거절) 통지 횟수
  bankHolidays: string[]; // 은행 공휴일 목록 (["YYYY-MM-DD", ...])
}

export function useTradeLcInfo(input: LcInput) {
  const [bankingDaysPassed, setBankingDaysPassed] = useState(0);
  const [isLimitOver, setIsLimitOver] = useState(false);
  const [preclusionWaiverText, setPreclusionWaiverText] = useState<string | null>(null);

  // Stale B/L 관련 상태
  const [staleRemainingDays, setStaleRemainingDays] = useState(0);
  const [isStaleBL, setIsStaleBL] = useState(false);

  useEffect(() => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const todayTime = new Date(todayStr + "T00:00:00Z").getTime();

    // ① UCP 600 최장 5 은행영업일(5 banking days) 경과 계산
    const presentation = new Date(input.presentationDate + "T00:00:00Z");
    let daysCount = 0;
    let checkDate = new Date(presentation.getTime() + 24 * 60 * 60 * 1000); // 제시일 다음 날부터 기산

    const targetTime = new Date(todayStr + "T00:00:00Z").getTime();
    while (checkDate.getTime() <= targetTime) {
      const checkStr = checkDate.toISOString().slice(0, 10);
      const dayOfWeek = checkDate.getUTCDay();
      
      // 토요일(6), 일요일(0) 및 지정 공휴일이 아니면 은행영업일로 산정
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const isHoliday = input.bankHolidays.includes(checkStr);

      if (!isWeekend && !isHoliday) {
        daysCount++;
      }
      checkDate = new Date(checkDate.getTime() + 24 * 60 * 60 * 1000);
    }

    setBankingDaysPassed(daysCount);
    setIsLimitOver(daysCount > 5);

    // ② 단일 하자 통지 규칙(Single Notice Rule) 위반 감지 및 Preclusion Waiver 서한 생성
    if (input.discrepancyNoticesCount >= 2) {
      setPreclusionWaiverText(
        `[Discrepancy Preclusion Waiver]\n` +
        `개설은행은 UCP 600 제16조 c항에 의거하여 단 한 번(Single Notice)에 모든 불일치 하자를 통지해야 합니다. ` +
        `본 신용장에 대하여 2차 추가 하자 통지가 인입되었으므로, 개설은행은 동조 제16조 f항에 의거 서류 불일치를 주장할 권리를 영구히 상실(Precluded)하였습니다. 즉각 신용장 대금 전액을 지급해 주시기 바랍니다.`
      );
    } else {
      setPreclusionWaiverText(null);
    }

    // ③ 선적일(Onboard Date) 기점 달력일(Calendar Days) Stale B/L 기한 및 공휴일 연장 이월 연산
    const onboard = new Date(input.onboardDate + "T00:00:00Z");
    const limitDays = input.presentationPeriod ?? 21;
    
    // 달력일(Calendar Days) 기준 마감 기한일
    let deadlineDate = new Date(onboard.getTime() + limitDays * 24 * 60 * 60 * 1000);

    // UCP 600 제29조 a항: 만기일이 은행 휴무일인 경우 다음 첫 번째 영업일로 이월 보정
    let rollover = true;
    while (rollover) {
      const deadStr = deadlineDate.toISOString().slice(0, 10);
      const deadDay = deadlineDate.getUTCDay();
      const isDeadWeekend = deadDay === 0 || deadDay === 6;
      const isDeadHoliday = input.bankHolidays.includes(deadStr);

      if (isDeadWeekend || isDeadHoliday) {
        // 하루 연장
        deadlineDate = new Date(deadlineDate.getTime() + 24 * 60 * 60 * 1000);
      } else {
        rollover = false;
      }
    }

    const diffStale = deadlineDate.getTime() - todayTime;
    const remaining = Math.max(0, Math.floor(diffStale / (1000 * 60 * 60 * 24)));

    setStaleRemainingDays(remaining);
    setIsStaleBL(todayTime > deadlineDate.getTime());

  }, [input.presentationDate, input.onboardDate, input.presentationPeriod, input.discrepancyNoticesCount, input.bankHolidays]);

  return {
    bankingDaysPassed,
    isLimitOver,
    preclusionWaiverText,
    staleRemainingDays,
    isStaleBL
  };
}
