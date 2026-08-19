import { Barcode } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export interface PurchaseOrder {
  id: string;
  order_number: string;
  client_name: string;
  items?: { item_id: string; item_name: string; qty: number; barcode?: string }[];
}

interface InspectOrderSelectorProps {
  orders: PurchaseOrder[];
  selectedOrderId: string;
  barcodeInput: string;
  onOrderChange: (orderId: string) => void;
  onBarcodeInput: (val: string) => void;
  onBarcodeSubmit: (e: React.FormEvent) => void;
}

export default function InspectOrderSelector({
  orders,
  selectedOrderId,
  barcodeInput,
  onOrderChange,
  onBarcodeInput,
  onBarcodeSubmit,
}: InspectOrderSelectorProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label htmlFor="inspectorderselector-select-1" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">
          {t("구매 발주서(PO) 선택")}
        </label>
        <select id="inspectorderselector-select-1"
          value={selectedOrderId}
          onChange={(e) => onOrderChange(e.target.value)}
          className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
        >
          <option value="">{t("검수 대상 발주서를 선택하세요")}</option>
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.client_name} ({o.order_number})
            </option>
          ))}
        </select>
      </div>

      {/* 바코드 모의 입력 스캐너 */}
      <div>
        <form onSubmit={onBarcodeSubmit}>
          <label htmlFor="inspectorderselector-input-101" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2 flex items-center space-x-1">
            <Barcode className="w-4 h-4 text-indigo-500" />
            <span>{t("바코드 스캐너 모사 입력")}</span>
          </label>
          <div className="flex space-x-2">
            <input id="inspectorderselector-input-101"
              type="text"
              value={barcodeInput}
              onChange={(e) => onBarcodeInput(e.target.value)}
              placeholder={t("바코드 번호를 입력하고 Enter")}
              className="flex-1 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm font-mono"
            />
            <button type="submit" className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold">
              {t("확인")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
