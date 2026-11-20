"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { ApprovalStep } from "./usePurchaseOrders";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useSearchParams } from "next/navigation";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { useApiClient } from "@/lib/apiClient";
import { DEMO_APPROVAL_DOCS } from "@/lib/demoData";
import { ApprovalCategory, ApprovalDocItem } from "./approval-dashboard/types";
import { fetchHybridApprovalDocs } from "./approval-dashboard/fetchApprovalData";
import { filterSecuredDocs, computeApprovalCategories } from "./approval-dashboard/filterUtils";
import { createApprovalDocAction, reserveApprovalDocAction, processApprovalDocAction, type ApprovalFormData } from "./approval-dashboard/approvalActions";

export type { ApprovalCategory, ApprovalDocItem };

export function useApprovalDashboard() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const { isDemoMode } = useFeatureFlags();
  const [allDocs, setAllDocs] = useState<ApprovalDocItem[]>([]);
  const [demoDocs, setDemoDocs] = useState<ApprovalDocItem[]>(DEMO_APPROVAL_DOCS);
  const [loading, setLoading] = useState(true);
  const searchParams = useSearchParams();
  const router = useLocalizedRouter();

  const [activeCategory, setActiveCategory] = useState<ApprovalCategory>(
    (searchParams?.get("tab") as ApprovalCategory) || "pending"
  );
  
  const currentMonthStr = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const targetMonth = searchParams?.get("month") || currentMonthStr;

  const handleTargetMonthChange = useCallback((month: string) => {
    router.push(`/approval?tab=${activeCategory}&month=${month}`);
  }, [router, activeCategory]);

  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<ApprovalDocItem | null>(null);
  const [comment, setComment] = useState("");

  const handleCategoryChange = useCallback((cat: ApprovalCategory) => {
    setActiveCategory(cat);
    router.push(`/approval?tab=${cat}&month=${targetMonth}`);
  }, [router, targetMonth]);

  const loadAll = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    try {
      const combined = await fetchHybridApprovalDocs(
        appUser.company_code,
        targetMonth,
        apiFetch,
        () => toast.info(t('대기 문서가 1000건을 넘어 일부만 표시합니다')),
        { userUid: appUser.member_id || undefined, userName: appUser.user_name }
      );
      const securedDocs = filterSecuredDocs(combined, appUser);
      setAllDocs(securedDocs);
    } catch (e) {
      console.error(e);
      toast.error("결재 데이터 로드에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appUser, targetMonth, apiFetch, t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 결재 서류 작성 제출
  const handleCreateDocument = async (formData: ApprovalFormData, approvalLine: ApprovalStep[]) => {
    const success = await createApprovalDocAction(formData, approvalLine, appUser);
    if (success) loadAll();
  };

  // 결재 예약
  const handleReserveDocument = async (id: string) => {
    const success = await reserveApprovalDocAction(id, allDocs, appUser);
    if (success) loadAll();
  };

  // 결재 처리 (승인 / 반려)
  const handleProcessDocument = async (id: string, action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => {
    const success = await processApprovalDocAction(id, action, comment, allDocs, appUser, signatureDataUrl);
    if (success) {
      if (id.startsWith('demo-') || demoDocs.some(d => d.id === id)) {
        setDemoDocs(prev => prev.map(doc => {
          if (doc.id === id) {
            const updatedLine = doc.approval_line ? [...doc.approval_line] : [];
            const stepIdx = doc.current_step_index || 0;
            if (updatedLine[stepIdx]) {
              updatedLine[stepIdx] = {
                ...updatedLine[stepIdx],
                status: action,
                stamp_url: signatureDataUrl || (appUser as any)?.stamp_url
              };
            }
            return {
              ...doc,
              status: action,
              approval_line: updatedLine
            };
          }
          return doc;
        }));
      }
      setSelectedDoc(null);
      setComment("");
      loadAll();
    }
  };

  const { getFilteredList, counts } = computeApprovalCategories(allDocs, appUser);

  const getFilteredDemoDocs = (cat: ApprovalCategory) => {
    if (!isDemoMode) return [];
    switch (cat) {
      case "pending":
        return demoDocs.filter(d => d.status === "PENDING");
      case "processed":
      case "my_completed":
        return demoDocs.filter(d => d.status === "APPROVED");
      case "my_rejected":
        return demoDocs.filter(d => d.status === "REJECTED");
      case "all_docs":
        return demoDocs;
      default:
        return demoDocs;
    }
  };

  return {
    loading,
    activeCategory,
    setActiveCategory: handleCategoryChange,
    targetMonth,
    setTargetMonth: handleTargetMonthChange,
    showFormModal,
    setShowFormModal,
    selectedDoc,
    setSelectedDoc,
    comment,
    setComment,
    filteredDocs: isDemoMode
      ? [...getFilteredDemoDocs(activeCategory), ...getFilteredList(activeCategory)]
      : getFilteredList(activeCategory),
    counts: {
      pending: counts.pending + (isDemoMode ? demoDocs.filter(d => d.status === "PENDING").length : 0),
      processed: counts.processed + (isDemoMode ? demoDocs.filter(d => d.status === "APPROVED").length : 0),
      my_progress: counts.my_progress + (isDemoMode ? demoDocs.filter(d => d.status === "PENDING").length : 0),
      all_docs: counts.all_docs + (isDemoMode ? demoDocs.length : 0)
    },

    handleCreateDocument,
    handleProcessDocument,
    handleReserveDocument,
    loadAll
  };
}
