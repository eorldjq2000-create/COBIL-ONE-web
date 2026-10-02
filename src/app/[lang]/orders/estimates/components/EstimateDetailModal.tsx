"use client";

import React, { useRef, useState } from "react";
import { Check, X, FileText, Download } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { QuotationTemplate } from "@/components/QuotationTemplate";
import { Estimate, EstimateItem } from "../types";
import ModalPortal from "@/components/common/ModalPortal";
import { toast } from "sonner";
import { exportElementToPdf } from "@/lib/pdf/exportElementToPdf";

interface EstimateDetailModalProps {
  selectedEstimate: Estimate;
  onClose: () => void;
  detailItems: EstimateItem[];
  modalLoading: boolean;
  isPrintingQuotation: boolean;
  setIsPrintingQuotation: (val: boolean) => void;
  onAccept: (estimateId: string) => Promise<void>;
  companyName: string;
}

export function EstimateDetailModal({
  selectedEstimate, onClose, detailItems, modalLoading,
  isPrintingQuotation, setIsPrintingQuotation, onAccept, companyName,
}: EstimateDetailModalProps) {
  const { t, formatCurrency } = useLanguage();
  const estimatePrintRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleExportEstimatePdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      setIsPrintingQuotation(true);
      await new Promise((r) => setTimeout(r, 100));
      const templateEl = document.getElementById("quotation-pdf-template");
      const targetEl = templateEl || estimatePrintRef.current;
      if (!targetEl) throw new Error("Print element not found");

      const prevStyles = {
        pos: targetEl.style.position, left: targetEl.style.left,
        top: targetEl.style.top, z: targetEl.style.zIndex,
      };

      if (targetEl.id === "quotation-pdf-template") {
        targetEl.classList.add("doc-print");
        Object.assign(targetEl.style, { position: "fixed", left: "0px", top: "0px", zIndex: "-9999" });
      }

      try {
        const estNum = selectedEstimate.estimate_number || selectedEstimate.id;
        await exportElementToPdf(targetEl, `공급업체견적_${estNum}`);
      } finally {
        if (targetEl.id === "quotation-pdf-template") {
          Object.assign(targetEl.style, {
            position: prevStyles.pos, left: prevStyles.left,
            top: prevStyles.top, zIndex: prevStyles.z,
          });
        }
      }
    } catch (err) {
      console.error("Estimate PDF export failed:", err);
      toast.error(t("PDF 저장에 실패했습니다."));
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        ref={estimatePrintRef}
        className="doc-print bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-xl p-6 relative overflow-hidden transition-all scale-100"
      >
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
        >
          <X className="w-5 h-5 text-slate-400" />
        </button>

        <div className="flex items-center space-x-3 mb-6">
          <FileText className="w-6 h-6 text-indigo-500" />
          <div>
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('견적서 상세검토')}</h3>
            <span className="text-xs text-slate-400 font-mono">{selectedEstimate.estimate_number}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
            <span className="text-xs text-slate-400 block mb-1">{t('총 견적 금액')}</span>
            <span className="font-bold text-lg text-indigo-600 dark:text-indigo-400">
              {formatCurrency(selectedEstimate.total_amount)}
            </span>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl">
            <span className="text-xs text-slate-400 block mb-1">{t('만료 기한')}</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {selectedEstimate.expiry_date}
            </span>
          </div>
        </div>

        {/* 품목 명세 */}
        <div className="mb-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{t('품목 세부 명세')}</h4>
          {modalLoading ? (
            <div className="text-center py-4 text-xs text-slate-400">{t('자재 내역 쿼리 중...')}</div>
          ) : (
            <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
              {detailItems.map((item) => (
                <div key={item.id} className="flex justify-between items-center p-2.5 bg-slate-50/50 dark:bg-slate-800/20 rounded-xl text-sm">
                  <div>
                    <div className="font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</div>
                    <div className="text-xs text-slate-400">{t('수량:')}{item.qty}{t('개')}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-slate-800 dark:text-slate-100">{formatCurrency((item.qty * item.estimated_price))}</div>
                    <div className="text-[10px] text-slate-400">{t('단가:')}{formatCurrency(item.estimated_price)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedEstimate.memo && (
          <div className="p-3 bg-indigo-50/30 dark:bg-indigo-950/10 border border-indigo-100/30 rounded-2xl text-xs text-slate-500 mb-6">
            <strong>{t('비고:')}</strong> {selectedEstimate.memo}
          </div>
        )}

        {/* 제어 버튼 */}
        <div className="flex space-x-2">
          <button
            type="button"
            onClick={handleExportEstimatePdf}
            disabled={isExportingPdf}
            className={
              "flex-1 py-3 bg-neutral-700 hover:bg-neutral-800 disabled:opacity-50 " +
              "text-white rounded-xl font-bold transition-colors flex items-center " +
              "justify-center gap-1.5 text-xs sm:text-sm"
            }
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? t('PDF 저장중...') : t('PDF 저장')}</span>
          </button>

          <button
            onClick={() => {
              setIsPrintingQuotation(true);
              setTimeout(() => { window.print(); }, 300);
            }}
            className={
              "flex-1 py-3 bg-neutral-800 hover:bg-neutral-900 text-white rounded-xl " +
              "font-bold transition-colors flex items-center justify-center gap-1.5 text-xs sm:text-sm"
            }
          >
            <FileText className="w-4 h-4" />
            <span>{t('견적서 인쇄')}</span>
          </button>

          {selectedEstimate.status !== "ACCEPTED" ? (
            <button
              onClick={() => onAccept(selectedEstimate.id)}
              className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/15 transition-colors"
            >
              <Check className="w-5 h-5" />
              <span>{t('승인(발주서 생성)')}</span>
            </button>
          ) : (
            <div className="flex-1 text-center py-3 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-sm rounded-xl border border-emerald-100 dark:border-emerald-500/20">
              {t('승인 완료')}
            </div>
          )}
        </div>

        {isPrintingQuotation && (
          <QuotationTemplate
            companyName={selectedEstimate.client_name || companyName || '거래처'}
            selectedModules={detailItems.length > 0 ? detailItems.map(i => ({ name: i.item_name, price: i.qty * i.estimated_price })) : [{ name: '기본 견적 품목', price: selectedEstimate.total_amount }]}
            basePrice={selectedEstimate.total_amount}
            discountAmount={0}
            finalPrice={selectedEstimate.total_amount}
          />
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
