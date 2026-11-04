'use client';

import React, { useState } from 'react';
import { toKstDateString } from '@/lib/kst';
import type { ImportShipment, ImportCostItem, LandedCostAllocationMethod } from './types';
import ImportLandedPreviewTable from './ImportLandedPreviewTable';

interface ImportCostsAndLandedTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportCostsAndLandedTab({
  t,
  shipment,
  onUpdate,
}: ImportCostsAndLandedTabProps) {
  const [costs, setCosts] = useState<ImportCostItem[]>(
    shipment.costs && shipment.costs.length > 0
      ? shipment.costs
      : [{ type: 'FREIGHT', amount_krw: 420000, description: '해상 운임' }]
  );
  const [method, setMethod] = useState<LandedCostAllocationMethod>(
    shipment.allocation_method || 'VALUE'
  );
  const [savingCosts, setSavingCosts] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleAddCost = () => {
    setCosts((prev) => [...prev, { type: 'OTHER', amount_krw: 0, description: '' }]);
  };

  const handleCostChange = (idx: number, field: keyof ImportCostItem, val: any) => {
    setCosts((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: val } : c)));
  };

  const handleRemoveCost = (idx: number) => {
    setCosts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveCosts = async () => {
    try {
      setSavingCosts(true);
      setMsg(null);
      const res = await fetch(`/api/trade/imports/${shipment.id}/costs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ costs, allocation_method: method }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '저장 실패');
      onUpdate(data.shipment);
      setMsg(t('부대비용 및 입고원가 배분이 성공적으로 갱신되었습니다.'));
    } catch {
      setMsg(t('부대비용 저장 중 오류가 발생했습니다.'));
    } finally {
      setSavingCosts(false);
    }
  };

  const handleReceiveStock = async () => {
    try {
      setReceiving(true);
      setMsg(null);
      const today = toKstDateString();
      const res = await fetch(`/api/trade/imports/${shipment.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received_date: today }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '입고 실패');
      onUpdate(data.shipment);
      setMsg(t('재고 입고가 완료되고 품목 이동평균단가가 성공적으로 반영되었습니다!'));
    } catch {
      setMsg(t('입고 처리 중 오류가 발생했습니다.'));
    } finally {
      setReceiving(false);
    }
  };

  const totalCosts = costs.reduce((acc, c) => acc + (Number(c.amount_krw) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-gray-900">{t('부대비용 설정 및 배분 기준')}</h3>
            <p className="text-xs text-gray-500">{t('운임·보험료 등 부대비용을 품목별 금액, 수량 또는 중량 비례로 배분합니다.')}</p>
          </div>
          <button
            type="button"
            onClick={handleAddCost}
            className="min-h-[44px] px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium rounded-lg"
          >
            {t('+ 비용 항목 추가')}
          </button>
        </div>

        {msg && <div className="p-3 bg-blue-50 text-blue-700 text-sm rounded-md border border-blue-200">{msg}</div>}

        <div className="space-y-2">
          {costs.map((c, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <select
                value={c.type}
                onChange={(e) => handleCostChange(idx, 'type', e.target.value)}
                className="min-h-[44px] px-3 py-1.5 border border-gray-300 rounded-md text-xs"
              >
                <option value="FREIGHT">{t('운임 (FREIGHT)')}</option>
                <option value="INSURANCE">{t('보험료 (INSURANCE)')}</option>
                <option value="OTHER">{t('기타 부대비용 (OTHER)')}</option>
              </select>
              <input
                type="number"
                min="0"
                value={c.amount_krw}
                onChange={(e) => handleCostChange(idx, 'amount_krw', Number(e.target.value))}
                placeholder={t('금액 (원)')}
                className="min-h-[44px] w-36 px-3 py-1.5 border border-gray-300 rounded-md text-xs font-medium text-right"
              />
              <input
                type="text"
                value={c.description || ''}
                onChange={(e) => handleCostChange(idx, 'description', e.target.value)}
                placeholder={t('비고/적요')}
                className="min-h-[44px] flex-1 px-3 py-1.5 border border-gray-300 rounded-md text-xs"
              />
              <button
                type="button"
                onClick={() => handleRemoveCost(idx)}
                className="min-h-[44px] px-2 text-red-500 hover:text-red-700 text-xs"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-4 text-xs font-medium text-gray-700">
            <span>{t('배분 방식')}:</span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input type="radio" name="alloc" value="VALUE" checked={method === 'VALUE'} onChange={() => setMethod('VALUE')} />
              <span>{t('금액 비례 (기본)')}</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input type="radio" name="alloc" value="QTY" checked={method === 'QTY'} onChange={() => setMethod('QTY')} />
              <span>{t('수량 비례')}</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input type="radio" name="alloc" value="WEIGHT" checked={method === 'WEIGHT'} onChange={() => setMethod('WEIGHT')} />
              <span>{t('중량 비례')}</span>
            </label>
          </div>

          <button
            type="button"
            disabled={savingCosts}
            onClick={handleSaveCosts}
            className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            {savingCosts ? t('계산 중...') : t('부대비용 저장 및 배분 갱신')}
          </button>
        </div>
      </div>

      <ImportLandedPreviewTable t={t} shipment={shipment} totalCosts={totalCosts} />

      <div className="flex justify-end pt-3">
        <button
          type="button"
          disabled={receiving || shipment.status !== 'CLEARED'}
          onClick={handleReceiveStock}
          className="min-h-[44px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed shadow"
        >
          {receiving ? t('입고 처리 중...') : shipment.status === 'RECEIVED' || shipment.status === 'CLOSED' ? t('입고 완료됨') : t('배분 단가로 입고 (이동평균 반영)')}
        </button>
      </div>
    </div>
  );
}
