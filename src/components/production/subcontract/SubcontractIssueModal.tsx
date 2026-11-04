"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X } from 'lucide-react';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';
import { formatNumber } from './subcontractUtils';

interface Props {
  isOpen: boolean;
  order: SubcontractOrder | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function SubcontractIssueModal({ isOpen, order, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !order) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    const items = order.materials.map((m) => ({
      item_id: m.item_id,
      qty: quantities[m.item_id] !== undefined ? quantities[m.item_id] : (m.qty_per_unit * order.qty - m.issued_qty),
    })).filter((it) => it.qty > 0);

    if (items.length === 0) {
      setErrorMsg(t('출고할 수량을 1개 이상 입력해주세요.'));
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/production/subcontract/orders/${order.id}/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '자재 출고에 실패했습니다.');
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('사급 자재 출고 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('사급 자재 출고')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div className="text-xs text-slate-500">
              {t('외주 발주번호')}: <span className="font-semibold text-slate-700 dark:text-slate-200">{order.no}</span>
            </div>
            <div className="space-y-3">
              {order.materials.map((m) => {
                const totalNeeded = m.qty_per_unit * order.qty;
                const defaultVal = Math.max(0, totalNeeded - (m.issued_qty || 0));
                return (
                  <div key={m.item_id} className="rounded border p-3 dark:border-slate-800">
                    <div className="flex justify-between text-sm font-medium">
                      <span>{m.item_name}</span>
                      <span className="text-xs text-slate-500">
                        {t('기출고')}: {formatNumber(m.issued_qty)} / {t('총 소요')}: {formatNumber(totalNeeded)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <label className="text-xs text-slate-500">{t('출고 수량')}:</label>
                      <input
                        type="number"
                        min="1"
                        defaultValue={defaultVal}
                        onChange={(e) => {
                          setQuantities({ ...quantities, [m.item_id]: Number(e.target.value) });
                        }}
                        className="w-32 rounded border px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 border-t pt-4 dark:border-slate-800">
              <button type="button" onClick={onClose} className="rounded px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                {t('취소')}
              </button>
              <button type="submit" disabled={submitting} className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t('출고 처리 중...') : t('출고 확정')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
