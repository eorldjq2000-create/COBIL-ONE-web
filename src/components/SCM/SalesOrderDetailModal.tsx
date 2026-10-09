import React from "react";
import { SalesOrder, OrderItem } from "@/hooks/useSalesOrders";
import { X, FileText, Cpu, Copy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import ModalPortal from "@/components/common/ModalPortal";

interface SalesOrderDetailModalProps {
  selectedOrder: SalesOrder | null;
  onClose: () => void;
  items: OrderItem[];
  loading: boolean;
  onCopy?: (order: SalesOrder, items: OrderItem[]) => void;
}

export function SalesOrderDetailModal({
  selectedOrder,
  onClose,
  items,
  loading,
  onCopy,
}: SalesOrderDetailModalProps) {
  const { t, formatCurrency } = useLanguage();
  const router = useLocalizedRouter();

  if (!selectedOrder) return null;

  const handleGoToMRP = (item: OrderItem) => {
    onClose();
    const itemId = (item as { item_id?: string | null }).item_id || '';
    const queryParams = new URLSearchParams({
      orderNo: selectedOrder.order_number || '',
      productId: itemId,
      targetQty: String(item.qty || 0),
      dueDate: selectedOrder.delivery_date || '',
      clientName: selectedOrder.client_name || ''
    });
    router.push(`/production/mrp?${queryParams.toString()}`);
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden animate-in zoom-in-95 duration-200">
        <button onClick={onClose} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
          <X className="w-5 h-5 text-neutral-400" />
        </button>

        <div className="flex items-center space-x-3 mb-6">
          <FileText className="w-6 h-6 text-blue-600" />
          <div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('수주 명세 상세 정보')}</h3>
            <span className="text-xs text-neutral-400 font-mono">{selectedOrder.order_number}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
          <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
            <span className="text-xs text-neutral-400 block mb-1">{t('거래처')}</span>
            <span className="font-bold text-neutral-900 dark:text-white">{selectedOrder.client_name}</span>
          </div>
          <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
            <span className="text-xs text-neutral-400 block mb-1">{t('납기 기한')}</span>
            <span className="font-semibold text-neutral-700 dark:text-neutral-200">{selectedOrder.delivery_date}</span>
          </div>
        </div>

        <div className="mb-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">{t('수주 제품 명세')}</h4>
          {loading ? (
            <div className="text-center py-4 text-xs text-neutral-500">{t('품목 명세 조회 중...')}</div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {items.map((item, idx) => (
                <div key={idx} className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/20 rounded-xl text-sm border border-neutral-100/50 dark:border-neutral-800 gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-neutral-800 dark:text-neutral-200 truncate">{item.item_name}</div>
                    <div className="text-xs text-neutral-400">{t('수량:')}{item.qty}{t('개')}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="font-bold text-neutral-900 dark:text-white font-mono">{formatCurrency((item.qty * item.unit_price))}</div>
                      <div className="text-[10px] text-neutral-400 font-mono">{t('단가:')}{formatCurrency(item.unit_price)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleGoToMRP(item)}
                      className="py-1 px-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs flex items-center gap-1 shadow-sm transition-all flex-shrink-0"
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>MRP</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedOrder.memo && (
          <div className="p-3 bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 rounded-2xl text-xs text-neutral-500 dark:text-neutral-400 mb-6">
            <strong>{t('비고:')}</strong> {selectedOrder.memo}
          </div>
        )}

        <div className="flex flex-col sm:flex-row justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4 gap-3">
          <div>
            <span className="text-xs text-neutral-400 block">{t('총액')}</span>
            <span className="font-bold text-xl text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(selectedOrder.total_amount)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                onCopy?.(selectedOrder, items);
                onClose();
              }}
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all text-xs flex items-center gap-1.5 shadow-md"
            >
              <Copy className="w-4 h-4" />
              {t('주문 복사')}
            </button>
            <button onClick={onClose} className="py-2.5 px-5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold transition-colors text-xs">{t('닫기')}</button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
