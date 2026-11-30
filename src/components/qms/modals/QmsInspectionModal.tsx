"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { useV2SelectOptions } from "./useQmsModalOptions";

interface QmsInspectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  inspForm: {
    inspection_type: string;
    item_code: string;
    item_name: string;
    quality_spec_id?: string;
    source_id?: string;
    lot_number: string;
    lot_size: number | string;
    sample_size: number;
    defect_count: number;
    notes: string;
  };
  setInspForm: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: (e: React.FormEvent) => void;
}

export function QmsInspectionModal({
  isOpen,
  onClose,
  inspForm,
  setInspForm,
  onSubmit,
}: QmsInspectionModalProps) {
  const { t } = useLanguage();
  const specs = useV2SelectOptions(isOpen, "/api/v2/r/quality-specs?limit=100");
  const receipts = useV2SelectOptions(isOpen, "/api/v2/r/goods-receipts?limit=100");
  const prodOrders = useV2SelectOptions(isOpen, "/api/v2/r/production-orders?limit=100");
  const sources = inspForm.inspection_type === "IN_PROCESS" ? prodOrders : receipts;

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-neutral-200 dark:border-neutral-700 space-y-4">
        <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-700">
          <h3 className="font-bold text-base text-neutral-800 dark:text-neutral-100">
            {t("신규 품질 검사 및 ISO AQL 자동 판정")}
          </h3>
          <button onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("검사 구분")}
            </label>
            <select
              value={inspForm.inspection_type}
              onChange={(e) => setInspForm((prev: any) => ({ ...prev, inspection_type: e.target.value }))}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
            >
              <option value="INCOMING">{t("수입검사 (IQC)")}</option>
              <option value="IN_PROCESS">{t("공정검사 (IPQC)")}</option>
              <option value="FINAL_OUTGOING">{t("출하검사 (OQC)")}</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">{t("기준서 선택 *")}</label>
              <select
                required
                value={inspForm.quality_spec_id || ""}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, quality_spec_id: e.target.value }))}
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              >
                <option value="">{specs.length ? t("기준서 선택") : t("등록된 기준서 없음")}</option>
                {specs.map((s) => <option key={s.id} value={s.id}>{s.code || (s.revision ? `Rev ${s.revision}` : s.id.slice(0, 8))}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">{t("출처 대상 *")}</label>
              <select
                required
                value={inspForm.source_id || ""}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, source_id: e.target.value }))}
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              >
                <option value="">{sources.length ? t("출처 선택") : t("대상 문서 없음")}</option>
                {sources.map((s) => <option key={s.id} value={s.id}>{s.document_no || s.order_no || s.code || s.id.slice(0, 8)}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("품목 코드 *")}
              </label>
              <input
                type="text"
                required
                value={inspForm.item_code}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, item_code: e.target.value }))}
                placeholder="MAT-001"
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("LOT 번호")}
              </label>
              <input
                type="text"
                value={inspForm.lot_number}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, lot_number: e.target.value }))}
                placeholder="LOT-2026-001"
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("수량")}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={inspForm.lot_size}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, lot_size: e.target.value }))}
                placeholder="100"
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
              />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
                {t("시료 채취 수량 (Sample Size)")}
              </label>
              <input
                type="number"
                min="1"
                value={inspForm.sample_size}
                onChange={(e) => setInspForm((prev: any) => ({ ...prev, sample_size: Number(e.target.value) }))}
                className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("발견 불량 수량")}
            </label>
            <input
              type="number"
              min="0"
              value={inspForm.defect_count}
              onChange={(e) => setInspForm((prev: any) => ({ ...prev, defect_count: Number(e.target.value) }))}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700 font-mono"
            />
          </div>
          <div>
            <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">
              {t("검사 특이사항 / 측정치 메모")}
            </label>
            <textarea
              value={inspForm.notes}
              onChange={(e) => setInspForm((prev: any) => ({ ...prev, notes: e.target.value }))}
              rows={2}
              className="w-full p-2 border rounded-lg dark:bg-neutral-900 dark:border-neutral-700"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={!inspForm.quality_spec_id?.trim() || !inspForm.source_id?.trim()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg shadow-sm disabled:opacity-50"
            >
              {!inspForm.quality_spec_id?.trim() || !inspForm.source_id?.trim() ? t("선택하세요") : t("검사 등록 및 판정")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
