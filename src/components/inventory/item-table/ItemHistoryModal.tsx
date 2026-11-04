import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, History, TrendingUp, AlertCircle, Loader2 } from 'lucide-react';
import { useItemHistory, toHistoryRows } from '@/hooks/item/useItemHistory';
import { formatKstDateTime } from '@/lib/kst';
import type { Item } from '@/hooks/useItemTable';

interface ItemHistoryModalProps {
  item: Item | null;
  listId: string;
  onClose: () => void;
  t: (key: string) => string;
}

export function ItemHistoryModal({ item, listId, onClose, t }: ItemHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'transactions' | 'prices'>('transactions');
  const { data, loading, error } = useItemHistory(listId, item?.item_id);

  if (!item || typeof document === 'undefined') return null;

  const rows = toHistoryRows(data?.transactions || []);
  const priceHistory = data?.price_history || [];

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div
        className={
          'bg-white dark:bg-neutral-900 w-full max-w-3xl rounded-2xl shadow-2xl ' +
          'overflow-hidden border border-neutral-200 dark:border-neutral-800 ' +
          'flex flex-col max-h-[85vh] animate-in zoom-in-95'
        }
      >
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                {item.item_name} {t('품목 이력')}
              </h3>
            </div>
            <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              <span>{t('현재 수량')}: </span>
              <span className="font-extrabold text-blue-600 dark:text-blue-400 font-mono">
                {Number(item.quantity ?? 0).toLocaleString()} {item.unit || '개'}
              </span>
            </div>
          </div>
          <button onClick={onClose} aria-label={t('닫기')} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100/60 dark:bg-neutral-950/40 px-5 shrink-0">
          <button
            onClick={() => setActiveTab('transactions')}
            className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'transactions'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {t('입출고 내역')} ({rows.length})
          </button>
          <button
            onClick={() => setActiveTab('prices')}
            className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'prices'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            {t('단가 변경')} ({priceHistory.length})
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 text-xs">
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-neutral-400">
              <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
              <span>{t('이력을 불러오는 중...')}</span>
            </div>
          )}
          {!loading && error && (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-red-500">
              <AlertCircle className="w-6 h-6" />
              <span>{t('이력을 불러오지 못했습니다.')}</span>
            </div>
          )}
          {!loading && !error && activeTab === 'transactions' && (
            rows.length === 0 ? (
              <div className="py-12 text-center text-neutral-400">{t('이력 내역이 없습니다.')}</div>
            ) : (
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto"><table className="w-full text-left whitespace-nowrap">
                  <thead className="bg-neutral-50 dark:bg-neutral-800/60 font-bold text-neutral-500 border-b border-neutral-200 dark:border-neutral-800">
                    <tr>
                      <th className="p-2.5">{t('일시')}</th>
                      <th className="p-2.5 text-center">{t('구분')}</th>
                      <th className="p-2.5 text-right">{t('수량')}</th>
                      <th className="p-2.5 text-center">{t('변동 내역')}</th>
                      <th className="p-2.5 text-center">{t('사유')}</th>
                      <th className="p-2.5">{t('메모')}</th>
                      <th className="p-2.5 text-center">{t('담당자')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {rows.map((r) => (
                      <tr key={r.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                        <td className="p-2.5 text-neutral-600 dark:text-neutral-300 font-mono">{r.date}</td>
                        <td className="p-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.type === 'IN'
                              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400'
                              : 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                          }`}>
                            {r.type === 'IN' ? t('입고') : t('출고')}
                          </span>
                        </td>
                        <td className={`p-2.5 text-right font-mono font-bold ${
                          r.type === 'IN' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}>
                          {r.quantityDisplay}
                        </td>
                        <td className="p-2.5 text-center font-mono text-neutral-500">{r.changeDisplay}</td>
                        <td className="p-2.5 text-center">
                          <span className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 rounded text-[10px]">
                            {r.reasonLabel === '-' ? '-' : t(r.reasonLabel)}
                          </span>
                        </td>
                        <td className="p-2.5 text-neutral-700 dark:text-neutral-300 max-w-[150px] truncate" title={r.memo}>
                          {r.memo}
                        </td>
                        <td className="p-2.5 text-center text-neutral-500">{r.manager}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            )
          )}
          {!loading && !error && activeTab === 'prices' && (
            priceHistory.length === 0 ? (
              <div className="py-12 text-center text-neutral-400">{t('단가 변경 내역이 없습니다.')}</div>
            ) : (
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto"><table className="w-full text-left whitespace-nowrap">
                  <thead className="bg-neutral-50 dark:bg-neutral-800/60 font-bold text-neutral-500 border-b border-neutral-200 dark:border-neutral-800">
                    <tr>
                      <th className="p-2.5">{t('일시')}</th>
                      <th className="p-2.5 text-right">{t('이전 단가')}</th>
                      <th className="p-2.5 text-right">{t('새 단가')}</th>
                      <th className="p-2.5 text-center">{t('변경자')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {priceHistory.map((p, idx) => (
                      <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                        <td className="p-2.5 text-neutral-600 dark:text-neutral-300 font-mono">
                          {p.changed_at ? formatKstDateTime(p.changed_at) : '-'}
                        </td>
                        <td className="p-2.5 text-right font-mono text-neutral-400">
                          {(p.prev_price ?? p.old_price) != null
                            ? `${Number(p.prev_price ?? p.old_price).toLocaleString()} 원`
                            : '-'}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-blue-600 dark:text-blue-400">
                          {Number(p.price ?? p.new_price ?? 0).toLocaleString()} 원
                        </td>
                        <td className="p-2.5 text-center text-neutral-500">{p.changed_by || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            )
          )}
        </div>

        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold"
          >
            {t('닫기')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
