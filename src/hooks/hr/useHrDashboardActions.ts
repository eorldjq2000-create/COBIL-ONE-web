import { useState, useEffect, useCallback, useRef } from "react";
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

interface UseHrDashboardActionsParams {
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
  appUser: any;
  loadAll: () => Promise<unknown> | unknown;
  setPayday: (value: string) => void;
}

export function useHrDashboardActions({ apiFetch, appUser, loadAll, setPayday }: UseHrDashboardActionsParams) {
  const payrollKeyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  const handlePayroll = async (payrollData: any) => {
      if (!appUser?.company_code) return;
      const toInt = (val: any) => Math.floor(Number(val) || 0);
      const grossFields = ['base_salary', 'bonus', 'meals', 'car_allowance', 'child_allowance', 'tenure_allowance', 'other_allowance'];
      const grossAmount = grossFields.reduce((sum, k) => sum + toInt(payrollData[k]), 0);
      const trimmedEmpName = typeof payrollData.employee_name === "string" ? payrollData.employee_name.trim() : "";
      const trimmedMonth = typeof payrollData.month === "string" ? payrollData.month.trim() : "";
      const currentFingerprint = `${payrollData.employee_uid || ''}_${trimmedEmpName}_${trimmedMonth}_${grossAmount}`;
      if (!payrollKeyRef.current || payrollKeyRef.current.fingerprint !== currentFingerprint) {
        payrollKeyRef.current = {
          key: crypto.randomUUID(),
          fingerprint: currentFingerprint,
        };
      }
      const idempotencyKey = payrollKeyRef.current.key;
      try {
        const res = await apiFetch('/api/hr/payroll', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(payrollData)
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || '급여 등록 실패');
        }
        payrollKeyRef.current = null;
        toast.success('급여 명세서가 작성되었습니다.');
        loadAll();
      } catch (err: any) {
        console.error('[PAYROLL_ERROR]', err);
        toast.error(err.message || '급여 등록 중 오류가 발생했습니다.');
        throw err;
      }
    };
  const handleLeave = async (leaveData: any) => {
      if (!appUser?.company_code) return;
      try {
        const res = await apiFetch('/api/hr/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(leaveData)
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || '휴가 신청 실패');
        }
        toast.success('휴가 신청이 완료되었습니다.');
        loadAll();
      } catch (err: any) {
        console.error('[LEAVE_ERROR]', err);
        toast.error(err.message || '휴가 신청 중 오류가 발생했습니다.');
      }
    };
  const handleTogglePaid = async (payrollId: string, currentStatus: string) => {
      try {
        const newStatus = currentStatus === "PAID" ? "UNPAID" : "PAID";
        const res = await apiFetch("/api/hr/payroll", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payrollId, status: newStatus }),
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "지급 상태 변경 실패");
        }
        toast.success("지급 상태가 변경되었습니다.");
        await loadAll();
      } catch (err: any) {
        console.error("[TOGGLE_PAID_ERROR]", err);
        toast.error(err.message || "지급 상태 변경 중 오류가 발생했습니다.");
      }
    };
  const handleSavePayday = async (newPayday: string) => {
      try {
        const res = await apiFetch("/api/companies/branches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "set_payday", payday: newPayday }),
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "급여일 저장 실패");
        }
        toast.success("급여일이 저장되었습니다.");
        setPayday(newPayday);
      } catch (err: any) {
        console.error("[SAVE_PAYDAY_ERROR]", err);
        toast.error(err.message || "급여일 저장 중 오류가 발생했습니다.");
      }
    };

  return { handlePayroll, handleLeave, handleTogglePaid, handleSavePayday };
}
