"use client";

import React, { useState, useEffect } from "react";
import { X, Calculator } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import type { RfqRecord } from "./useRfqs";
import type { SubmitQuoteInput } from "@/lib/purchase/rfq.schema";

interface QuoteEntryModalProps {
  isOpen: boolean;
  rfq: RfqRecord | null;
  existingQuotes: any[];
  onClose: () => void;
  onSubmit: (rfqId: string, payload: SubmitQuoteInput) => Promise<boolean>;
}

export default function QuoteEntryModal({
  isOpen,
  rfq,
  existingQuotes,
  onClose,
  onSubmit,
}: QuoteEntryModalProps) {
  const { t, formatCurrency } = useLanguage();
  const [vendorId, setVendorId] = useState("");
  const [lines, setLines] = useState<Record<string, { unit_price: number; lead_time_days?: number; moq?: number }>>({});
  const [validUntil, setValidUntil] = useState("");
  const [memo, setMemo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (rfq && rfq.vendors.length > 0) {
      const firstVendor = rfq.vendors[0].vendor_id;
      setVendorId(firstVendor);
    }
  }, [rfq, isOpen]);

  useEffect(() => {
    if (!rfq || !vendorId) return;
    const existing = existingQuotes.find((q) => q.vendor_id === vendorId);
    const initialLines: Record<string, { unit_price: number; lead_time_days?: number; moq?: number }> = {};

    for (const item of rfq.items || []) {
      const qLine = existing?.lines?.find((l: any) => l.item_id === item.item_id);
      initialLines[item.item_id] = {
        unit_price: qLine?.unit_price || 0,
        lead_time_days: qLine?.lead_time_days || 0,
        moq: qLine?.moq || 1,
      };
    }
    setLines(initialLines);
    setValidUntil(existing?.valid_until || "");
    setMemo(existing?.memo || "");
  }, [rfq, vendorId, existingQuotes]);

  if (!isOpen || !rfq) return null;

  const handlePriceChange = (itemId: string, field: "unit_price" | "lead_time_days" | "moq", val: number) => {
    setLines((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], [field]: Math.max(0, Math.floor(val)) },
    }));
  };

  const calculateTotal = () => {
    let sum = 0;
    for (const item of rfq.items || []) {
      const p = lines[item.item_id]?.unit_price || 0;
      const q = item.quantity || 1;
      sum += p * q;
    }
    return sum;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorId) {
      toast.error(t("거래처를 선택하세요."));
      return;
    }

    const quoteLines = (rfq.items || []).map((it) => ({
      item_id: it.item_id,
      unit_price: lines[it.item_id]?.unit_price || 0,
      lead_time_days: lines[it.item_id]?.lead_time_days || undefined,
      moq: lines[it.item_id]?.moq || undefined,
    }));

    const invalid = quoteLines.some((l) => l.unit_price <= 0);
    if (invalid) {
      toast.error(t("모든 품목의 단가를 0보다 큰 값으로 입력하세요."));
      return;
    }

    const payload: SubmitQuoteInput = {
      vendor_id: vendorId,
      lines: quoteLines,
      valid_until: validUntil || undefined,
      memo: memo.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const ok = await onSubmit(rfq.id, payload);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-neutral-200 dark:border-neutral-800 shadow-xl">
          <div className="flex justify-between items-center mb-5 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="font-bold text-lg text-neutral-800 dark:text-neutral-100">{t("거래처별 견적 입력")}</h3>
            <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("견적 거래처")}</label>
                <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800 text-sm">
                  {rfq.vendors.map((v) => (
                    <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name || v.vendor_id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("견적 유효기간 (선택)")}</label>
                <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <span className="font-bold text-neutral-700 dark:text-neutral-300">{t("품목별 견적 단가 및 조건")}</span>
                <span className="text-blue-600 font-bold flex items-center gap-1">
                  <Calculator className="w-3.5 h-3.5" />{t("견적 합계:")} {formatCurrency(calculateTotal())}
                </span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {rfq.items.map((it) => (
                  <div key={it.item_id} className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-neutral-800 dark:text-neutral-200">{it.item_name || it.item_id}</span>
                      <span className="text-neutral-500 ml-2">({it.spec || "-"}) / {it.quantity}{t("개")}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input type="number" min={1} required value={lines[it.item_id]?.unit_price || ""} onChange={(e) => handlePriceChange(it.item_id, "unit_price", Number(e.target.value))} placeholder={t("단가(원)")} className="w-28 py-1.5 px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-right font-medium" />
                      <input type="number" min={0} value={lines[it.item_id]?.lead_time_days || ""} onChange={(e) => handlePriceChange(it.item_id, "lead_time_days", Number(e.target.value))} placeholder={t("납기(일)")} className="w-20 py-1.5 px-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-right" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("비고 / 견적 메모")}</label>
              <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("특이사항 및 납품 조건 입력")} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <button type="button" onClick={onClose} disabled={submitting} className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800">
                {t("취소")}
              </button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t("저장 중...") : t("견적 저장")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
