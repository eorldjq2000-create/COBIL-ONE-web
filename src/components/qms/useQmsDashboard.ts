"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { v2Mutate } from "@/lib/v2/client";
import { useQmsData } from "./useQmsData";

/** QMS 대시보드 데이터 로드와 검사·NCR·LOT 보류·처분·기준서 저장 액션. 상태 변경은 v2 자원 API를 거친다. */
export function useQmsDashboard(callbacks: { onSpecSaved: () => void }) {
  const { t } = useLanguage();
  const [showInspModal, setShowInspModal] = useState(false);
  const [showNcrModal, setShowNcrModal] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const { inspections, ncrs, holds, loading, error, holdsError, fetchQmsData } = useQmsData();

  const [inspForm, setInspForm] = useState({
    inspection_type: "INCOMING",
    item_code: "",
    item_name: "",
    quality_spec_id: "",
    source_id: "",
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
    if (!inspForm.quality_spec_id?.trim() || !inspForm.source_id?.trim()) {
      toast.error(t("검사 기준서와 출처 대상을 선택하세요."));
      return;
    }
    try {
      await v2Mutate('/api/v2/r/quality-inspections', {
        method: 'POST',
        body: JSON.stringify({
          quality_spec_id: inspForm.quality_spec_id.trim(),
          source_type: inspForm.inspection_type || 'INCOMING',
          source_id: inspForm.source_id.trim(),
          lot_id: null,
        }),
      });
      toast.success(t("품질 검사가 등록 및 판정되었습니다."));
      setShowInspModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err?.message || t("검사 등록 실패"));
    }
  };

  const handleCreateNcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ncrForm.title || !ncrForm.item_code) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      await v2Mutate('/api/v2/r/nonconformances', {
        method: 'POST',
        body: JSON.stringify({
          description: `${ncrForm.title}${ncrForm.defect_description ? `: ${ncrForm.defect_description}` : ''}`,
        }),
      });
      toast.success(t("부적합 보고서(NCR)가 발행되었습니다."));
      setShowNcrModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err?.message || t("NCR 발행 실패"));
    }
  };

  const handleHoldLot = async (e: React.FormEvent) => {
    e.preventDefault();
    const lotId = holdForm.lot_id?.trim();
    if (!lotId) {
      toast.error(t("격리할 LOT를 선택하세요."));
      return;
    }
    try {
      await v2Mutate('/api/v2/r/quality-holds', {
        method: 'POST',
        body: JSON.stringify({
          lot_id: lotId,
          reason: holdForm.reason,
          placed_at: new Date().toISOString(),
        }),
      });
      toast.success(t("LOT가 안전하게 격리 보류(Hold) 처리되었습니다."));
      setShowHoldModal(false);
      fetchQmsData();
    } catch (err: any) {
      toast.error(err?.message || t("LOT 보류 처리 실패"));
    }
  };

  const handleReleaseHold = async (_lotId: string, holdId: string, rowVersion: number | string | undefined) => {
    try {
      await v2Mutate(`/api/v2/r/quality-holds/${holdId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          released_at: new Date().toISOString(),
          row_version: rowVersion,
        }),
      });
      toast.success(t("LOT 보류 상태가 정상 해제되었습니다."));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err?.message || t("보류 해제 실패"));
    }
  };

  const handleDisposition = async (ncrId: string, action: string) => {
    const currentNcr = ncrs.find((n) => n.id === ncrId);
    const from = currentNcr?.status || 'OPEN';
    const to = action.toUpperCase() === 'CLOSE' ? 'CLOSED' : 'INVESTIGATING';
    if (from === to) return;
    try {
      await v2Mutate(`/api/v2/r/nonconformances/${ncrId}/transition`, {
        method: 'POST',
        body: JSON.stringify({ from, to }),
      });
      toast.success(t("NCR 처분({action})이 안전하게 승인되었습니다.").replace("{action}", action));
      fetchQmsData();
    } catch (err: any) {
      toast.error(err?.message || t("처분 실패"));
    }
  };

  const handleSaveSpec = async (payload: Partial<QmsSpec> & { item_id?: string }) => {
    const itemId = payload.item_id?.trim() || (payload as any).item_key?.trim();
    if (!itemId) {
      toast.error(t("품목을 선택하세요."));
      return;
    }
    try {
      await v2Mutate('/api/v2/r/quality-specs', {
        method: 'POST',
        body: JSON.stringify({
          item_id: itemId,
          revision: (payload as any).revision || 'A',
          valid_from: new Date().toISOString().slice(0, 10),
          sampling_plan: {},
        }),
      });
      toast.success(t("기준서가 저장되었습니다."));
      callbacks.onSpecSaved();
    } catch (err: any) {
      toast.error(err?.message || t("기준서 저장 실패"));
      throw err;
    }
  };

  return {
    inspections, ncrs, holds, loading, error, holdsError, fetchQmsData,
    showScanner, setShowScanner, showInspModal, setShowInspModal, showNcrModal, setShowNcrModal, showHoldModal, setShowHoldModal,
    inspForm, setInspForm, ncrForm, setNcrForm, holdForm, setHoldForm,
    handleScanResult, handleCreateInspection, handleCreateNcr, handleHoldLot, handleReleaseHold, handleDisposition, handleSaveSpec,
  };
}
