'use client';

import React, { useState, useMemo } from 'react';
import { toKstDateString } from '@/lib/kst';
import type { ImportShipment } from './types';
import { formatKrw, formatForeign } from './types';
import { fxSettlement } from '@/lib/trade/imports/fxSettlement';

interface ImportSettlementTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportSettlementTab({
  t,
  shipment,
  onUpdate,
}: ImportSettlementTabProps) {
  const [settlementRate, setSettlementRate] = useState<number>(1395);
  const [settledDate, setSettledDate] = useState<string>(
    shipment.settled_at || toKstDateString()
  );
  const [bankAccount, setBankAccount] = useState<string>('103');
  const [settling, setSettling] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalForeign = useMemo(() => {
    return shipment.lines.reduce(
      (acc, l) => acc + (l.amount_foreign || l.qty * l.unit_price_foreign),
      0
    );
  }, [shipment.lines]);

  const fxCalc = useMemo(() => {
    if (!settlementRate || settlementRate <= 0) return null;
    return fxSettlement(
      shipment.fx_rate_at_po,
      settlementRate,
      totalForeign,
      shipment.currency,
      settledDate
    );
  }, [shipment.fx_rate_at_po, shipment.currency, settlementRate, totalForeign, settledDate]);

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSettling(true);
      setMsg(null);
      setErrorMsg(null);

      const res = await fetch(`/api/trade/imports/${shipment.id}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlement_rate: Number(settlementRate),
          settled_date: settledDate,
          currency: shipment.currency,
          bank_account_code: bankAccount,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || '외화 결제 실패');
      }

      onUpdate(data.shipment);
      setMsg(t('외화 결제가 완료되고 외환차손익 회계 전표가 발행되었습니다!'));
    } catch {
      setErrorMsg(t('외화 결제 처리 중 오류가 발생했습니다. (마감 월 등 회계 제약 확인)'));
    } finally {
      setSettling(false);
    }
  };

  const isClosed = shipment.status === 'CLOSED';
  const existingFx = shipment.fx_settlement;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-5">
      <div className="border-b border-gray-100 pb-3">
        <h3 className="text-base font-bold text-gray-900">{t('해외 매입채무 외화 결제 및 외환차손익')}</h3>
        <p className="text-xs text-gray-500">{t('발주 시점의 환율과 실제 지급 시점의 환율 차이에 따른 실현 외환차손익을 자동 계상합니다.')}</p>
      </div>

      {msg && <div className="p-3 bg-emerald-50 text-emerald-800 text-sm rounded-md border border-emerald-200">{msg}</div>}
      {errorMsg && <div className="p-3 bg-red-50 text-red-700 text-sm rounded-md border border-red-200">{errorMsg}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
          <span className="block text-xs text-gray-500 mb-1">{t('외화 결제 대상액')}</span>
          <span className="text-base font-bold text-gray-900 font-mono">{formatForeign(totalForeign, shipment.currency)}</span>
        </div>
        <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
          <span className="block text-xs text-gray-500 mb-1">{t('발주 기준 환율')}</span>
          <span className="text-base font-bold text-gray-900">{shipment.fx_rate_at_po} 원</span>
        </div>
        <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
          <span className="block text-xs text-gray-500 mb-1">{t('발주 시점 장부금액')}</span>
          <span className="text-base font-bold text-gray-900">{formatKrw(fxCalc?.booking_amount_krw || 0)}</span>
        </div>
      </div>

      <form onSubmit={handleSettle} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('실제 결제 환율 (원)')}</label>
            <input
              type="number"
              required
              step="any"
              min="1"
              disabled={isClosed}
              value={existingFx ? existingFx.settlement_rate : settlementRate}
              onChange={(e) => setSettlementRate(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('결제 일자')}</label>
            <input
              type="date"
              required
              disabled={isClosed}
              value={existingFx ? existingFx.settled_date : settledDate}
              onChange={(e) => setSettledDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('출금 계좌')}</label>
            <select
              disabled={isClosed}
              value={bankAccount}
              onChange={(e) => setBankAccount(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            >
              <option value="103">{t('103 보통예금')}</option>
              <option value="104">{t('104 외화예금')}</option>
            </select>
          </div>
        </div>

        {fxCalc && (
          <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg space-y-2 text-xs">
            <div className="flex justify-between items-center text-sm font-bold text-purple-900 border-b border-purple-200 pb-2">
              <span>{t('외환차손익 전표 미리보기')}</span>
              <span className={`px-2 py-0.5 rounded text-xs ${fxCalc.fx_type === 'FX_LOSS' ? 'bg-red-100 text-red-800' : fxCalc.fx_type === 'FX_GAIN' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                {fxCalc.fx_type === 'FX_LOSS' ? t('외환차손 (손실)') : fxCalc.fx_type === 'FX_GAIN' ? t('외환차익 (이익)') : t('변동 없음')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-purple-950">
              <div>{t('실제 결제 원화액')}: <span className="font-semibold">{formatKrw(fxCalc.settlement_amount_krw)}</span></div>
              <div>{t('차손익 금액')}: <span className="font-bold">{formatKrw(Math.abs(fxCalc.fx_diff_krw))}</span></div>
              <div>{t('외상매입금 (251)')}: <span className="font-semibold">{formatKrw(fxCalc.booking_amount_krw)}</span></div>
              <div>{t('회계 계정과목')}: <span className="font-semibold">{fxCalc.fx_account_code} {fxCalc.fx_type === 'FX_LOSS' ? t('외환차손') : fxCalc.fx_type === 'FX_GAIN' ? t('외환차익') : t('변동 없음')}</span></div>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={settling || isClosed || shipment.status !== 'RECEIVED'}
            className="min-h-[44px] px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-sm font-bold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed shadow"
          >
            {settling ? t('전표 발행 중...') : isClosed ? t('결제 및 전표 발행 완료됨') : t('외화 결제 및 회계 전표 발행 (CLOSED)')}
          </button>
        </div>
      </form>
    </div>
  );
}
