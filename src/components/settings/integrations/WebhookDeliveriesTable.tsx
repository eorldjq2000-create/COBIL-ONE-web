import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { WebhookDeliveryItem } from './useWebhooks';

export interface WebhookDeliveriesTableProps {
  deliveries: WebhookDeliveryItem[];
  onResend: (deliveryId: string) => Promise<{ ok: boolean; error?: string }>;
}

export function WebhookDeliveriesTable({ deliveries, onResend }: WebhookDeliveriesTableProps) {
  const { t } = useLanguage();
  const [resendingId, setResendingId] = useState<string | null>(null);

  const handleResendClick = async (deliveryId: string) => {
    setResendingId(deliveryId);
    try {
      await onResend(deliveryId);
    } finally {
      setResendingId(null);
    }
  };

  if (deliveries.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-700 rounded-lg">
        {t('전송 이력이 없습니다.')}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-700 rounded-lg">
      <table className="w-full text-left text-xs">
        <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
          <tr>
            <th className="px-3 py-2.5 font-medium">{t('전송 ID')}</th>
            <th className="px-3 py-2.5 font-medium">{t('이벤트')}</th>
            <th className="px-3 py-2.5 font-medium">{t('상태')}</th>
            <th className="px-3 py-2.5 font-medium">{t('시도 횟수')}</th>
            <th className="px-3 py-2.5 font-medium">{t('응답 코드')}</th>
            <th className="px-3 py-2.5 font-medium">{t('전송 일시')}</th>
            <th className="px-3 py-2.5 font-medium text-right">{t('재전송')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700/60 text-zinc-800 dark:text-zinc-200">
          {deliveries.map((d) => (
            <tr key={d.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-750/30">
              <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-500">{d.id}</td>
              <td className="px-3 py-2.5 font-mono text-[11px]">
                {d.type === 'sales_order.confirmed' && <span>{t('주문 확정')}</span>}
                {d.type === 'shipment.created' && <span>{t('출고 생성')}</span>}
                {d.type === 'inventory.adjusted' && <span>{t('재고 조정')}</span>}
                {d.type === 'approval.completed' && <span>{t('결재 완료')}</span>}
                {d.type === 'tax_invoice.registered' && <span>{t('세금계산서 등록')}</span>}
                {d.type === 'webhook.test' && <span>{t('테스트 전송')}</span>}
                {!['sales_order.confirmed', 'shipment.created', 'inventory.adjusted', 'approval.completed', 'tax_invoice.registered', 'webhook.test'].includes(d.type) && (
                  <span>{d.type}</span>
                )}
              </td>
              <td className="px-3 py-2.5">
                {d.status === 'DELIVERED' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-medium">
                    {t('전송 성공')}
                  </span>
                )}
                {d.status === 'RETRY' && (
                  <div className="flex flex-col gap-0.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 font-medium inline-block w-fit">
                      {t('재시도 대기')}
                    </span>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400">
                      {t('다음 재시도: 내일 09:00')}
                    </span>
                  </div>
                )}
                {d.status === 'DEAD' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 font-medium">
                    {t('실패')}
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5 text-zinc-500">{d.attempts}</td>
              <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                {d.last_status ?? '-'}
              </td>
              <td className="px-3 py-2.5 text-zinc-500 text-[11px]">
                {d.created_at ? d.created_at.slice(0, 19).replace('T', ' ') : '-'}
              </td>
              <td className="px-3 py-2.5 text-right">
                <button
                  type="button"
                  disabled={resendingId === d.id}
                  onClick={() => handleResendClick(d.id)}
                  className="text-xs text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 disabled:opacity-50 transition"
                >
                  {resendingId === d.id ? t('재전송 중...') : t('재전송')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default WebhookDeliveriesTable;
