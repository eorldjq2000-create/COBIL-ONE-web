"use client";

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle, AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ProductionCompleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: {
    id: string;
    product_name?: string;
    planned_qty?: number;
    target_qty?: number;
    quantity?: number;
    warehouse_name?: string;
  } | null;
  onComplete: (orderId: string, goodQty: number, defectQty: number) => Promise<void>;
  isSubmitting?: boolean;
}

export default function ProductionCompleteModal({
  isOpen,
  onClose,
  order,
  onComplete,
  isSubmitting = false,
}: ProductionCompleteModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  const planned = Number(order?.planned_qty ?? order?.target_qty ?? order?.quantity ?? 0);
  const [goodQty, setGoodQty] = useState<number>(planned);
  const [defectQty, setDefectQty] = useState<number>(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (order) {
      const p = Number(order.planned_qty ?? order.target_qty ?? order.quantity ?? 0);
      setGoodQty(p);
      setDefectQty(0);
    }
  }, [order]);

  if (!isOpen || !order || !mounted) return null;

  const totalQty = goodQty + defectQty;
  const isOverLimit = totalQty > planned * 2;
  const isInvalid = goodQty < 0 || defectQty < 0 || isOverLimit || (goodQty === 0 && defectQty === 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInvalid || isSubmitting) return;
    await onComplete(order.id, goodQty, defectQty);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full shadow-2xl border border-gray-100 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-green-600" />
            <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base">{t('생산 완료 등록')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 bg-gray-50 dark:bg-neutral-800 rounded-xl space-y-1">
            <div className="text-xs text-gray-500">{t('생산 품목')}</div>
            <div className="font-bold text-gray-900 dark:text-gray-100">{order.product_name}</div>
            <div className="text-xs text-gray-500">
              {t('계획수량:')} <strong className="text-indigo-600">{planned}{t('개')}</strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t('양품 수량')}</label>
              <input
                type="number"
                min="0"
                value={goodQty}
                onChange={(e) => setGoodQty(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-green-700 dark:text-green-400 bg-white dark:bg-neutral-900"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{t('불량 수량')}</label>
              <input
                type="number"
                min="0"
                value={defectQty}
                onChange={(e) => setDefectQty(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-red-600 dark:text-red-400 bg-white dark:bg-neutral-900"
                required
              />
            </div>
          </div>

          <div className="p-3 border rounded-xl bg-gray-50/50 dark:bg-neutral-800/50 flex justify-between items-center text-xs">
            <span className="text-gray-500">{t('총 실적 합계')}</span>
            <span className="font-bold text-gray-900 dark:text-gray-100">
              {totalQty} {t('개')} {planned > 0 && `(${(totalQty / planned * 100).toFixed(0)}%)`}
            </span>
          </div>

          {isOverLimit && (
            <div className="flex items-center gap-1.5 p-2.5 bg-red-50 text-red-600 rounded-xl text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('실적 합계는 계획 수량의 2배를 초과할 수 없습니다.')}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isInvalid || isSubmitting}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              {isSubmitting ? t('처리 중...') : t('생산 완료')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
