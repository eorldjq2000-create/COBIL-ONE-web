"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { apiFetch } from "@/lib/apiClient";
import { useQmsData } from "./useQmsData";
import { buildDispositionRequest, buildInspectionRequest, buildReleaseHoldRequest } from "./qmsDashboardData";

/** QMS 대시보드 데이터 로드와 검사·NCR·LOT 보류·처분·기준서 저장 액션. 상태 변경은 모두 /api/qms 를 거친다. */
export function useQmsDashboard(callbacks: { onSpecSaved: () => void }) {
  const { t } = useLanguage();
  const [showInspModal, setShowInspModal] = useState(false);
  const [showNcrModal, setShowNcrModal] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const { inspections, ncrs, holds, loading, holdsError, fetchQmsData } = useQmsData();


  // 폼 상태
  const [inspForm, setInspForm] = useState({
    inspection_type: "INCOMING",
    item_code: "",
    item_name: "",
    lot_number: "",
    lot_size: "" as number | string,
    sample_size: 50,
    defect_count: 0,
    notes: "",
  });

  const [ncrForm, setNcrForm] = useState({
    title: "",
    source: "INCOMING_INSPECTION",
    item_code: "",
    item_name: "",
    lot_number: "",
    affected_qty: 1,
    defect_description: "",
  });

  const [holdForm, setHoldForm] = useState({
    lot_id: "",
    hold_qty: 1,
    reason: "품질 검사 불합격 긴급 격리",
  });



  const handleScanResult = (decodedText: string) => {
    toast.success(t("바코드 인식 완료: {code}").replace("{code}", decodedText));
    setShowScanner(false);
    setInspForm((prev) => ({ ...prev, lot_number: decodedText }));
    setNcrForm((prev) => ({ ...prev, lot_number: decodedText }));
    setHoldForm((prev) => ({ ...prev, lot_id: decodedText }));
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspForm.item_code) {
      toast.error(t("품목 코드를 입력하세요."));
      return;
    }
    try {
      const req = buildInspectionRequest(inspForm);
      const res = await apiFetch(req.url, {
        method: req.method,
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "검사 등록 실패");
      }
      toast.success(t("품질 검사가 등록 및 판정되었습니다."));
      setShowInspModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateNcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncrForm.title || !ncrForm.item_code) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      const res = await apiFetch("/api/qms/ncrs", {
        method: "POST",
        body: JSON.stringify({
          title: ncrForm.title,
          source: ncrForm.source,
          item: { matCode: ncrForm.item_code, itemName: ncrForm.item_name || ncrForm.item_code },
          lot: { lot_number: ncrForm.lot_number || "LOT-DEFAULT" },
          affected_qty: Number(ncrForm.affected_qty),
          defect_description: ncrForm.defect_description,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "NCR 발행 실패");
      }
      toast.success(t("부적합 보고서(NCR)가 발행되었습니다."));
      setShowNcrModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleHoldLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdForm.lot_id) {
      toast.error(t("격리할 LOT 번호를 입력하세요."));
      return;
    }
    try {
      const res = await apiFetch("/api/qms/lots/holds", {
        method: "POST",
        body: JSON.stringify({
          lot_id: holdForm.lot_id,
          hold_qty: Number(holdForm.hold_qty),
          reason: holdForm.reason,
          action: "HOLD",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "LOT 보류 처리 실패"));
      }
      toast.success(t("LOT가 안전하게 격리 보류(Hold) 처리되었습니다."));
      setShowHoldModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReleaseHold = async (lotId: string, holdId: string) => {
    try {
      const req = buildReleaseHoldRequest(lotId, holdId);
      const res = await apiFetch(req.url, {
        method: req.method,
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(res.status === 403 && data.error === '품질 권한이 없습니다.' ? t('품질 권한이 없습니다') : (data.error || "보류 해제 실패"));
      }
      toast.success(t("LOT 보류 상태가 정상 해제되었습니다."));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDisposition = async (ncrId: string, action: string) => {
    try {
      const req = buildDispositionRequest(ncrId, action, 1, "품질 관리자 현장 승인 처분");
      const res = await apiFetch(req.url, {
        method: req.method,
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "처분 실패");
      }
      toast.success(t("NCR 처분({action})이 안전하게 승인되었습니다.").replace("{action}", action));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSaveSpec = async (payload: Partial<QmsSpec>) => {
    const res = await apiFetch("/api/qms/specs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || t("기준서 저장 실패"));
      (err as { code?: string; active_spec_id?: string }).code = data.code;
      (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
      throw err;
    }
    toast.success(t("기준서가 저장되었습니다."));
    callbacks.onSpecSaved();
  };

  return {
    inspections, ncrs, holds, loading, holdsError, fetchQmsData,
    showScanner, setShowScanner, showInspModal, setShowInspModal, showNcrModal, setShowNcrModal, showHoldModal, setShowHoldModal,
    inspForm, setInspForm, ncrForm, setNcrForm, holdForm, setHoldForm,
    handleScanResult, handleCreateInspection, handleCreateNcr, handleHoldLot, handleReleaseHold, handleDisposition, handleSaveSpec,
  };
}
