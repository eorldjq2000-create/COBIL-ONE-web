"use client";

import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { parseSerialInputList } from '@/components/inventory/serials/serialLedger.logic';

interface ShipmentSerialModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipment: any;
  onConfirm: (serialsMap: Record<string, string[]>) => Promise<void>;
  submitting: boolean;
}

export function ShipmentSerialModal({
  isOpen,
  onClose,
  shipment,
  onConfirm,
  submitting,
}: ShipmentSerialModalProps) {
  const { t } = useLanguage();
  const [inputs, setInputs] = useState<Record<string, string>>({});

  if (!isOpen || !shipment) return null;

  const lines = Array.isArray(shipment.lines) ? shipment.lines : [];

  const handleInputChange = (itemKey: string, val: string) => {
    setInputs((prev) => ({ ...prev, [itemKey]: val }));
  };

  const handleConfirm = async () => {
    const serialsMap: Record<string, string[]> = {};
    for (const line of lines) {
      const key = line.item_key || line.item_id || line.itemId || line.sales_order_line_id || line.id;
      const serialList = parseSerialInputList(inputs[key] || '');
      if (serialList.length > 0) {
        serialsMap[key] = serialList;
      }
    }
    await onConfirm(serialsMap);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('출하 시리얼 번호 입력')}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            <p className="text-xs text-slate-500">
              {t('시리얼 관리 품목의 경우 출하할 시리얼 번호를 수량에 맞게 입력해 주세요 (줄바꿈 또는 쉼표 구분).')}
            </p>

            {lines.map((line: any) => {
              const key = line.item_key || line.item_id || line.itemId || line.sales_order_line_id || line.id;
              const qty = Number(line.quantity || line.qty || 1);
              const lotLabel = line.lot_no || line.lot_id;
              return (
                <div key={key} className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between items-center text-sm font-semibold">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-800 dark:text-slate-200">{line.item_name || line.item_code || key}</span>
                      {lotLabel && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          LOT: {lotLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-indigo-600 dark:text-indigo-400 font-mono">
                      {qty}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={inputs[key] || ''}
                    onChange={(e) => handleInputChange(key, e.target.value)}
                    placeholder={t('시리얼 번호 입력')}
                    className="w-full p-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              {t('취소')}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {t('확정')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
