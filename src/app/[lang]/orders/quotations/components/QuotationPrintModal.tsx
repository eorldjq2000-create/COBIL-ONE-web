"use client";

import { Printer, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import DocumentCompanyHeader from "@/components/documents/DocumentCompanyHeader";
import type { Quotation, QuotationItem } from "@/types/orders/quotations";

interface Props {
  quotation: Quotation;
  onClose: () => void;
}

const cell = "border border-neutral-300 p-2";

export default function QuotationPrintModal({ quotation: q, onClose }: Props) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const issuedAt = new Date(q.created_at?.seconds ? q.created_at.seconds * 1000 : Date.now())
    .toLocaleDateString(undefined, { timeZone: "Asia/Seoul" });

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white">
        <div className="bg-white text-black w-full max-w-4xl rounded-3xl p-8 shadow-2xl relative print:w-full print:max-w-none print:shadow-none print:p-0">
          <div className="flex justify-between items-center mb-6 pb-4 border-b border-neutral-200 print:hidden">
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-blue-600" />
              <h3 className="font-bold text-lg">{t("견적서 A4 표준 출력 미리보기")}</h3>
            </div>
            <div className="flex gap-2">
              <button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5">
                <Printer className="w-4 h-4" /> {t("출력하기 (Print)")}
              </button>
              <button onClick={onClose} aria-label={t("닫기")} className="p-2 text-neutral-400 hover:text-black rounded-xl">
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>

          <div className="border border-neutral-300 p-8 rounded-lg bg-white print:border-none print:p-0">
            <div className="text-center mb-8 border-b-2 border-black pb-4">
              <h1 className="text-3xl font-extrabold tracking-widest uppercase mb-1">{t("견 적 서 (QUOTATION)")}</h1>
              <p className="text-xs text-neutral-500 font-mono">{t("문서번호")}: {q.quotation_no} (Rev.{q.revision || 1})</p>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
              <div className="border border-neutral-300 p-3 rounded">
                <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">{t("공급받는자 (귀하)")}</h4>
                <p className="font-bold text-sm mb-1">{q.client_name} {t("귀하")}</p>
                <p>{t("사업자번호")}: {q.client_biz_no || "-"}</p>
                <p>{t("대표자")}: {q.client_ceo || "-"}</p>
                <p>{t("연락처")}: {q.client_phone || "-"}</p>
              </div>
              <DocumentCompanyHeader
                appUser={appUser}
                title={t("공급자 (당사)")}
                showSeal={true}
                extraChildren={
                  <>
                    <p>{t("지점")}: {q.branch_id || t("본사")}</p>
                    <p>{t("견적일자")}: {issuedAt}</p>
                    <p>{t("유효기간")}: {q.valid_until || t("발행일로부터 15일")}</p>
                  </>
                }
              />
            </div>

            <table className="w-full border-collapse border border-neutral-300 text-xs mb-6">
              <thead className="bg-neutral-100 border-b border-neutral-300 font-bold">
                <tr>
                  <th className={`${cell} text-center w-10`}>No</th>
                  <th className={`${cell} text-left`}>{t("품목명")}</th>
                  <th className={`${cell} text-left`}>{t("규격 / 사양")}</th>
                  <th className={`${cell} text-right w-16`}>{t("수량")}</th>
                  <th className={`${cell} text-right w-24`}>{t("단가")}</th>
                  <th className={`${cell} text-right w-28`}>{t("공급가액")}</th>
                  <th className={`${cell} text-right w-20`}>{t("세액")}</th>
                </tr>
              </thead>
              <tbody>
                {q.items?.map((it: QuotationItem, idx: number) => (
                  <tr key={idx}>
                    <td className={`${cell} text-center`}>{idx + 1}</td>
                    <td className={`${cell} font-bold`}>{it.item_name}</td>
                    <td className={`${cell} text-neutral-600`}>{it.spec || "-"}</td>
                    <td className={`${cell} text-right`}>{it.qty?.toLocaleString()}</td>
                    <td className={`${cell} text-right font-mono`}>{it.unit_price?.toLocaleString()}</td>
                    <td className={`${cell} text-right font-mono`}>{it.supply_amount?.toLocaleString()}</td>
                    <td className={`${cell} text-right font-mono`}>{it.vat?.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-neutral-50 font-bold">
                <tr>
                  <td colSpan={5} className={`${cell} text-center`}>{t("합 계 (VAT 포함)")}</td>
                  <td colSpan={2} className={`${cell} text-right text-base text-blue-900 font-mono`}>
                    {q.total_amount?.toLocaleString()} {t("원")}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="border border-neutral-300 p-3 rounded text-xs space-y-1 text-neutral-700">
              <p><strong>· {t("납품조건")}:</strong> {q.delivery_terms || t("협의")}</p>
              <p><strong>· {t("결제조건")}:</strong> {q.payment_terms || t("협의")}</p>
              {q.memo && <p><strong>· {t("특기사항")}:</strong> {q.memo}</p>}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
