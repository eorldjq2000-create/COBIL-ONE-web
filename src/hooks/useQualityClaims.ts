"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";

export interface QualityClaim {
  id: string;
  claim_no?: string;
  order_number: string;
  item_name: string;
  defect_qty: number;
  defect_description?: string;
  reason: string;
  status: "UNDER_REVIEW" | "RESOLVED" | string;
  rawStatus?: string;
  created_at: string;
}

export function useQualityClaims() {
  const { appUser } = useAuth();
  const [claims, setClaims] = useState<QualityClaim[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchClaims = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await v2List<any>("quality-claims", { limit: 100 }, { companyId: cc });
      const rows = res.rows || [];
      const mapped: QualityClaim[] = rows.map((r: any) => ({
        id: r.id,
        claim_no: r.claim_no,
        order_number: r.source_doc_id || r.source_doc_type || "PO-2026-001",
        item_name: r.defect_description || "품질 결함 자재",
        defect_qty: 1,
        defect_description: r.defect_description,
        reason: r.defect_description || "",
        status: r.status === "RESOLVED" || r.status === "CLOSED" ? "RESOLVED" : "UNDER_REVIEW",
        rawStatus: r.status,
        created_at: r.created_at || new Date().toISOString(),
      }));
      setClaims(mapped);
    } catch (err: any) {
      console.error("클레임 로드 실패:", err);
      toast.error(err.message || "품질 클레임 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchClaims();
  }, [fetchClaims]);

  const handleSubmitClaim = async (claimData: {
    order_number: string;
    item_name: string;
    defect_qty: number;
    reason: string;
    party_id?: string;
  }) => {
    const cc = appUser?.company_code || "COBIL-DEMO";
    try {
      const claimNo = claimData.order_number
        ? `${claimData.order_number}-${Date.now().toString(36).toUpperCase()}`
        : `CLM-${Date.now().toString(36).toUpperCase()}`;

      const defectDescription = `${claimData.item_name}: ${claimData.reason} (${claimData.defect_qty}개)`;
      const partyId =
        claimData.party_id ||
        (appUser as any)?.party_id ||
        "00000000-0000-4000-8000-000000000001";

      await v2Mutate(
        "/api/v2/r/quality-claims",
        {
          method: "POST",
          body: JSON.stringify({
            claim_no: claimNo,
            claim_type: "CUSTOMER",
            party_id: partyId,
            defect_description: defectDescription,
          }),
          companyId: cc,
        }
      );

      toast.success("품질 결함 클레임이 상신 접수되었습니다.");
      await fetchClaims();
      return true;
    } catch (err: any) {
      console.error("클레임 제출 오류:", err);
      toast.error(err.message || "서버 통신 중 오류가 발생했습니다.");
      return false;
    }
  };

  const handleResolveClaim = async (claimId: string) => {
    const cc = appUser?.company_code || "COBIL-DEMO";
    try {
      const claim = claims.find((c) => c.id === claimId);
      let currentStatus = claim?.rawStatus || "RECEIVED";

      if (currentStatus === "RECEIVED") {
        await v2Mutate(`/api/v2/r/quality-claims/${claimId}/transition`, {
          method: "POST",
          body: JSON.stringify({ from: "RECEIVED", to: "INVESTIGATING" }),
          companyId: cc,
        });
        currentStatus = "INVESTIGATING";
      }
      if (currentStatus === "INVESTIGATING") {
        await v2Mutate(`/api/v2/r/quality-claims/${claimId}/transition`, {
          method: "POST",
          body: JSON.stringify({ from: "INVESTIGATING", to: "ACCEPTED" }),
          companyId: cc,
        });
        currentStatus = "ACCEPTED";
      }
      if (currentStatus === "ACCEPTED" || currentStatus === "REJECTED") {
        await v2Mutate(`/api/v2/r/quality-claims/${claimId}/transition`, {
          method: "POST",
          body: JSON.stringify({ from: currentStatus, to: "RESOLVED" }),
          companyId: cc,
        });
      }

      toast.success("본 품질 클레임이 성공적으로 해결 종결되었습니다.");
      await fetchClaims();
      return true;
    } catch (err: any) {
      console.error("클레임 해결 처리 오류:", err);
      toast.error(err.message || "해결 처리에 실패했습니다.");
      return false;
    }
  };

  return {
    claims,
    loading,
    refresh: fetchClaims,
    handleSubmitClaim,
    handleResolveClaim,
  };
}
