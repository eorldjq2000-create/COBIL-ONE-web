import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/apiClient";
import { isLocalInstallMode } from "@/lib/local/localMode";

export interface CompanyLimitCheckResult {
  isBlocked: boolean;
  blockReason: string;
  isWarning: boolean;
  warningMessage: string;
  warning: boolean;
}

export interface SeatStatusInput {
  joinCap: number;
  headcount: number;
}

export function evaluateCompanyLimit(
  seatStatus: SeatStatusInput,
  role: string | null | undefined
): { isBlocked: boolean; blockReason: string; isWarning: boolean; warningMessage: string } {
  const joinCap = Number(seatStatus.joinCap || 0);
  const headcount = Number(seatStatus.headcount || 0);

  // 기존 직원은 절대 차단하지 않는다 (초과면 대표에게만 경고 배너, 직원은 통과)
  const isBlocked = false;
  const blockReason = "";

  const isExceeded = joinCap > 0 && headcount > joinCap;
  const isWarning = isExceeded && role === 'master';
  const warningMessage = isWarning
    ? `현재 회사의 이용 인원(${headcount}명)이 허용 정원(${joinCap}명)을 초과했습니다.`
    : "";

  return { isBlocked, blockReason, isWarning, warningMessage };
}

export function useCompanyLimitCheck(
  isAuthPage: boolean,
  options?: { fetchFn?: typeof fetch }
): CompanyLimitCheckResult {
  const { appUser } = useAuth();
  const [state, setState] = useState({
    isBlocked: false,
    blockReason: "",
    isWarning: false,
    warningMessage: "",
  });

  useEffect(() => {
    const checkLimit = async () => {
      if (
        isLocalInstallMode() ||
        isAuthPage ||
        !appUser ||
        !appUser.company_code ||
        appUser.role === 'personal' ||
        appUser.is_approved === false
      ) {
        setState({ isBlocked: false, blockReason: "", isWarning: false, warningMessage: "" });
        return;
      }

      try {
        const fetcher = options?.fetchFn || apiFetch;
        if (!fetcher) return;

        const res = await fetcher('/api/company/seat-status');
        if (!res.ok) return;

        const data = await res.json();
        const evalResult = evaluateCompanyLimit(
          { joinCap: Number(data.joinCap || 0), headcount: Number(data.headcount || 0) },
          appUser.role
        );
        setState(evalResult);
      } catch (err) {
        console.error("Failed to check limit", err);
      }
    };

    checkLimit();
  }, [appUser, isAuthPage, options?.fetchFn]);

  return {
    ...state,
    warning: state.isWarning,
  };
}
