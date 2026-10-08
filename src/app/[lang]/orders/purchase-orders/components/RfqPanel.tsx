"use client";

import React, { useState } from "react";
import { Plus, RefreshCw, FileSearch, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { useRfqs } from "./useRfqs";
import { useRequisitions } from "@/app/[lang]/orders/request/components/useRequisitions";
import RfqCreateModal from "./RfqCreateModal";
import QuoteEntryModal from "./QuoteEntryModal";
import RfqCompareTable from "./RfqCompareTable";

interface RfqPanelProps {
  onOrderCreated?: () => void;
}

export default function RfqPanel({ onOrderCreated }: RfqPanelProps) {
  const { t } = useLanguage();
  const {
    rfqs,
    loading,
    selectedRfqId,
    setSelectedRfqId,
    detail,
    detailLoading,
    refresh,
    createRfq,
    submitQuote,
    awardRfq,
  } = useRfqs();

  const { requisitions } = useRequisitions();
  const approvedPrs = requisitions.filter(
    (pr) => (pr.effective_status || pr.status || "").toUpperCase() === "APPROVED"
  );

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);

  const activeRfq = rfqs.find((r) => r.id === selectedRfqId) || (rfqs.length > 0 ? rfqs[0] : null);
  const currentId = activeRfq?.id || null;

  const handleAward = async (vendorId: string, expectedDate: string, reason?: string) => {
    if (!currentId) return false;
    const poId = await awardRfq(currentId, {
      vendor_id: vendorId,
      expected_date: expectedDate,
      reason,
    });
    if (poId) {
      toast.success(`${t("발주서가 생성되었습니다. PO 번호:")} ${poId}`);
      if (onOrderCreated) {
        onOrderCreated();
      }
      return true;
    }
    return false;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div>
          <h2 className="text-xl font-extrabold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            <FileSearch className="w-6 h-6 text-blue-600" />
            {t("RFQ · 견적 비교 및 낙찰")}
          </h2>
          <p className="text-neutral-500 text-xs mt-1">
            {t("승인된 구매요청서를 바탕으로 복수 거래처 견적을 요청하고 최저가를 비교하여 발주합니다.")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => refresh()} className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 text-neutral-600">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setCreateModalOpen(true)} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 text-xs shadow-md shadow-blue-500/20">
            <Plus className="w-4 h-4" />
            {t("신규 RFQ 생성")}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
          <p className="text-xs font-semibold">{t("RFQ 목록을 불러오는 중입니다...")}</p>
        </div>
      ) : rfqs.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-16 text-center text-neutral-500">
          <FileSearch className="w-12 h-12 mx-auto mb-3 text-neutral-300 dark:text-neutral-700" />
          <h4 className="font-bold text-base mb-1">{t("진행 중인 RFQ가 없습니다.")}</h4>
          <p className="text-xs">{t("승인된 구매요청서를 선택하여 견적 요청을 시작하세요.")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 space-y-2 max-h-[700px] overflow-y-auto">
            {rfqs.map((rfq) => {
              const isSelected = rfq.id === (currentId || selectedRfqId);
              return (
                <div
                  key={rfq.id}
                  onClick={() => setSelectedRfqId(rfq.id)}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all text-xs ${
                    isSelected
                      ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 shadow-sm"
                      : "bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50"
                  }`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">{rfq.rfq_number || rfq.id.slice(0, 8)}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${rfq.status === "AWARDED" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}`}>
                      {rfq.status === "AWARDED" ? t("발주완료") : t("견적요청중")}
                    </span>
                  </div>
                  <div className="font-medium text-neutral-700 dark:text-neutral-300 truncate mb-1">{rfq.title || t("구매 견적 요청")}</div>
                  <div className="text-[11px] text-neutral-400 flex justify-between">
                    <span>{t("거래처")} {rfq.vendors.length}{t("곳")}</span>
                    <span>{t("마감:")} {rfq.due_date}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
            {detailLoading ? (
              <div className="flex justify-center items-center py-24 text-neutral-400">
                <RefreshCw className="w-6 h-6 animate-spin mr-2" />
                <span>{t("견적 비교표 조회 중...")}</span>
              </div>
            ) : activeRfq ? (
              <RfqCompareTable
                rfq={detail?.rfq || activeRfq}
                comparison={detail?.comparison || detail?.result}
                onOpenQuoteEntry={() => setQuoteModalOpen(true)}
                onAward={handleAward}
              />
            ) : null}
          </div>
        </div>
      )}

      <RfqCreateModal
        isOpen={createModalOpen}
        approvedPrs={approvedPrs}
        onClose={() => setCreateModalOpen(false)}
        onCreate={createRfq}
      />

      <QuoteEntryModal
        isOpen={quoteModalOpen}
        rfq={detail?.rfq || activeRfq}
        existingQuotes={detail?.quotes || []}
        onClose={() => setQuoteModalOpen(false)}
        onSubmit={submitQuote}
      />
    </div>
  );
}
