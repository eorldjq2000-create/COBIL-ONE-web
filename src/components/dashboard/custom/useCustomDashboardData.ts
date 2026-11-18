"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  type DashboardWidgetVisibility,
  type MesSummaryData,
  type QmsSummaryData,
  type HrSummaryData,
  type OeeSummaryData,
  DEFAULT_WIDGET_VISIBILITY,
  computePassRate,
  computeAttendanceRate,
  getInitialDashboardMetrics,
} from "./useCustomDashboardData.parts";
import { v2AuthFetch } from "@/lib/v2/authFetch";

export {
  type DashboardWidgetVisibility,
  type MesSummaryData,
  type QmsSummaryData,
  type HrSummaryData,
  type OeeSummaryData,
  DEFAULT_WIDGET_VISIBILITY,
  computePassRate,
  computeAttendanceRate,
  getInitialDashboardMetrics,
};

interface AnalyticsDashboardResponse {
  sales?: { month_total?: string; month_count?: number; new_count?: number };
  production?: { in_progress?: number; total?: number; pct?: number };
  approvals?: { pending?: number };
}

interface MeResponse {
  dashboard_widgets?: Partial<DashboardWidgetVisibility>;
}

export function useCustomDashboardData() {
  const { appUser } = useAuth();
  const uid = appUser?.uid;
  const companyCode = appUser?.company_code;

  const [isLoading, setIsLoading] = useState(true);
  const [visibleWidgets, setVisibleWidgets] = useState<DashboardWidgetVisibility>(DEFAULT_WIDGET_VISIBILITY);
  const [isSaving, setIsSaving] = useState(false);
  const saveKeyRef = useRef<string | null>(null);

  const initial = getInitialDashboardMetrics();
  const [salesSummary, setSalesSummary] = useState({ totalOrders: 0, activePurchases: 0 });
  const [mesSummary, setMesSummary] = useState<MesSummaryData>({ activeOrderCount: 0, topOrderName: "", progress: null });
  const [approvalSummary, setApprovalSummary] = useState({ pendingCount: 0 });
  const [qmsSummary, setQmsSummary] = useState<QmsSummaryData>(initial.qms);
  const [hrSummary, setHrSummary] = useState<HrSummaryData>(initial.hr);
  const [oeeSummary, setOeeSummary] = useState<OeeSummaryData | null>(initial.oee);

  useEffect(() => {
    let cancelled = false;

    const fetchWidgetSettingsAndSummaries = async () => {
      if (!uid || !companyCode) {
        setIsLoading(false);
        return;
      }

      try {
        const headers: Record<string, string> = { 'x-company-id': companyCode };

        // 1. 위젯 가시성 설정 조회 (/api/v2/me)
        try {
          const meRes = await v2AuthFetch('/api/v2/me', { headers });
          if (meRes.ok) {
            const meData: MeResponse = await meRes.json().catch(() => ({}));
            if (!cancelled && meData.dashboard_widgets) {
              setVisibleWidgets(prev => ({ ...prev, ...meData.dashboard_widgets }));
            }
          }
        } catch (e) {
          console.warn("[CUSTOM_DASHBOARD_WARN] /api/v2/me fetch failed:", e);
        }

        // 2. 대시보드 요약 메트릭 조회 (/api/v2/analytics/dashboard)
        try {
          const dashRes = await v2AuthFetch('/api/v2/analytics/dashboard', { headers });
          if (dashRes.ok) {
            const dashData: AnalyticsDashboardResponse = await dashRes.json().catch(() => ({}));
            if (!cancelled) {
              const salesCount = dashData.sales?.month_count ?? 0;
              setSalesSummary({ totalOrders: salesCount, activePurchases: 0 });

              const inProgress = dashData.production?.in_progress ?? 0;
              setMesSummary({
                activeOrderCount: inProgress,
                topOrderName: inProgress > 0 ? "생산 공정 진행중" : "생산 오더 대기중",
                progress: dashData.production?.pct ?? null,
              });

              setApprovalSummary({
                pendingCount: dashData.approvals?.pending ?? 0,
              });
            }
          }
        } catch (e) {
          console.warn("[CUSTOM_DASHBOARD_WARN] /api/v2/analytics/dashboard fetch failed:", e);
        }
      } catch (err) {
        console.error("CustomDashboard tab loading error:", err);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    fetchWidgetSettingsAndSummaries();

    return () => {
      cancelled = true;
    };
  }, [uid, companyCode]);

  // 위젯 켜기/끄기 설정 영구 저장 (/api/v2/me PATCH)
  const updateWidgetVisibility = useCallback(async (newVisibility: DashboardWidgetVisibility) => {
    setVisibleWidgets(newVisibility);
    if (!uid || !companyCode) return;

    if (!saveKeyRef.current) {
      saveKeyRef.current = crypto.randomUUID();
    }
    const idempotencyKey = saveKeyRef.current;

    try {
      setIsSaving(true);
      const res = await v2AuthFetch('/api/v2/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': companyCode,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ dashboard_widgets: newVisibility }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      saveKeyRef.current = null;
      toast.success("대시보드 위젯 구성이 저장되었습니다.");
    } catch (err) {
      console.error("Failed to save dashboard widgets:", err);
      toast.error("위젯 설정 저장에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  }, [uid, companyCode]);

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
