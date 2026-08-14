import { useState, useEffect, useCallback } from "react";
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, query, where, getDocs, updateDoc, doc, serverTimestamp, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { PayrollSettings, defaultPayrollSettings } from "@/components/PayrollSettingsModal";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_STAFF, DEMO_PAYROLLS } from "@/lib/demoData";

interface UseHrCheckInActionParams {
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
  appUser: any;
  attendances: any[];
  loadAll: () => Promise<unknown> | unknown;
  setLoading: (value: boolean) => void;
}

export function useHrCheckInAction({ apiFetch, appUser, attendances, loadAll, setLoading }: UseHrCheckInActionParams) {
  const handleCheckIn = async () => {
      if (!appUser?.company_code) return;
      const existing = attendances.find(a => a.uid === appUser.uid && !a.check_out);
      
      if (existing) {
        if (!window.confirm("퇴근 처리하시겠습니까?")) return;
      } else {
        if (!window.confirm("출근 처리하시겠습니까?")) return;
      }
  
      try {
        const res = await apiFetch('/api/hr/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employee_name: appUser.user_name || "직원",
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "근태 처리 실패");
        }
        toast.success(existing ? "퇴근 처리 완료" : "출근 처리 완료");
        window.dispatchEvent(new Event('hr_attendance_updated'));
      } catch (err: any) {
        console.error("[HR_CHECKIN_ERROR]", err);
        toast.error(err.message || "근태 처리 중 오류가 발생했습니다.");
      }
      loadAll();
    };

  return { handleCheckIn };
}
