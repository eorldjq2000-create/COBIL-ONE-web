"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { ApprovalStep } from "./usePurchaseOrders";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useSearchParams } from "next/navigation";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { DEMO_APPROVAL_DOCS } from "@/lib/demoData";
import { ApprovalCategory, ApprovalDocItem } from "./approval-dashboard/types";
import { fetchHybridApprovalDocs } from "./approval-dashboard/fetchApprovalData";
import { filterSecuredDocs, computeApprovalCategories } from "./approval-dashboard/filterUtils";
import { createApprovalDocAction, reserveApprovalDocAction, processApprovalDocAction, type ApprovalFormData } from "./approval-dashboard/approvalActions";

export type { ApprovalCategory, ApprovalDocItem };

export function useApprovalDashboard() {
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [allDocs, setAllDocs] = useState<ApprovalDocItem[]>([]);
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
      const combined = await fetchHybridApprovalDocs(appUser.company_code, targetMonth);
      const securedDocs = filterSecuredDocs(combined, appUser);
      setAllDocs(securedDocs);
    } catch (e) {
      console.error(e);
      toast.error("결재 데이터 로드에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appUser, targetMonth]);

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
      setSelectedDoc(null);
      setComment("");
      loadAll();
    }
  };

  const { getFilteredList, counts } = computeApprovalCategories(allDocs, appUser);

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
      ? [...DEMO_APPROVAL_DOCS, ...getFilteredList(activeCategory)]
      : getFilteredList(activeCategory),
    counts,

    handleCreateDocument,
    handleProcessDocument,
    handleReserveDocument,
    loadAll
  };
}
