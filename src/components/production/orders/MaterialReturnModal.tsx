"use client";

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface MaterialItem {
  name: string;
  required_qty: number;
  unit?: string;
}

interface ReturnedMaterialItem {
  name: string;
  qty: number;
}

interface MaterialReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: {
    id: string;
    product_name?: string;
    warehouse_name?: string;
    required_materials?: MaterialItem[];
    returned_materials?: ReturnedMaterialItem[];
  } | null;
  onReturn: (orderId: string, items: { name: string; qty: number }[]) => Promise<void>;
  isSubmitting?: boolean;
}

export default function MaterialReturnModal({
  isOpen,
  onClose,
  order,
  onReturn,
  isSubmitting = false,
}: MaterialReturnModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (order) {
      setReturnQtys({});
    }
  }, [order]);

  if (!isOpen || !order || !mounted) return null;

  const materials = order.required_materials || [];
  const existingReturns = order.returned_materials || [];

  const getPrevReturned = (name: string) => {
    return existingReturns.filter(r => r.name === name).reduce((sum, r) => sum + Number(r.qty || 0), 0);
  };

  const getRemaining = (mat: MaterialItem) => {
    const prev = getPrevReturned(mat.name);
    return Math.max(0, mat.required_qty - prev);
  };

  const handleQtyChange = (name: string, val: number, max: number) => {
    const clamped = Math.max(0, Math.min(val, max));
    setReturnQtys(prev => ({ ...prev, [name]: clamped }));
  };

  const itemsToReturn = Object.entries(returnQtys)
    .filter(([_, qty]) => qty > 0)
    .map(([name, qty]) => ({ name, qty }));

  const hasItemsToReturn = itemsToReturn.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasItemsToReturn || isSubmitting) return;
    await onReturn(order.id, itemsToReturn);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-lg w-full shadow-2xl border border-gray-100 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base">{t('자재 반납 등록')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 bg-gray-50 dark:bg-neutral-800 rounded-xl">
            <div className="text-xs text-gray-500">{t('생산 품목')}</div>
            <div className="font-bold text-gray-900 dark:text-gray-100">{order.product_name}</div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-gray-500">{t('소요 자재별 반납 수량 입력')}</div>
            {materials.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-400">{t('등록된 소요 자재가 없습니다.')}</div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {materials.map((mat) => {
                  const remaining = getRemaining(mat);
                  const prevReturned = getPrevReturned(mat.name);
                  const currentInput = returnQtys[mat.name] || 0;
                  return (
                    <div key={mat.name} className="p-3 border rounded-xl bg-gray-50/50 dark:bg-neutral-800/50 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="font-bold text-xs text-gray-800 dark:text-gray-200">{mat.name}</div>
                        <div className="text-[11px] text-gray-400">
                          {t('소요:')} {mat.required_qty} | {t('기반납:')} {prevReturned} | {t('반납가능:')} <strong className="text-indigo-600">{remaining}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="0"
                          max={remaining}
                          disabled={remaining <= 0}
                          value={currentInput}
                          onChange={(e) => handleQtyChange(mat.name, parseInt(e.target.value) || 0, remaining)}
                          className="w-20 px-2 py-1.5 border rounded-lg text-xs font-bold text-right bg-white dark:bg-neutral-900 disabled:opacity-40"
                        />
                        <span className="text-xs text-gray-500">{mat.unit || 'EA'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
              disabled={!hasItemsToReturn || isSubmitting}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              {isSubmitting ? t('반납 처리 중...') : t('자재 반납 완료')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
