"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X } from 'lucide-react';
import { SubcontractMaterialFormRows, type FormMaterial } from './SubcontractMaterialFormRows';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function SubcontractOrderCreateModal({ isOpen, onClose, onSuccess }: Props) {
  const { t } = useLanguage();
  const [subcontractorName, setSubcontractorName] = useState('');
  const [subcontractorId, setSubcontractorId] = useState('');
  const [processName, setProcessName] = useState('도금');
  const [itemName, setItemName] = useState('');
  const [itemId, setItemId] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [qty, setQty] = useState('100');
  const [unitPrice, setUnitPrice] = useState('1200');
  const [dueDate, setDueDate] = useState('');
  const [sourceWarehouseId] = useState('wh-main');
  const [materials, setMaterials] = useState<FormMaterial[]>([
    { item_id: 'mat-01', item_name: '강판 2T', sku_code: 'STL-2T', qty_per_unit: 1 },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/production/subcontract/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subcontractor_id: subcontractorId || `sub-${Date.now()}`,
          subcontractor_name: subcontractorName || '대한도금',
          process_name: processName,
          item_id: itemId || `prod-${Date.now()}`,
          item_name: itemName || '브래킷A',
          sku_code: skuCode || 'BRK-A',
          qty: Number(qty),
          unit_price: Number(unitPrice),
          source_warehouse_id: sourceWarehouseId,
          due_date: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          materials,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '외주 발주 생성에 실패했습니다.');
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('외주 발주 생성 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('신규 외주 발주 등록')}</h3>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg && <div className="rounded bg-rose-50 p-2 text-sm text-rose-600">{errorMsg}</div>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('외주처명')}</label>
                <input
                  type="text"
                  required
                  value={subcontractorName}
                  onChange={(e) => {
                    setSubcontractorName(e.target.value);
                    if (!subcontractorId) setSubcontractorId(`sub-${e.target.value}`);
                  }}
                  placeholder={t('외주처명을 입력하세요')}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('공정명')}</label>
                <input
                  type="text"
                  required
                  value={processName}
                  onChange={(e) => setProcessName(e.target.value)}
                  placeholder={t('공정명을 입력하세요')}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('가공품명')}</label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => {
                    setItemName(e.target.value);
                    if (!skuCode) setSkuCode(e.target.value);
                  }}
                  placeholder={t('가공품명을 입력하세요')}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('발주 수량')}</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('가공 단가')}</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('납기일')}</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1 w-full rounded border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <SubcontractMaterialFormRows materials={materials} onChange={setMaterials} />

            <div className="flex justify-end gap-2 border-t pt-4 dark:border-slate-800">
              <button type="button" onClick={onClose} className="rounded px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                {t('취소')}
              </button>
              <button type="submit" disabled={submitting} className="rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t('저장 중...') : t('발주 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
