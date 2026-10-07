"use client";

import { useState, useEffect, useCallback } from "react";
import { doc, getDoc, setDoc, collection, query, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { fetchHybridApprovalDocs } from "@/hooks/approval-dashboard/fetchApprovalData";
import { toKstYearMonth } from "@/lib/kst";

export interface DashboardWidgetVisibility {
  finance: boolean; sales: boolean; warehouse: boolean; mes: boolean;
  approval: boolean; qms: boolean; hr: boolean; oee: boolean; cashflow: boolean;
}

export const DEFAULT_WIDGET_VISIBILITY: DashboardWidgetVisibility = {
  finance: true, sales: true, warehouse: true, mes: true, approval: true,
  qms: true, hr: true, oee: true, cashflow: true,
};

export interface QmsSummaryData { totalInspections: number; passRate: number | null; activeNcrs: number; }
export interface HrSummaryData { totalStaff: number; attendanceRate: number | null; }
export interface OeeSummaryData { oeePercent: number; grade: string; }

export function computePassRate(total: number, passed: number): number | null {
  return total <= 0 ? null : Math.round((passed / total) * 100);
}

export function computeAttendanceRate(recordsCount: number, presentCount: number): number | null {
  return recordsCount <= 0 ? null : Math.round((presentCount / recordsCount) * 100);
}

export function getInitialDashboardMetrics() {
  return {
    qms: { totalInspections: 0, passRate: null as number | null, activeNcrs: 0 },
    hr: { totalStaff: 0, attendanceRate: null as number | null },
    oee: null as OeeSummaryData | null,
  };
}

export function useCustomDashboardData() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [isLoading, setIsLoading] = useState(true);
  const [visibleWidgets, setVisibleWidgets] = useState<DashboardWidgetVisibility>(DEFAULT_WIDGET_VISIBILITY);
  const [isSaving, setIsSaving] = useState(false);

  const initial = getInitialDashboardMetrics();
  const [salesSummary, setSalesSummary] = useState({ totalOrders: 0, activePurchases: 0 });
  const [mesSummary, setMesSummary] = useState({ activeOrderCount: 0, topOrderName: "", progress: 0 });
  const [approvalSummary, setApprovalSummary] = useState({ pendingCount: 0 });
  const [qmsSummary, setQmsSummary] = useState<QmsSummaryData>(initial.qms);
  const [hrSummary, setHrSummary] = useState<HrSummaryData>(initial.hr);
  const [oeeSummary, setOeeSummary] = useState<OeeSummaryData | null>(initial.oee);

  useEffect(() => {
    const fetchWidgetSettingsAndSummaries = async () => {
      if (!appUser?.uid || !appUser?.company_code) {
        setIsLoading(false);
        return;
      }

      try {
        const userRef = doc(db, "Users", appUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists() && snap.data().dashboard_widgets) {
          setVisibleWidgets(prev => ({ ...prev, ...snap.data().dashboard_widgets }));
        }

        const compCode = appUser.company_code;

        // 2. 영업/구매 요약 데이터 조회
        try {
          const salesSnap = await getDocs(query(collection(db, "Companies", compCode, "SalesOrders"), limit(20)));
          const purchaseSnap = await getDocs(query(collection(db, "Companies", compCode, "PurchaseOrders"), limit(20)));
          setSalesSummary({ totalOrders: salesSnap.size, activePurchases: purchaseSnap.size });
        } catch (e) {
          console.error("Sales/Purchase summary fetch error:", e);
        }

        // 3. MES 생산 요약 데이터 조회
        try {
          const prodSnap = await getDocs(query(collection(db, "Companies", compCode, "ProductionOrders"), limit(10)));
          const activeOrders = prodSnap.docs
            .map(d => d.data() as { status?: string; product_name?: string; item_name?: string; progress?: number; completion_rate?: number })
            .filter(d => d.status === "IN_PROGRESS" || d.status === "PLANNED");
          setMesSummary(activeOrders.length > 0 ? {
            activeOrderCount: activeOrders.length,
            topOrderName: activeOrders[0].product_name || activeOrders[0].item_name || "생산 지시건",
            progress: activeOrders[0].progress || activeOrders[0].completion_rate || 65,
          } : { activeOrderCount: prodSnap.size, topOrderName: "생산 오더 대기중", progress: 0 });
        } catch (e) {
          console.error("MES summary fetch error:", e);
        }

        // 4. 결재 대기 문서 요약 조회
        try {
          const currentMonthStr = toKstYearMonth();
          const docs = await fetchHybridApprovalDocs(compCode, currentMonthStr, apiFetch);
          const myTurnDocs = docs.filter(d => {
            if (d.status !== "PENDING") return false;
            const line = d.approval_line;
            if (!Array.isArray(line) || line.length === 0) return false;
            const currentStep = line[d.current_step_index || 0];
            return currentStep?.uid === appUser.uid;
          });
          setApprovalSummary({ pendingCount: myTurnDocs.length });
        } catch (e) {
          console.error("Approval summary fetch error:", e);
        }

        // 5. QMS 품질 데이터 요약 조회
        try {
          const [inspRes, ncrRes] = await Promise.all([
            apiFetch('/api/qms/inspections'),
            apiFetch('/api/qms/ncrs'),
          ]);
          if (inspRes.ok && ncrRes.ok) {
            const inspData = await inspRes.json();
            const ncrData = await ncrRes.json();
            const inspItems: Array<{ judgment?: string }> = Array.isArray(inspData.items) ? inspData.items.slice(0, 30) : [];
            const ncrItems: Array<{ stage?: string }> = Array.isArray(ncrData.items) ? ncrData.items : [];
            const total = inspItems.length;
            const passed = inspItems.filter(d => d.judgment === "PASS").length;
            setQmsSummary({
              totalInspections: total,
              passRate: computePassRate(total, passed),
              activeNcrs: ncrItems.filter(n => n.stage === "UNDER_REVIEW").length,
            });
          }
        } catch {}

        // 6. HR 인사 데이터 요약 조회
        try {
          const staffSnap = await getDocs(query(collection(db, "Companies", compCode, "Users"), limit(50)));
          setHrSummary({ totalStaff: staffSnap.size, attendanceRate: null });
        } catch (e) {
          console.error("HR summary fetch error:", e);
        }

        // 7. OEE 설비 종합 효율 요약 조회
        try {
          const oeeRes = await apiFetch('/api/production/oee/records?days=7');
          if (oeeRes.ok) {
            const oeeData = await oeeRes.json();
            if (oeeData?.average) {
              setOeeSummary({
                oeePercent: oeeData.average.oeePercent,
                grade: oeeData.average.grade,
              });
            }
          }
        } catch {}

      } catch (err) {
        console.error("CustomDashboard tab loading error:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchWidgetSettingsAndSummaries();
  }, [appUser?.uid, appUser?.company_code, apiFetch]);

  // 위젯 켜기/끄기 설정 영구 저장
  const updateWidgetVisibility = useCallback(async (newVisibility: DashboardWidgetVisibility) => {
    setVisibleWidgets(newVisibility);
    if (!appUser?.uid) return;

    try {
      setIsSaving(true);
      const userRef = doc(db, "Users", appUser.uid);
      await setDoc(userRef, { dashboard_widgets: newVisibility }, { merge: true });
      toast.success("대시보드 위젯 구성이 저장되었습니다.");
    } catch (err) {
      console.error("Failed to save dashboard widgets:", err);
      toast.error("위젯 설정 저장에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  }, [appUser?.uid]);

  return {
    isLoading,
    isSaving,
    visibleWidgets,
    updateWidgetVisibility,
    salesSummary,
    mesSummary,
    approvalSummary,
    qmsSummary,
    hrSummary,
    oeeSummary,
  };
}
