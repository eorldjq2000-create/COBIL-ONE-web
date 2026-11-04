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

export function SubcontractReceiveModal({ isOpen, order, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const [goodQty, setGoodQty] = useState('');
  const [defectQty, setDefectQty] = useState('0');
  const [losses, setLosses] = useState<Record<string, number>>({});
  const [requestQms, setRequestQms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !order) return null;

  const remainingOrder = Math.max(0, order.qty - ((order.received_qty || 0) + (order.defect_qty || 0)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    const parsedGood = Number(goodQty);
    const parsedDefect = Number(defectQty || 0);

    if (parsedGood <= 0 && parsedDefect <= 0) {
      setErrorMsg(t('양품 또는 불량 수량을 1개 이상 입력해주세요.'));
      setSubmitting(false);
      return;
    }

    if (parsedGood + parsedDefect > remainingOrder) {
      setErrorMsg(t('발주 잔여 수량을 초과하여 입고할 수 없습니다.'));
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/production/subcontract/orders/${order.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          good_qty: parsedGood,
          defect_qty: parsedDefect,
          loss_by_material: losses,
          request_qms_inspection: requestQms,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '가공품 입고에 실패했습니다.');
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('가공품 입고 처리 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('가공품 도착 및 입고')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div className="flex justify-between text-xs text-slate-500">
              <span>{t('가공품')}: <strong className="text-slate-700 dark:text-slate-200">{order.item_name}</strong></span>
              <span>{t('잔여 발주량')}: <strong className="text-blue-600">{formatNumber(remainingOrder)}</strong></span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('양품 수량')}</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={goodQty}
                  onChange={(e) => setGoodQty(e.target.value)}
                  placeholder={formatNumber(remainingOrder)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('불량 수량')}</label>
                <input
                  type="number"
                  min="0"
                  value={defectQty}
                  onChange={(e) => setDefectQty(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            {order.materials.length > 0 && (
              <div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('자재별 추가 손실량(선택)')}</span>
                <div className="mt-1 space-y-1.5 rounded border p-2 text-xs dark:border-slate-800">
                  {order.materials.map((m) => (
                    <div key={m.item_id} className="flex items-center justify-between">
                      <span>{m.item_name}</span>
                      <input
                        type="number"
                        min="0"
                        defaultValue="0"
                        onChange={(e) => setLosses({ ...losses, [m.item_id]: Number(e.target.value) })}
                        className="w-20 rounded border px-2 py-0.5 text-right text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="qms-check"
                checked={requestQms}
                onChange={(e) => setRequestQms(e.target.checked)}
                className="rounded border-slate-300"
              />
              <label htmlFor="qms-check" className="text-xs text-slate-700 dark:text-slate-300">
                {t('입고 검사 생성(QMS 연동)')}
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t pt-4 dark:border-slate-800">
              <button type="button" onClick={onClose} className="rounded px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                {t('취소')}
              </button>
              <button type="submit" disabled={submitting} className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {submitting ? t('입고 처리 중...') : t('입고 확정')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
