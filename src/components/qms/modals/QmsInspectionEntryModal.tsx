"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Send } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { v2List } from "@/lib/v2/client";
import { useInspectionEntry } from "@/hooks/qms/useInspectionEntry";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { QmsInspectionEntryTable } from "./QmsInspectionEntryTable";
import { QmsInspectionEntryResult } from "./QmsInspectionEntryResult";
import ModalPortal from "@/components/common/ModalPortal";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { toast } from "sonner";

interface QmsInspectionEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  inspection: Record<string, unknown> | null;
  onCompleted?: () => void;
  onRequestConcession?: (inspId: string) => void;
}

export function QmsInspectionEntryModal({
  isOpen,
  onClose,
  inspection,
  onCompleted,
  onRequestConcession,
}: QmsInspectionEntryModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const tRef = useRef(t);
  tRef.current = t;
  const confirm = useConfirm();
  const [spec, setSpec] = useState<QmsSpec | null>(null);
  const [specLoading, setSpecLoading] = useState(false);
  const [specError, setSpecError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<Record<string, unknown> | null>(null);

  const itemData = (inspection?.item as Record<string, unknown>) || {};
  const itemKey = String(itemData.sku_code || itemData.item_id || inspection?.item_code || inspection?.quality_spec_id || inspection?.id || "");
  const rawLot = inspection?.lot_size ?? inspection?.lotSize ?? (inspection?.lot as Record<string, unknown>)?.lot_size;
  const lotSize = rawLot !== undefined && rawLot !== null && rawLot !== "" ? Number(rawLot) : 0;
  const inspectionId = String(inspection?.id || "");
  const companyId = appUser?.company_code || (appUser as any)?.companyId;

  useEffect(() => {
    if (!isOpen || !itemKey) return;
    setSpecLoading(true);
    setSpecError(null);
    setCompletedResult(null);

    v2List<any>('quality-specs', {}, { companyId })
      .then((data) => {
        const rows = data.rows || [];
        const found = (inspection?.quality_spec_id
          ? rows.find((r: any) => r.id === inspection.quality_spec_id) || rows[0]
          : rows[0]) as QmsSpec || null;
        if (!found) {
          setSpecError(tRef.current("등록된 활성 검사 기준서가 없습니다. 기준서 관리 탭에서 먼저 기준서를 등록해 주세요."));
        }
        setSpec(found);
      })
      .catch(() => setSpecError(tRef.current("기준서 조회 중 오류가 발생했습니다.")))
      .finally(() => setSpecLoading(false));
  }, [isOpen, itemKey, companyId, inspection?.quality_spec_id]);

  const { samples, notes, setNotes, initSamples, updateCell, preview, submitting, executeInspection } =
    useInspectionEntry(inspectionId, spec, lotSize, onCompleted);

  useEffect(() => {
    if (spec) initSamples();
  }, [spec, initSamples]);

  if (!isOpen || !inspection) return null;

  const handlePasteExcel = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData("text");
    if (!text || !spec) return;
    const lines = text.trim().split(/\r?\n/);
    lines.forEach((line, rIdx) => {
      if (rIdx >= samples.length) return;
      const values = line.split("\t");
      values.forEach((val, cIdx) => {
        if (cIdx >= spec.items.length) return;
        const it = spec.items[cIdx];
        const trimmed = val.trim();
        updateCell(rIdx, it.item_no, it.type === "NUMERIC" ? (trimmed ? Number(trimmed) : "") : trimmed.toUpperCase());
      });
    });
  };

  const handleConfirmSubmit = async () => {
    if (!(await confirm({ message: t("검사 판정을 전송하시겠습니까? 결과는 영구 보존되며 원본 수정이 불가능합니다.") }))) return;
    try {
      const res = await executeInspection();
      setCompletedResult(res);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("판정 전송 실패"));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="flex justify-between items-center px-6 py-4 border-b border-neutral-100 dark:border-neutral-700">
          <div>
            <h3 className="font-bold text-base text-neutral-800 dark:text-neutral-100">
              {t("품질 검사 실행 및 판정")} · {String(itemData.item_name || itemKey)}
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5 font-mono">
              LOT: {String((inspection.lot as Record<string, unknown>)?.lot_number || "-")} · {lotSize}{t("개")}
              {spec && ` · v${spec.version} (${spec.aql_level} / ${spec.aql_value}%)`}
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {specLoading && <p className="text-center py-8 text-neutral-500">{t("검사 기준서 조회 중...")}</p>}
          {specError && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-700 dark:text-amber-300 space-y-2">
              <p className="font-semibold">{specError}</p>
            </div>
          )}

          {lotSize <= 0 && (
            <div data-testid="qms-lot-size-missing" className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-700 dark:text-amber-300">
              {t("LOT 수량이 입력되지 않았습니다. 입고/생산 LOT 수량을 먼저 입력해야 검사를 진행할 수 있습니다.")}
            </div>
          )}
          {spec && !completedResult && (
            <>
              <div className="flex justify-between items-center">
                <span className="text-neutral-500 font-semibold">
                  {t("권장 시료 수")}: <strong className="text-indigo-600 dark:text-indigo-400 font-mono">{samples.length}{t("개")}</strong>
                </span>
                <textarea
                  onPaste={handlePasteExcel}
                  placeholder={t("📋 여기에 엑셀 데이터 붙여넣기")}
                  rows={1}
                  className="w-48 text-[11px] px-2 py-1 border border-neutral-300 dark:border-neutral-600 rounded bg-neutral-50 dark:bg-neutral-700 resize-none"
                />
              </div>

              <QmsInspectionEntryTable spec={spec} samples={samples} updateCell={updateCell} />

              {preview && (
                <div className="p-3 bg-neutral-50 dark:bg-neutral-900/60 rounded-xl flex justify-between items-center font-semibold">
                  <div>
                    {t("실시간 판정 요약")}: {t("불량 시료")} {preview.defect_count} / {t("허용")} {preview.accept_number}
                  </div>
                  <span className={`px-2 py-1 rounded text-xs ${preview.judgment === "PASS" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                    {preview.judgment === "PASS" ? t("합격 (PASS)") : t("불합격 (FAIL)")}
                  </span>
                </div>
              )}

              <input
                type="text"
                placeholder={t("검사 비고/특이사항 입력 (선택)")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg dark:bg-neutral-700"
              />
            </>
          )}

          {completedResult && (
            <QmsInspectionEntryResult completedResult={completedResult} inspectionId={inspectionId} onRequestConcession={onRequestConcession} />
          )}
        </div>

        <div className="px-6 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 rounded-lg text-xs font-semibold">
            {completedResult ? t("닫기") : t("취소")}
          </button>
          {spec && !completedResult && (
            <button
              onClick={handleConfirmSubmit}
              disabled={submitting || lotSize <= 0}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? t("판정 처리 중...") : lotSize <= 0 ? t("선택하세요") : t("판정 확정 및 전송")}
            </button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
