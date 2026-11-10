"use client";

import React from "react";
import { Client, POItem, ApprovalStep } from "@/hooks/usePurchaseOrders";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CreditRiskAlarmBanner } from "@/components/finance/CreditRiskAlarmBanner";
import { usePurchaseOrderFormLogic } from "./purchase-order/usePurchaseOrderFormLogic";
import { POApprovalLineSection } from "./purchase-order/POApprovalLineSection";
import { POItemsTable } from "./purchase-order/POItemsTable";

interface PurchaseOrderFormProps {
  suppliers: Client[];
  onCreate?: (
    supplierId: string,
    requestDate: string,
    memo: string,
    items: POItem[],
    approvalLine: ApprovalStep[]
  ) => Promise<boolean>;
  onClose: () => void;
}

export default function PurchaseOrderForm({
  suppliers,
  onCreate,
  onClose,
}: PurchaseOrderFormProps) {
  const { t, formatCurrency, lang } = useLanguage();
  const {
    appUser,
    selectedSupplierId,
    setSelectedSupplierId,
    requestDate,
    setRequestDate,
    memo,
    setMemo,
    items,
    setItems,
    submitting,
    availableStaff,
    selectedApproverIds,
    totalAmount,
    creditRiskResult,
    availableSuppliers,
    errorMessage,
    successMessage,
    handleItemChange,
    handleApproverSelect,
    handleRemoveApprover,
    handleSubmit,
  } = usePurchaseOrderFormLogic({ suppliers, onCreate, onClose });

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 mb-8 shadow-sm flex flex-col gap-5 animate-in slide-in-from-top-4 duration-200"
    >
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg text-neutral-800 dark:text-white">
          {t("구매 발주 기안서 작성")}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {creditRiskResult?.alarmPayload && (
        <CreditRiskAlarmBanner
          lang={lang}
          alarm={creditRiskResult.alarmPayload}
        />
      )}

      {errorMessage && (
        <div id="po-form-error" className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold">
          {errorMessage}
        </div>
      )}
      {successMessage && (
        <div id="po-form-success" className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 rounded-xl text-xs font-bold">
          {successMessage}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="purchaseorderform-select-1" className="block text-xs font-semibold text-neutral-500 mb-1">
            {t("납품 공급처 (Supplier)")}
          </label>
          <select id="purchaseorderform-select-1"
            required
            value={selectedSupplierId}
            disabled={submitting}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          >
            <option value="">{t("공급처를 선택하세요")}</option>
            {availableSuppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.client_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="purchaseorderform-input-2" className="block text-xs font-semibold text-neutral-500 mb-1">
            {t("발주 요구 기한")}
          </label>
          <input id="purchaseorderform-input-2"
            type="date"
            required
            value={requestDate}
            disabled={submitting}
            onChange={(e) => setRequestDate(e.target.value)}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          />
        </div>
      </div>

      <POApprovalLineSection
        availableStaff={availableStaff}
        selectedApproverIds={selectedApproverIds}
        branch={appUser?.branch ?? undefined}
        onSelectApprover={handleApproverSelect}
        onRemoveApprover={handleRemoveApprover}
      />

      <POItemsTable
        items={items}
        submitting={submitting}
        onItemChange={handleItemChange}
        onAddItem={() =>
          setItems([
            ...items,
            { item_name: "", sku_code: "", qty: 1, unit_price: 0 },
          ])
        }
        onRemoveItem={(idx) => setItems(items.filter((_, i) => i !== idx))}
      />

      <input
        type="text"
        disabled={submitting}
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder={t("기안 의견 및 비고")}
        className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
      />

      <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div>
          <span className="text-xs text-neutral-400 block">
            {t("총 예상 구매 예산")}
          </span>
          <span className="text-xl font-black text-blue-600 dark:text-blue-400 font-mono">
            {formatCurrency(totalAmount)}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-3 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold"
          >
            {t("취소")}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-md"
          >
            {submitting ? "기안서 상신 중..." : "발주 기안서 결재 상신"}
          </button>
        </div>
      </div>
    </form>
  );
}
