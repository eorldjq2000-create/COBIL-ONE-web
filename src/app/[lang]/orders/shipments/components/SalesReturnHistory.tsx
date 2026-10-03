import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSalesReturnHistory } from '@/hooks/sales/useSalesReturns';
import { RefreshCw, RotateCcw, AlertCircle } from 'lucide-react';

interface SalesReturnHistoryProps {
  shipmentId: string;
}

export function SalesReturnHistory({ shipmentId }: SalesReturnHistoryProps) {
  const { t, formatCurrency } = useLanguage();
  const { data: history = [], isLoading, isError, refetch } = useSalesReturnHistory(shipmentId);

  const getReasonLabel = (code: string) => {
    switch (code) {
      case 'DAMAGED': return t('파손');
      case 'WRONG_ITEM': return t('오배송');
      case 'CHANGE_OF_MIND': return t('고객 변심');
      case 'DEFECT': return t('품질 불량');
      default: return t('기타');
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400 flex items-center justify-center gap-2">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {t('반품 이력을 불러오는 중...')}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 text-xs text-red-500 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4" />
          <span>{t('이력을 불러오지 못했습니다')}</span>
        </div>
        <button
          onClick={() => refetch()}
          className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:underline flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" /> {t('다시 시도')}
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
          <span>{t('반품 이력')} ({history.length}{t('건')})</span>
        </div>
      </div>

      {history.length === 0 ? (
        <p className="text-xs text-slate-400 py-2 text-center">{t('반품 이력이 없습니다.')}</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
          {history.map((entry) => {
            const dateStr = entry.created_at ? entry.created_at.slice(0, 10) : '';
            return (
              <div key={entry.returnId} className="p-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-mono text-[11px]">{dateStr}</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{entry.returnNo}</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
                    {getReasonLabel(entry.reason_code)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-600 dark:text-slate-300">
                    {entry.items.map((it) => `${it.item_name || it.item_id} ×${it.qty}`).join(', ')}
                  </span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    entry.restock
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400'
                      : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}>
                    {entry.restock ? t('재고 복귀') : t('재고 안 넣음')}
                  </span>
                  <span className="font-bold text-red-500 font-mono">
                    -{formatCurrency(entry.total_amount)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
