"use client";

import React, { useState } from "react";
import { Award, CheckCircle, AlertCircle, PlusCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { kstDateStringAfterDays } from "@/lib/kst";
import {
  buildRfqCompareViewModel,
  checkNeedsReason,
  canAwardVendor,
} from "./rfqPanel.logic";
import type { RfqRecord } from "./useRfqs";
import type { RfqComparisonResult } from "@/lib/purchase/rfqCompare";

interface RfqCompareTableProps {
  rfq: RfqRecord;
  comparison?: RfqComparisonResult;
  onOpenQuoteEntry: () => void;
  onAward: (vendorId: string, expectedDate: string, reason?: string) => Promise<boolean>;
}

export default function RfqCompareTable({
  rfq,
  comparison,
  onOpenQuoteEntry,
  onAward,
}: RfqCompareTableProps) {
  const { t, formatCurrency } = useLanguage();
  const confirm = useConfirm();
  const vm = buildRfqCompareViewModel(rfq.items, rfq.vendors, comparison);

  const [selectedVendorId, setSelectedVendorId] = useState<string>(() => vm.lowestVendorId || "");
  const [expectedDate, setExpectedDate] = useState(() => kstDateStringAfterDays(7));
  const [reason, setReason] = useState("");
  const [awarding, setAwarding] = useState(false);

  const targetSummary = vm.vendorSummaries.find((v) => v.vendor_id === selectedVendorId);
  const needsReason = checkNeedsReason(selectedVendorId, comparison);
  const canAward = canAwardVendor({
    rfqStatus: rfq.status,
    selectedVendorId,
    vendorSummary: targetSummary,
    needsReason,
    reason,
    expectedDate,
  });

  const handleAwardClick = async () => {
    if (!canAward || !selectedVendorId) return;
    if (!(await confirm({ message: t("선택한 거래처로 낙찰 확정 및 발주서를 생성하시겠습니까?") }))) return;

    setAwarding(true);
    try {
      await onAward(selectedVendorId, expectedDate, needsReason ? reason.trim() : undefined);
    } finally {
      setAwarding(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <div>
          <h4 className="font-bold text-sm text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            <span>{rfq.rfq_number || rfq.id.slice(0, 8)}</span>
            <span className="text-xs font-normal text-neutral-500">({rfq.title || t("견적비교")})</span>
          </h4>
          <p className="text-neutral-500 text-[11px] mt-0.5">{t("마감일자:")} {rfq.due_date}</p>
        </div>
        {rfq.status === "OPEN" && (
          <button type="button" onClick={onOpenQuoteEntry} className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 font-bold rounded-xl flex items-center gap-1.5 hover:bg-blue-100">
            <PlusCircle className="w-3.5 h-3.5" />{t("거래처 견적 입력/수정")}
          </button>
        )}
      </div>

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-x-auto shadow-sm">
        <table className="w-full text-left">
          <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="py-3 px-3.5 min-w-[140px]">{t("품목 / 수량")}</th>
              {vm.vendorSummaries.map((v) => (
                <th key={v.vendor_id} className="py-3 px-3.5 min-w-[130px] text-right">
                  <div className="font-bold text-neutral-800 dark:text-neutral-200">{v.vendor_name}</div>
                  {v.isLowestTotal && (
                    <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">{t("최저가")}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {vm.rows.map((row) => (
              <tr key={row.item_id}>
                <td className="py-2.5 px-3.5">
                  <div className="font-medium text-neutral-800 dark:text-neutral-200">{row.item_name}</div>
                  <div className="text-[11px] text-neutral-400">{row.spec || "-"} / {row.quantity}{t("개")}</div>
                </td>
                {vm.vendorSummaries.map((v) => {
                  const pInfo = row.vendorPrices[v.vendor_id];
                  return (
                    <td key={v.vendor_id} className="py-2.5 px-3.5 text-right font-mono">
                      {pInfo?.quoted ? (
                        <div className="flex items-center justify-end gap-1.5">
                          {pInfo.isLowest && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                          )}
                          <span className={pInfo.isLowest ? "font-bold text-emerald-600 dark:text-emerald-400" : "text-neutral-700 dark:text-neutral-300"}>
                            {formatCurrency(pInfo.unit_price || 0)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-neutral-400 text-[11px]">{t("미입력")}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="bg-neutral-50/70 dark:bg-neutral-800/50 font-bold border-t-2 border-neutral-200 dark:border-neutral-700">
              <td className="py-3 px-3.5">{t("견적 총액")}</td>
              {vm.vendorSummaries.map((v) => (
                <td key={v.vendor_id} className="py-3 px-3.5 text-right font-mono">
                  <div className="text-sm text-neutral-900 dark:text-white">{formatCurrency(v.total)}</div>
                  <div className="text-[11px] font-normal text-neutral-500">
                    {v.complete ? t("견적완료") : t("견적 미완료")}
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {rfq.status === "OPEN" ? (
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm text-neutral-800 dark:text-neutral-100">
            <Award className="w-4 h-4 text-purple-600" />{t("낙찰 거래처 확정 및 발주서 생성")}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("낙찰 대상 거래처")}</label>
              <select value={selectedVendorId} onChange={(e) => setSelectedVendorId(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-800">
                <option value="">{t("거래처 선택")}</option>
                {vm.vendorSummaries.map((v) => (
                  <option key={v.vendor_id} value={v.vendor_id} disabled={!v.complete}>
                    {v.vendor_name} ({formatCurrency(v.total)}) {!v.complete ? `[${t("미완료")}]` : v.isLowestTotal ? `[${t("최저가")}]` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">{t("입고요청일")}</label>
              <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="w-full py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent" />
            </div>
          </div>

          {needsReason && selectedVendorId && (
            <div>
              <label className="block font-semibold text-amber-700 dark:text-amber-400 mb-1 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />{t("최저가 외 낙찰 사유 (5자 이상 필수)")}
              </label>
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("예: 빠른 납기 및 품질 인증 거래처로 선정함")} className="w-full py-2 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/30 dark:bg-amber-950/20" />
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button type="button" onClick={handleAwardClick} disabled={!canAward || awarding} className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white font-bold rounded-xl flex items-center gap-2">
              <CheckCircle className="w-4 h-4" />{awarding ? t("낙찰 처리 중...") : t("낙찰 확정")}
            </button>
          </div>
        </div>
      ) : rfq.status === "AWARDED" && (
        <div className="p-4 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-2xl">
          <div className="flex items-center gap-2 font-bold text-purple-900 dark:text-purple-300">
            <CheckCircle className="w-4 h-4" />{t("낙찰 완료된 RFQ")}
          </div>
          <p className="mt-1 text-purple-700 dark:text-purple-400 text-xs">
            {t("낙찰 거래처:")} {rfq.awarded_vendor_id} | {t("생성된 PO 번호:")} {rfq.po_id || "-"}
          </p>
        </div>
      )}
    </div>
  );
}
