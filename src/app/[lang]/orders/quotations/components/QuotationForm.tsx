"use client";

import { Building } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import QuotationItemsTable from "./QuotationItemsTable";
import type { QuotationFormState, QuotationHeader } from "./useQuotationForm";
import type { QuotationClient, QuotationMasterItem } from "./useQuotations";

interface Props {
  form: QuotationFormState;
  clients: QuotationClient[];
  masterItems: QuotationMasterItem[];
  onCancel: () => void;
}

const inputCls = "w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm";
const labelCls = "block text-xs font-bold text-neutral-500 mb-1";

export default function QuotationForm({ form, clients, masterItems, onCancel }: Props) {
  const { t } = useLanguage();
  const { header, setField, selectClient, totals, submit, saving } = form;

  const textField = (key: keyof QuotationHeader, label: string, extra = "", placeholder?: string, type = "text") => (
    <div>
      <label className={labelCls}>{label}</label>
      <input type={type} value={String(header[key])} onChange={e => setField(key, e.target.value as never)} placeholder={placeholder} className={`${inputCls} ${extra}`} />
    </div>
  );

  return (
    <form onSubmit={submit} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 md:p-8 mb-8 shadow-sm">
      <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
        <Building className="w-5 h-5 text-blue-600" />
        {t("신규 견적서 정보 입력")}
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="block text-xs font-bold text-neutral-500">{t("거래처 선택 / 직접 입력 *")}</label>
            {clients.length > 0 && (
              <select value={header.clientId} onChange={e => selectClient(e.target.value)} className="text-xs bg-neutral-100 dark:bg-neutral-800 rounded px-2 py-0.5 font-semibold text-blue-600 outline-none cursor-pointer">
                <option value="">{t("거래처 불러오기 ▾")}</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.client_name || c.name}</option>)}
              </select>
            )}
          </div>
          <input type="text" required value={header.clientName} onChange={e => setField("clientName", e.target.value)} placeholder={t("(주)고객사 상호")} className={`${inputCls} font-semibold`} />
        </div>
        {textField("clientBizNo", t("사업자등록번호"), "font-mono", "123-45-67890")}
        {textField("clientCeo", t("대표자명 / 담당자"), "", t("홍길동 대표"))}
        {textField("validUntil", t("견적 유효기간"), "font-mono", undefined, "date")}
        {textField("deliveryTerms", t("납품 조건"))}
        {textField("paymentTerms", t("결제 조건"))}
        {textField("clientPhone", t("연락처"), "font-mono", "010-0000-0000")}
        <div className="md:col-span-2">
          <label className={labelCls}>{t("특기사항")}</label>
          <input type="text" value={header.memo} onChange={e => setField("memo", e.target.value)} className={inputCls} />
        </div>
      </div>

      <QuotationItemsTable form={form} masterItems={masterItems} />

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-2xl mb-6">
        <div className="text-xs text-neutral-500">
          {t("* 견적서는 저장 후 언제든 A4 공식 양식으로 출력하거나 1클릭으로 수주 전환할 수 있습니다.")}
        </div>
        <div className="flex gap-6 text-sm">
          <div>{t("공급가액")}: <strong className="font-mono">{totals.supply.toLocaleString()}{t("원")}</strong></div>
          <div>{t("부가세")}: <strong className="font-mono text-neutral-500">{totals.vat.toLocaleString()}{t("원")}</strong></div>
          <div className="text-base text-blue-600 font-extrabold">
            {t("총 견적금액")}: <strong className="font-mono">{totals.total.toLocaleString()}{t("원")}</strong>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 font-semibold text-sm">
          {t("취소")}
        </button>
        <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm shadow-md">
          {t("견적서 저장 및 등록")}
        </button>
      </div>
    </form>
  );
}
