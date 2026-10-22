import { CheckCircle, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import LotInputRows from "@/components/inventory/lots/LotInputRows";
import { ItemLotState, ValidateRowsResult, newRow } from "@/components/inventory/lots/lotInputRows.logic";

export interface InspectItem {
  item_id: string;
  item_name: string;
  expected_qty: number;
  good_qty: number;
  defect_qty: number;
  barcode: string;
}

interface InspectItemListProps {
  items: InspectItem[];
  onQtyChange: (index: number, key: "good_qty" | "defect_qty", val: number) => void;
  flags?: Record<string, { tracked: boolean | null; isFood: boolean }>;
  lotState?: Record<string, ItemLotState>;
  inboundErrors?: Record<string, ValidateRowsResult | undefined>;
  onLotStateChange?: (itemId: string, s: ItemLotState) => void;
}

export default function InspectItemList({
  items,
  onQtyChange,
  flags = {},
  lotState = {},
  inboundErrors = {},
  onLotStateChange,
}: InspectItemListProps) {
  const { t } = useLanguage();

  return (
    <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
      <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4">
        {t("검수 품목 목록")}
      </h3>
      <div className="space-y-3">
        {items.map((item, idx) => {
          const isTracked = flags[item.item_id]?.tracked === true;
          const showLot = isTracked && item.good_qty > 0 && Boolean(onLotStateChange);
          const state = lotState[item.item_id] || { rows: [newRow(`init_${item.item_id}`)], unassigned: false };
          const err = inboundErrors[item.item_id];

          return (
            <div
              key={idx}
              className="p-4 bg-slate-50 dark:bg-slate-800/20 rounded-2xl border border-slate-100 dark:border-slate-800/30"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-700 dark:text-slate-200">{item.item_name}</div>
                  <div className="text-xs text-slate-400 font-mono mt-1">
                    {t("바코드:")}{item.barcode} {t("| 지시 수량:")}{item.expected_qty}{t("개")}
                  </div>
                </div>

                <div className="flex items-center space-x-4">
                  {/* 양품 수량 */}
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-slate-400 flex items-center space-x-0.5 mb-1">
                      <CheckCircle className="w-3 h-3 text-emerald-500" />
                      <span>{t("합격 수량")}</span>
                    </span>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => onQtyChange(idx, "good_qty", item.good_qty - 1)}
                        className="w-7 h-7 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-center font-bold text-sm"
                      >
                        -
                      </button>
                      <span className="w-8 text-center font-bold font-mono">{item.good_qty}</span>
                      <button
                        type="button"
                        onClick={() => onQtyChange(idx, "good_qty", item.good_qty + 1)}
                        className="w-7 h-7 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-center font-bold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* 불량 수량 */}
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-slate-400 flex items-center space-x-0.5 mb-1">
                      <AlertTriangle className="w-3 h-3 text-rose-500" />
                      <span>{t("불량 수량")}</span>
                    </span>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => onQtyChange(idx, "defect_qty", item.defect_qty - 1)}
                        className="w-7 h-7 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-center font-bold text-sm"
                      >
                        -
                      </button>
                      <span className={`w-8 text-center font-bold font-mono ${item.defect_qty > 0 ? "text-rose-500" : ""}`}>
                        {item.defect_qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onQtyChange(idx, "defect_qty", item.defect_qty + 1)}
                        className="w-7 h-7 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-center font-bold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {showLot && onLotStateChange && (
                <LotInputRows
                  inboundQty={item.good_qty}
                  isFood={Boolean(flags[item.item_id]?.isFood)}
                  rows={state.rows}
                  unassigned={state.unassigned}
                  rowErrors={err && !err.ok ? err.rowErrors : []}
                  sumError={err && !err.ok ? err.sumError : undefined}
                  onRowsChange={(rows) => onLotStateChange(item.item_id, { ...state, rows })}
                  onUnassignedChange={(unassigned) => onLotStateChange(item.item_id, { ...state, unassigned })}
                />
              )}
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            {t("조회할 품목 내역이 없습니다. 먼저 상단에서 발주서를 선택해 주세요.")}
          </div>
        )}
      </div>
    </div>
  );
}
