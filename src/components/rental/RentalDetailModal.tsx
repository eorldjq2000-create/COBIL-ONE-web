import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import type { RentalContract, RentalHistoryItem, RentalStatus } from '@/lib/rental/types';
import { RentalStatusBadge } from './RentalStatusBadge';
import { formatCurrency } from './RentalNumberFormat';
import { RentalSettlementCard } from './RentalSettlementCard';
import { X, ArrowRight, Clock } from 'lucide-react';

interface Props {
  contract: RentalContract | null;
  history: RentalHistoryItem[];
  isOpen: boolean;
  onClose: () => void;
  onTransition: (newStatus: RentalStatus, note?: string) => Promise<void>;
}

export function RentalDetailModal({ contract, history, isOpen, onClose, onTransition }: Props) {
  const { t } = useLanguage();
  const [unpaidFees, setUnpaidFees] = useState(0);
  const [damageCost, setDamageCost] = useState(0);
  const [transitionNote, setTransitionNote] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen || !contract) return null;

  const handleAction = async (newStatus: RentalStatus) => {
    setLoading(true);
    try {
      await onTransition(newStatus, transitionNote || undefined);
      setTransitionNote('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-5 shadow-xl border border-gray-200 dark:border-neutral-800">
          <div className="flex items-center justify-between border-b pb-3 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">{contract.contract_no}</h2>
              <RentalStatusBadge status={contract.status} />
            </div>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-gray-50 dark:bg-neutral-850 p-4 rounded-lg">
            <div><span className="text-gray-400">{t('자산명')}</span><p className="font-semibold text-gray-900 dark:text-white mt-0.5">{contract.asset_name}</p></div>
            <div><span className="text-gray-400">{t('거래처명')}</span><p className="font-semibold text-gray-900 dark:text-white mt-0.5">{contract.client_name}</p></div>
            <div><span className="text-gray-400">{t('월 대여료')}</span><p className="font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5">{formatCurrency(contract.monthly_fee)}</p></div>
            <div><span className="text-gray-400">{t('보증금')}</span><p className="font-semibold text-gray-900 dark:text-white mt-0.5">{formatCurrency(contract.deposit)}</p></div>
            <div><span className="text-gray-400">{t('계약 기간')}</span><p className="font-semibold text-gray-900 dark:text-white mt-0.5">{contract.start_date} ~ {contract.end_date}</p></div>
            <div><span className="text-gray-400">{t('다음 청구일')}</span><p className="font-semibold text-gray-900 dark:text-white mt-0.5">{contract.next_billing_date || '-'}</p></div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
              <ArrowRight className="w-4 h-4 text-indigo-600" />
              <span>{t('계약 상태 전이')}</span>
            </h3>

            {contract.status === 'RETURN_REQUESTED' && (
              <RentalSettlementCard
                deposit={contract.deposit}
                unpaidFees={unpaidFees}
                damageCost={damageCost}
                onUnpaidChange={setUnpaidFees}
                onDamageChange={setDamageCost}
              />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={transitionNote}
                onChange={(e) => setTransitionNote(e.target.value)}
                placeholder={t('상태 변경 사유 입력')}
                className="flex-1 text-xs border p-2 rounded-lg bg-transparent dark:border-neutral-700"
              />

              {contract.status === 'DRAFT' && (
                <>
                  <button type="button" disabled={loading} onClick={() => handleAction('ACTIVE')} className="px-3 py-2 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700">
                    {t('계약 개시 (운용중)')}
                  </button>
                  <button type="button" disabled={loading} onClick={() => handleAction('TERMINATED')} className="px-3 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700">
                    {t('계약 취소')}
                  </button>
                </>
              )}

              {contract.status === 'ACTIVE' && (
                <>
                  <button type="button" disabled={loading} onClick={() => handleAction('RETURN_REQUESTED')} className="px-3 py-2 bg-amber-600 text-white rounded-lg text-xs font-medium hover:bg-amber-700">
                    {t('회수 요청')}
                  </button>
                  <button type="button" disabled={loading} onClick={() => handleAction('TERMINATED')} className="px-3 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700">
                    {t('중도 해지')}
                  </button>
                </>
              )}

              {contract.status === 'RETURN_REQUESTED' && (
                <>
                  <button type="button" disabled={loading} onClick={() => handleAction('RETURNED')} className="px-3 py-2 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-700">
                    {t('회수 완료 (자산 복귀)')}
                  </button>
                  <button type="button" disabled={loading} onClick={() => handleAction('ACTIVE')} className="px-3 py-2 border rounded-lg text-xs font-medium hover:bg-gray-50">
                    {t('회수 철회')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-2 border-t pt-4 dark:border-neutral-800">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-gray-400" />
              <span>{t('이력 (Append-only)')}</span>
            </h3>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {history.length === 0 ? (
                <p className="text-xs text-gray-400">{t('기록된 이력이 없습니다.')}</p>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="text-xs p-2 rounded bg-gray-50 dark:bg-neutral-850 flex justify-between">
                    <div>
                      <span className="font-medium text-gray-800 dark:text-gray-200">[{h.action}]</span>
                      <span className="ml-1 text-gray-600 dark:text-gray-400">{h.note}</span>
                    </div>
                    <span className="text-gray-400 text-[11px]">{h.performed_at}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
