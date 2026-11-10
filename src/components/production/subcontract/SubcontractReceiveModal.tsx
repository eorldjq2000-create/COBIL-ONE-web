"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { X, ArrowDownToLine, AlertCircle } from 'lucide-react';
import type { SubcontractOrderSummary } from './SubcontractOrderList';

interface Props {
  isOpen: boolean;
  order: (SubcontractOrderSummary & { row_version?: string | number }) | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const generateUuid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : '11111111-1111-4111-8111-111111111111';

export function SubcontractReceiveModal({ isOpen, order, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || undefined;

  const [receivedOn, setReceivedOn] = useState(new Date().toISOString().slice(0, 10));
  const [quantity, setQuantity] = useState('1');
  const [warehouseId] = useState('');
  const [locationId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !order) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    const targetWarehouse = warehouseId || order.subcontractor_id;
    const targetLocation = locationId || order.id;

    try {
      await v2Fetch('/api/v2/production/subcontract', {
        method: 'POST',
        companyId,
        body: JSON.stringify({
          action: 'receive',
          id: order.id,
          row_version: String(order.row_version ?? '1'),
          line_id: generateUuid(),
          source_id: order.id,
          warehouse_id: targetWarehouse,
          location_id: targetLocation,
          lot_id: null,
          serial_id: null,
          quantity: String(quantity),
          occurred_on: receivedOn,
        }),
      });
      toast.success(t('가공품 입고가 완료되었습니다.'));
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('가공품 입고 중 오류가 발생했습니다.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('가공품 입고')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && (
              <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <div className="font-semibold text-slate-700 dark:text-slate-300">
                {order.document_no} ({order.subcontractor_name})
              </div>
              <div className="mt-1 text-slate-500">
                {t('발주일자')}: {order.order_date}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('입고일자')}</label>
              <input
                type="date"
                aria-label={t('입고일자')}
                value={receivedOn}
                onChange={(e) => setReceivedOn(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('입고수량')}</label>
              <input
                type="number"
                aria-label={t('입고수량')}
                min="0.000001"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 w-full rounded border p-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                required
              />
            </div>

            <div className="flex justify-end gap-2 border-t pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting || !quantity || Number(quantity) <= 0}
                className="flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
              >
                <ArrowDownToLine className="h-4 w-4" />
                {submitting ? t('입고 확인 중...') : t('입고 확인')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
