"use client";

import React, { useState } from "react";
import { X, PackageCheck, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface PostReceiptReturnFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    order_id?: string;
    item_id: string;
    qty: number;
    warehouse_id: string;
    reason?: string;
  }) => Promise<boolean>;
}

export default function PostReceiptReturnForm({ isOpen, onClose, onSubmit }: PostReceiptReturnFormProps) {
  const { t } = useLanguage();
  const [orderId, setOrderId] = useState("");
  const [itemId, setItemId] = useState("");
  const [qty, setQty] = useState<number | "">("");
  const [warehouseId, setWarehouseId] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!itemId.trim()) {
      setErrorMsg(t("품목 ID를 입력해주세요."));
      return;
    }
    if (!warehouseId.trim()) {
      setErrorMsg(t("창고 ID를 입력해주세요."));
      return;
    }
    const numQty = Number(qty);
    if (!numQty || numQty <= 0 || !Number.isInteger(numQty)) {
      setErrorMsg(t("반품 수량은 1 이상의 정수여야 합니다."));
      return;
    }

    setSubmitting(true);
    const success = await onSubmit({
      order_id: orderId.trim() || undefined,
      item_id: itemId.trim(),
      qty: numQty,
      warehouse_id: warehouseId.trim(),
      reason: reason.trim() || undefined,
    });
    setSubmitting(false);

    if (success) {
      setOrderId("");
      setItemId("");
      setQty("");
      setWarehouseId("");
      setReason("");
      onClose();
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-md p-6 relative overflow-hidden">
        <button
          onClick={onClose}
          type="button"
          className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
        >
          <X className="w-5 h-5 text-slate-400" />
        </button>

        <div className="flex items-center space-x-3 mb-6">
          <PackageCheck className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t("입고 후 반품 등록")}</h3>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl flex items-center space-x-2 text-rose-600 dark:text-rose-400 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t("연계 발주서 ID (선택)")}
            </label>
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="PO-..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t("품목 ID")} *
            </label>
            <input
              type="text"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              required
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {t("반품 수량")} *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={qty}
                onChange={(e) => setQty(e.target.value ? parseInt(e.target.value, 10) : "")}
                required
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {t("창고 ID")} *
              </label>
              <input
                type="text"
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t("반품 사유")}
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 dark:text-white"
            />
          </div>

          <div className="flex space-x-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 rounded-xl font-semibold transition-colors text-sm"
            >
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors text-sm shadow-md shadow-indigo-600/10 disabled:opacity-50"
            >
              {submitting ? t("처리 중...") : t("반품 등록 및 재고 차감")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
