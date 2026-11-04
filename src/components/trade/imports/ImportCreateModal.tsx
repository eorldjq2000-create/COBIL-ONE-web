'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import type { ImportShipment } from './types';

interface ImportCreateModalProps {
  t: (key: string) => string;
  isOpen: boolean;
  onClose: () => void;
  onCreated: (shipment: ImportShipment) => void;
}

export default function ImportCreateModal({
  t,
  isOpen,
  onClose,
  onCreated,
}: ImportCreateModalProps) {
  const [supplierName, setSupplierName] = useState('ACME Global Corp');
  const [supplierId] = useState('SUPP-ACME-001');
  const [poNo, setPoNo] = useState('PO-2026-US01');
  const [currency, setCurrency] = useState('USD');
  const [fxRate, setFxRate] = useState(1380);
  const [blNo, setBlNo] = useState('');
  const [eta, setEta] = useState('');
  const [itemName, setItemName] = useState('센서A');
  const [qty, setQty] = useState(1000);
  const [unitPrice, setUnitPrice] = useState(10);
  const [weightKg, setWeightKg] = useState(200);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const payload = {
        po_ids: poNo ? [poNo] : [],
        supplier_id: supplierId || 'SUPP-DEFAULT',
        supplier_name: supplierName,
        currency,
        fx_rate_at_po: Number(fxRate),
        bl_no: blNo || undefined,
        eta: eta || undefined,
        lines: [{
          item_id: 'item-sensor-a',
          item_name: itemName,
          qty: Number(qty),
          unit_price_foreign: Number(unitPrice),
          weight_kg: Number(weightKg) || undefined,
        }],
      };

      const res = await fetch('/api/trade/imports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '등록 실패');
      onCreated(data.shipment);
      onClose();
    } catch {
      setErrorMsg(t('수입 건 등록에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
        <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden border border-gray-200">
          <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
            <h2 className="text-lg font-bold text-gray-900">{t('신규 수입 등록')}</h2>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1 min-h-[44px] min-w-[44px]">✕</button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-3">
            {errorMsg && <div className="p-3 bg-red-50 text-red-700 text-sm rounded-md">{errorMsg}</div>}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('공급사명')}</label>
                <input type="text" required value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('발주번호')}</label>
                <input type="text" value={poNo} onChange={(e) => setPoNo(e.target.value)} className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('통화')}</label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm">
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="JPY">JPY</option>
                  <option value="CNY">CNY</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('발주 환율 (원)')}</label>
                <input type="number" required step="any" value={fxRate} onChange={(e) => setFxRate(Number(e.target.value))} className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('B/L 번호')}</label>
                <input type="text" value={blNo} onChange={(e) => setBlNo(e.target.value)} placeholder="MSKU..." className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">{t('도착예정일')}</label>
                <input type="date" value={eta} onChange={(e) => setEta(e.target.value)} className="w-full min-h-[44px] px-3 py-1.5 border rounded-md text-sm" />
              </div>
            </div>

            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-2">
              <span className="block text-xs font-semibold text-gray-800">{t('기본 수입 품목')}</span>
              <div className="grid grid-cols-3 gap-2">
                <input type="text" required value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={t('품목명')} className="min-h-[44px] px-2 py-1 border rounded-md text-sm" />
                <input type="number" required min="1" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder={t('수량')} className="min-h-[44px] px-2 py-1 border rounded-md text-sm" />
                <input type="number" required step="any" min="0" value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} placeholder={t('외화 단가')} className="min-h-[44px] px-2 py-1 border rounded-md text-sm" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-gray-200">
              <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 border rounded-lg text-sm">{t('취소')}</button>
              <button type="submit" disabled={submitting} className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
                {submitting ? t('등록 중...') : t('수입 건 등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
