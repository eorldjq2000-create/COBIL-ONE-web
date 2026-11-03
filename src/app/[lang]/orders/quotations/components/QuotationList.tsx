"use client";

import Link from "next/link";
import { ArrowRight, FileText, Printer } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { Quotation } from "@/types/orders/quotations";

interface Props {
  lang: string;
  loading: boolean;
  quotations: Quotation[];
  onPrint: (q: Quotation) => void;
  onConvertToOrder: (q: Quotation) => void;
  onConvertToContract: (q: Quotation) => void;
}

const STATUS_STYLE: Record<string, string> = {
  ACCEPTED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  CONVERTED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  SENT: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  REJECTED: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
};

export default function QuotationList({ lang, loading, quotations, onPrint, onConvertToOrder, onConvertToContract }: Props) {
  const { t } = useLanguage();
  const statusLabel = (s: string) =>
    s === "ACCEPTED" || s === "CONVERTED" ? t("수주완료") : s === "SENT" ? t("발송완료") : s === "REJECTED" ? t("거절") : s === "EXPIRED" ? t("만료") : t("작성중");

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="font-semibold">{t("견적서 목록을 불러오는 중...")}</p>
      </div>
    );
  }
  if (quotations.length === 0) {
    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
        <FileText className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
        <h4 className="font-bold text-lg mb-1">{t("등록된 견적서가 없습니다")}</h4>
        <p className="text-sm">{t("새 견적서를 작성하여 영업 파이프라인을 시작해보세요.")}</p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-x-auto shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-500 uppercase">
          <tr>
            <th className="p-4">{t("견적 번호")}</th>
            <th className="p-4">{t("거래처")}</th>
            <th className="p-4">{t("품목 요약")}</th>
            <th className="p-4 text-right">{t("견적 총액")}</th>
            <th className="p-4 text-center">{t("상태")}</th>
            <th className="p-4 text-center">{t("수주 연동")}</th>
            <th className="p-4 text-right">{t("작업")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {quotations.map(q => (
            <tr key={q.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-all">
              <td className="p-4 font-mono font-bold text-blue-600">
                {q.quotation_no} <span className="text-xs text-neutral-400 font-normal">(Rev.{q.revision || 1})</span>
              </td>
              <td className="p-4 font-semibold">{q.client_name}</td>
              <td className="p-4 text-neutral-500 text-xs">
                {q.items?.[0]?.item_name} {q.items?.length > 1 ? t("외 {n}건").replace("{n}", String(q.items.length - 1)) : ""}
              </td>
              <td className="p-4 text-right font-bold font-mono">{q.total_amount?.toLocaleString()}{t("원")}</td>
              <td className="p-4 text-center">
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_STYLE[q.status] || "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"}`}>
                  {statusLabel(q.status)}
                </span>
              </td>
              <td className="p-4 text-center">
                {q.sales_order_no ? (
                  <Link href={`/${lang}/orders/sales-orders`} title={t("수주서 상세 관리로 바로 이동")} className="font-mono text-xs bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/30 dark:hover:bg-purple-900/50 text-purple-600 dark:text-purple-400 px-2.5 py-1 rounded-md font-bold transition-all inline-flex items-center gap-1 group shadow-sm">
                    {q.sales_order_no}
                    <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </Link>
                ) : (
                  <span className="text-xs text-neutral-400">-</span>
                )}
              </td>
              <td className="p-4 text-right">
                <div className="flex justify-end gap-2">
                  <button onClick={() => onPrint(q)} title={t("A4 인쇄")} className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold flex items-center gap-1">
                    <Printer className="w-3.5 h-3.5" /> {t("인쇄")}
                  </button>
                  {!["ACCEPTED", "CONVERTED", "REJECTED", "EXPIRED"].includes(q.status) && !q.sales_order_no && (
                    <button onClick={() => onConvertToOrder(q)} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm">
                      <ArrowRight className="w-3.5 h-3.5" /> {t("수주 전환")}
                    </button>
                  )}
                  {q.contract_id ? (
                    <Link href={`/${lang}/orders/sales-contracts?id=${q.contract_id}`} className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 text-xs font-bold flex items-center gap-1">{t("contract.convert.link_contract").replace("{no}", q.contract_no || q.contract_id || "")}</Link>
                  ) : (
                    <button onClick={() => onConvertToContract(q)} disabled={q.status === "REJECTED"} title={q.status === "REJECTED" ? t("contract.convert.rejected_tooltip") : undefined} className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 shadow-sm">{t("contract.convert.button")}</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
