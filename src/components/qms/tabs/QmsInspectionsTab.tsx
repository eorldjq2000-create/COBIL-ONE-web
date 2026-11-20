"use client";

import React from "react";
import { Lock, FileText } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { isDocumentAccessible } from "@/lib/retentionAccess";
import { useQmsCoa } from "@/hooks/qms/useQmsCoa";
import { QcCoaModal } from "@/app/[lang]/production/qc/components/QcCoaModal";
import { QmsRetentionExtendBar } from "./QmsRetentionExtendBar";

interface QmsInspectionsTabProps {
  inspections: any[];
  onRequestConcession?: (insp: any) => void;
  onRefresh?: () => void;
}

const COA_BTN_CLASS = 'px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold transition inline-flex items-center gap-1';

export function QmsInspectionsTab({ inspections, onRequestConcession, onRefresh }: QmsInspectionsTabProps) {
  const { t } = useLanguage();
  const { coa, isOpen, open, close, getByInspection, issue } = useQmsCoa();

  const lockedIds = React.useMemo(() => {
    return inspections
      .filter((i) => {
        const docDate = i.created_at || i.inspection_date || "";
        const extensionMonths = Number(i.extension_months || 0);
        return !isDocumentAccessible({
          documentDate: docDate,
          extensionMonthsPurchased: extensionMonths,
          retentionUntil: i.retention_until,
        });
      })
      .map((i) => i.id)
      .filter(Boolean);
  }, [inspections]);

  const handleExtendDone = () => {
    if (onRefresh) {
      onRefresh();
    } else {
      toast.info(t('qms.retention.done') || '보관기간을 연장했습니다');
    }
  };

  const handleCoaClick = async (insp: any) => {
    try {
      const existing = await getByInspection(insp.id);
      if (existing) {
        open(existing);
        return;
      }
      const confirmed = window.confirm(
        t("시험성적서(CoA)가 아직 발행되지 않았습니다. 지금 발행하시겠습니까?")
      );
      if (!confirmed) return;
      const testItems = Array.isArray(insp.test_items)
        ? insp.test_items
        : Array.isArray(insp.testItems)
        ? insp.testItems
        : [];
      const newCoa = await issue({
        inspection_id: insp.id,
        customer_name: insp.customer_name || insp.customerName || "고객사",
        test_items: testItems,
        remarks: insp.notes || "",
      });
      if (newCoa) {
        open(newCoa);
        toast.success(t("성적서가 정상 발행되었습니다."));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("성적서 처리 중 오류가 발생했습니다.");
      toast.error(msg);
    }
  };

  return (
    <div>
      <QmsRetentionExtendBar lockedIds={lockedIds} onDone={handleExtendDone} />
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-3">{t("검사 번호")}</th>
              <th className="p-3">{t("구분")}</th>
              <th className="p-3">{t("품목명 / 코드")}</th>
              <th className="p-3">{t("LOT 번호")}</th>
              <th className="p-3">{t("시료수 / 불량수")}</th>
              <th className="p-3">{t("판정 (ISO 2859-1)")}</th>
              <th className="p-3">{t("검사 일시")}</th>
              <th className="p-3 text-right">{t("성적서")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
            {inspections.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-neutral-400">
                  {t("등록된 품질 검사 내역이 없습니다.")}
                </td>
              </tr>
            ) : (
              inspections.map((i) => {
                const docDate = i.created_at || i.inspection_date || "";
                const extensionMonths = Number(i.extension_months || 0);
                const isAccessible = isDocumentAccessible({
                  documentDate: docDate,
                  extensionMonthsPurchased: extensionMonths,
                  retentionUntil: i.retention_until,
                });

              return (
                <tr
                  key={i.id}
                  className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition ${
                    !isAccessible ? "bg-amber-50/20 dark:bg-amber-950/10" : ""
                  }`}
                >
                  <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    {!isAccessible && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    {i.inspection_number || i.document_no}
                  </td>
                  <td className="p-3 font-semibold">{i.inspection_type}</td>
                  <td className="p-3">
                    <div className={!isAccessible ? "filter blur-[3px] select-none pointer-events-none" : ""}>
                      {i.item?.itemName || "품목"}
                    </div>
                    <div className="text-[10px] text-neutral-400 font-mono">{i.item?.canonicalCode}</div>
                    {!isAccessible && (
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
                        {t("🔒 보관기간(5년) 경과 (첨부파일 잠김)")}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-mono">{i.lot?.lotNumber || "-"}</td>
                  <td className="p-3 font-mono">
                    {i.sample_size}개 / <span className="font-bold text-rose-500">{i.defect_count}개</span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                        i.judgment === "PASS"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                      }`}
                    >
                      {i.judgment}
                    </span>
                    {i.effective_judgment === "CONDITIONAL_PASS" && (
                      <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        {t("특채")}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-neutral-400">
                    {new Date(i.created_at || Date.now()).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })}
                  </td>
                  <td className="p-3 text-right">
                    {i.judgment === "PASS" && (
                      <button
                        type="button"
                        onClick={() => handleCoaClick(i)}
                        className={COA_BTN_CLASS}
                      >
                        <FileText className="w-3 h-3" />
                        {t("성적서")}
                      </button>
                    )}
                    {i.judgment === "FAIL" && i.effective_judgment !== "CONDITIONAL_PASS" && onRequestConcession && (
                      <button
                        type="button"
                        onClick={() => onRequestConcession(i)}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px] font-bold transition inline-flex items-center gap-1"
                      >
                        {t("특채")}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table></div>

      <QcCoaModal coa={isOpen ? coa : null} onClose={close} />
      </div>
    </div>
  );
}
