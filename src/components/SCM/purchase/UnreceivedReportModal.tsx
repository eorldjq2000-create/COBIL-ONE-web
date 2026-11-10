"use client";

import React from "react";
import { X, FileSpreadsheet, AlertCircle, Loader2 } from "lucide-react";
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders";
import { useUnreceivedReport } from "@/hooks/purchaseOrders/useUnreceivedReport";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface UnreceivedReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders?: PurchaseOrder[];
  getPOItems?: (orderId: string) => Promise<POItem[]>;
}

export default function UnreceivedReportModal({
  isOpen,
  onClose,
  orders,
  getPOItems,
}: UnreceivedReportModalProps) {
  const { t } = useLanguage();
  const {
    rows,
    loading,
    isExporting,
    supplierSummaries,
    exportToExcel,
  } = useUnreceivedReport(orders, getPOItems, isOpen);

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
          {/* Header */}
          <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-6 h-6 text-blue-600" />
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                  {t('미입고 품목 수량 보고서')}
                </h3>
                <p className="text-xs text-neutral-400">
                  {t('승인 및 입고 대기 중인 발주의 미입고 잔량 현황')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || isExporting || rows.length === 0}
                onClick={exportToExcel}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                {isExporting ? t('엑셀 내보내는 중...') : t('엑셀 다운로드')}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('닫기')}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors text-neutral-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Supplier Summaries */}
          {supplierSummaries.length > 0 && (
            <div className="px-5 py-3 bg-neutral-50 dark:bg-neutral-800/30 border-b border-neutral-200 dark:border-neutral-800 flex gap-2 overflow-x-auto">
              {supplierSummaries.map((s, idx) => (
                <div
                  key={idx}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs shrink-0 flex items-center gap-2"
                >
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">{s.supplier_name}</span>
                  <span className="text-neutral-400">|</span>
                  <span className="text-amber-600 dark:text-amber-400 font-bold">{t('잔량')} {s.remaining_sum}{t('개')}</span>
                  <span className="text-[10px] text-neutral-400">({s.count}{t('건')})</span>
                </div>
              ))}
            </div>
          )}

          {/* Content table */}
          <div className="flex-1 overflow-y-auto p-5">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center text-neutral-400 gap-2">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                <span className="text-xs font-semibold">{t('미입고 현황 데이터 집계 중...')}</span>
              </div>
            ) : rows.length === 0 ? (
              <div className="py-20 flex flex-col items-center justify-center text-neutral-400 gap-2">
                <AlertCircle className="w-10 h-10 text-neutral-300" />
                <span className="text-sm font-bold">{t('미입고 잔량이 있는 품목이 없습니다.')}</span>
              </div>
            ) : (
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-800">
                    <tr>
                      <th className="p-3 pl-4">{t('발주번호')}</th>
                      <th className="p-3">{t('공급업체')}</th>
                      <th className="p-3">{t('요청일')}</th>
                      <th className="p-3">{t('품목명')}</th>
                      <th className="p-3">{t('SKU')}</th>
                      <th className="p-3 text-right">{t('발주')}</th>
                      <th className="p-3 text-right">{t('입고')}</th>
                      <th className="p-3 pr-4 text-right text-amber-600 dark:text-amber-400">{t('미입고 잔량')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {rows.map((r, idx) => (
                      <tr key={idx} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/30 transition-colors">
                        <td className="p-3 pl-4 font-mono font-bold text-neutral-800 dark:text-neutral-200">{r.po_number}</td>
                        <td className="p-3 text-neutral-700 dark:text-neutral-300">{r.supplier_name}</td>
                        <td className="p-3 text-neutral-500">{r.request_date}</td>
                        <td className="p-3 font-semibold text-neutral-900 dark:text-white">{r.item_name}</td>
                        <td className="p-3 font-mono text-[11px] text-neutral-400">{r.sku_code || "-"}</td>
                        <td className="p-3 text-right font-mono">{r.ordered}</td>
                        <td className="p-3 text-right font-mono text-blue-600 dark:text-blue-400">{r.received}</td>
                        <td className="p-3 pr-4 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                          {r.remaining}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50/50 dark:bg-neutral-800/20">
            <span className="text-xs text-neutral-400">
              {t('총')} <strong className="text-neutral-700 dark:text-neutral-200">{rows.length}</strong>{t('개 미입고 품목')}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 text-neutral-800 dark:text-neutral-200 rounded-xl text-xs font-bold transition-colors"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
