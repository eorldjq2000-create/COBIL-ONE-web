"use client";

import { Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateLineAmount } from "@/lib/sales/orderAmounts";
import type { QuotationFormItem, QuotationFormState } from "./useQuotationForm";
import type { QuotationMasterItem } from "./useQuotations";

interface Props {
  form: QuotationFormState;
  masterItems: QuotationMasterItem[];
}

const cellInput = "w-full px-2 py-1 rounded bg-transparent border border-neutral-200 dark:border-neutral-800";

// 행 미리보기도 저장 금액과 같은 공용 함수(절사)를 쓴다 — 입력 중 잘못된 값이면 0 으로 보인다
function lineAmounts(it: QuotationFormItem, vatIncluded: boolean) {
  try {
    const r = calculateLineAmount({ quantity: Number(it.qty) || 0, unit_price: Number(it.unit_price) || 0, vat_included: vatIncluded });
    return { supply: r.supply_amount, vat: r.vat, total: r.total_amount };
  } catch {
    return { supply: 0, vat: 0, total: 0 };
  }
}

export default function QuotationItemsTable({ form, masterItems }: Props) {
  const { t } = useLanguage();
  const { items, header, setField, addItem, removeItem, changeItem, selectMasterItem } = form;

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold">{t("견적 품목 목록 (단가계약 자동 연동)")}</h3>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={header.vatIncluded} onChange={e => setField("vatIncluded", e.target.checked)} className="rounded text-blue-600 focus:ring-blue-500" />
            {t("단가에 부가세 포함")}
          </label>
          <button type="button" onClick={addItem} className="text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> {t("품목 추가")}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 font-bold border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-3">{t("품목 선택 / 품목명 *")}</th>
              <th className="p-3">{t("규격 / 사양")}</th>
              <th className="p-3 w-20 text-right">{t("수량 *")}</th>
              <th className="p-3 w-32 text-right">{t("단가 (원) *")}</th>
              <th className="p-3 w-32 text-right">{t("공급가액")}</th>
              <th className="p-3 w-28 text-right">{t("부가세")}</th>
              <th className="p-3 w-32 text-right">{t("합계")}</th>
              <th className="p-3 w-12 text-center">{t("삭제")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {items.map((it, idx) => {
              const amt = lineAmounts(it, header.vatIncluded);
              return (
                <tr key={idx}>
                  <td className="p-2">
                    <div className="space-y-1">
                      {masterItems.length > 0 && (
                        <select onChange={e => selectMasterItem(idx, e.target.value)} className="w-full text-[11px] bg-neutral-100 dark:bg-neutral-800 rounded px-1.5 py-0.5 text-neutral-600 dark:text-neutral-300 outline-none cursor-pointer">
                          <option value="">{t("품목 마스터에서 선택 ▾")}</option>
                          {masterItems.map(m => (
                            <option key={m.id} value={m.id}>{m.name || m.item_name} {m.spec ? `(${m.spec})` : ""}</option>
                          ))}
                        </select>
                      )}
                      <div className="flex items-center gap-1.5">
                        <input type="text" required value={it.item_name} onChange={e => changeItem(idx, "item_name", e.target.value)} placeholder={t("품목명 직접 입력")} className={`${cellInput} font-semibold`} />
                        {it.is_contract && (
                          <span className="shrink-0 bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-extrabold px-1.5 py-0.5 rounded">{t("계약단가")}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="p-2">
                    <input type="text" value={it.spec} onChange={e => changeItem(idx, "spec", e.target.value)} placeholder={t("규격")} className={cellInput} />
                  </td>
                  <td className="p-2">
                    <input type="number" min="1" value={it.qty} onChange={e => changeItem(idx, "qty", e.target.value)} className={`${cellInput} text-right font-mono`} />
                  </td>
                  <td className="p-2">
                    <input type="number" min="0" value={it.unit_price} onChange={e => changeItem(idx, "unit_price", e.target.value)} className={`${cellInput} text-right font-mono font-bold text-blue-600`} />
                  </td>
                  <td className="p-3 text-right font-medium font-mono">{amt.supply.toLocaleString()}{t("원")}</td>
                  <td className="p-3 text-right text-neutral-500 font-mono">{amt.vat.toLocaleString()}{t("원")}</td>
                  <td className="p-3 text-right font-bold text-blue-600 font-mono">{amt.total.toLocaleString()}{t("원")}</td>
                  <td className="p-2 text-center">
                    <button type="button" onClick={() => removeItem(idx)} aria-label={t("삭제")} className="text-neutral-400 hover:text-red-500 p-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
