"use client";

import React, { useState, useEffect } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMasterItems } from "@/hooks/useMasterItems";
import { kstDateStringAfterDays } from "@/lib/kst";
import { toast } from "sonner";
import { validateRequisitionForm } from "./requisition.logic";
import type { CreatePurchaseRequestInput } from "@/lib/purchase/purchaseRequest.schema";

interface RequisitionFormModalProps {
  isOpen: boolean;
  initialData?: CreatePurchaseRequestInput | null;
  onClose: () => void;
  onSubmit: (data: CreatePurchaseRequestInput) => Promise<boolean>;
}

export default function RequisitionFormModal({
  isOpen,
  initialData,
  onClose,
  onSubmit,
}: RequisitionFormModalProps) {
  const { t } = useLanguage();
  const { items: masterItems } = useMasterItems();

  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [neededBy, setNeededBy] = useState(() => kstDateStringAfterDays(7));
  const [items, setItems] = useState<Array<{ item_id: string; item_name?: string; spec?: string; quantity: number; est_price?: number }>>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialData) {
      setTitle(initialData.title || "");
      setReason(initialData.reason || "");
      setNeededBy(initialData.needed_by || kstDateStringAfterDays(7));
      setItems(initialData.items || []);
    } else {
      setTitle("");
      setReason("");
      setNeededBy(kstDateStringAfterDays(7));
      setItems([{ item_id: "", item_name: "", spec: "", quantity: 1, est_price: 0 }]);
    }
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  const handleAddItem = () => {
    setItems((prev) => [...prev, { item_id: "", item_name: "", spec: "", quantity: 1, est_price: 0 }]);
  };

  const handleRemoveItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleItemSelect = (idx: number, itemId: string) => {
    const selected = masterItems.find((m) => m.id === itemId);
    setItems((prev) => {
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        item_id: itemId,
        item_name: selected?.item_name || "",
        spec: selected?.sku_code || "",
        est_price: selected?.price || 0,
      };
      return next;
    });
  };

  const handleItemField = (idx: number, field: "quantity" | "est_price", val: number) => {
    setItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: title.trim(),
      reason: reason.trim() || undefined,
      needed_by: neededBy,
      items: items.map((it) => ({
        item_id: it.item_id.trim(),
        item_name: it.item_name?.trim() || undefined,
        spec: it.spec?.trim() || undefined,
        quantity: Math.floor(Number(it.quantity) || 0),
        est_price: typeof it.est_price === "number" ? Math.floor(it.est_price) : undefined,
      })),
    };

    const validated = validateRequisitionForm(payload);
    if (!validated.success || !validated.data) {
      const firstErr = Object.values(validated.errors || {})[0] || t("입력 정보를 확인하세요.");
      toast.error(firstErr);
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onSubmit(validated.data);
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
            <h3 className="font-bold text-lg text-neutral-800 dark:text-neutral-100">{t("구매요청서 작성")}</h3>
            <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("요청 제목")}</label>
              <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("예: 4분기 공용 모니터 구매 요청")} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("필요일자")}</label>
                <input type="date" required value={neededBy} onChange={(e) => setNeededBy(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("요청 사유")}</label>
                <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("사유 (선택)")} className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
            </div>

            <div className="pt-2">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t("요청 품목 목록")}</span>
                <button type="button" onClick={handleAddItem} className="flex items-center gap-1 text-xs text-blue-600 font-semibold px-2 py-1 bg-blue-50 dark:bg-blue-950/40 rounded-lg">
                  <Plus className="w-3.5 h-3.5" />{t("품목 추가")}
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {items.map((it, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-neutral-50 dark:bg-neutral-800/50 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs">
                    <select value={it.item_id} onChange={(e) => handleItemSelect(idx, e.target.value)} className="flex-1 py-1.5 px-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
                      <option value="">{t("품목 선택")}</option>
                      {masterItems.map((m) => (
                        <option key={m.id} value={m.id}>{m.item_name} ({m.sku_code || m.id})</option>
                      ))}
                    </select>
                    <input type="number" min={1} value={it.quantity} onChange={(e) => handleItemField(idx, "quantity", Number(e.target.value))} placeholder={t("수량")} className="w-16 py-1.5 px-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                    <input type="number" min={0} value={it.est_price ?? 0} onChange={(e) => handleItemField(idx, "est_price", Number(e.target.value))} placeholder={t("예상단가")} className="w-24 py-1.5 px-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
                    {items.length > 1 && (
                      <button type="button" onClick={() => handleRemoveItem(idx)} className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <button type="button" onClick={onClose} disabled={submitting} className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800">
                {t("취소")}
              </button>
              <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t("저장 중...") : t("요청서 저장")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
