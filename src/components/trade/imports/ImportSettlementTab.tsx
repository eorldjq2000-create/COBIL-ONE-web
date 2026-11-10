'use client';

import React, { useState, useRef } from 'react';
import { toKstDateString } from '@/lib/kst';
import { v2Mutate } from '@/lib/v2/client';
import { useTradeContext } from '../TradeV2Provider';
import type { ImportShipment } from './types';

interface ImportSettlementTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportSettlementTab({ t, shipment, onUpdate }: ImportSettlementTabProps) {
  const context = useTradeContext();
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState({
    currency_code: 'USD',
    amount: '',
    exchange_rate: '',
    exchange_rate_source: '서울외국환중개',
    exchange_rate_date: toKstDateString(),
    settled_on: toKstDateString(),
  });
  const [message, setMessage] = useState<string | null>(null);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const messageLabels = new Map([
    ['입력값을 확인하세요', t('입력값을 확인하세요')],
    ['외화 정산 처리 중 오류가 발생했습니다.', t('외화 정산 처리 중 오류가 발생했습니다.')],
    ['외화 결제가 완료되었습니다.', t('외화 결제가 완료되었습니다.')],
  ]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || shipment.status !== 'RECEIVED') return;
    if (!values.amount.trim() || !values.exchange_rate.trim()) {
      setMessage('입력값을 확인하세요');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const payload = {
        row_version: shipment.row_version,
        currency_code: values.currency_code.trim().toUpperCase(),
        amount: values.amount.trim(),
        exchange_rate: values.exchange_rate.trim(),
        exchange_rate_source: values.exchange_rate_source.trim(),
        exchange_rate_date: values.exchange_rate_date,
        settled_on: values.settled_on,
      };
      const method = 'POST';
      const path = `/api/v2/trade/imports/${encodeURIComponent(shipment.id)}/settle`;
      const body = JSON.stringify(payload);
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }
      const res = await v2Mutate<{ id: string; status: ImportShipment['status']; row_version: string | number }>(
        path,
        {
          method,
          companyId: context.companyId,
          branchId: context.branchId,
          headers: { 'Idempotency-Key': idemRef.current.key },
          body,
        }
      );
      idemRef.current = null;
      setMessage('외화 결제가 완료되었습니다.');
      onUpdate({ ...shipment, status: (res.status ?? 'SETTLED') as ImportShipment['status'], row_version: Number(res.row_version) });
    } catch {
      setMessage('외화 정산 처리 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const isReceived = shipment.status === 'RECEIVED';
  const isSettled = shipment.status === 'SETTLED';

  return (
    <div className="p-5 border rounded-lg space-y-4">
      <h3 className="font-bold text-base">{t('외화 결제 및 정산')}</h3>
      {isSettled && <p role="status" className="text-sm text-green-700">{t('외화 정산이 마감된 수입 건입니다.')}</p>}
      {!isReceived && !isSettled && (
        <p className="text-sm text-neutral-500">{t('입고 완료(RECEIVED) 상태에서만 외화 결제가 가능합니다.')}</p>
      )}
      {message && <p role="status" className="text-sm text-neutral-700">{messageLabels.get(message) ?? t('처리 중 오류가 발생했습니다')}</p>}

      <form onSubmit={submit} className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('통화 코드')}</span>
            <input
              type="text"
              required
              maxLength={3}
              value={values.currency_code}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, currency_code: e.target.value.toUpperCase() }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm uppercase"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('외화 결제 금액')}</span>
            <input
              type="text"
              required
              inputMode="decimal"
              value={values.amount}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, amount: e.target.value }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm"
              placeholder="0.00"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('적용 환율')}</span>
            <input
              type="text"
              required
              inputMode="decimal"
              value={values.exchange_rate}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, exchange_rate: e.target.value }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm"
              placeholder="1350.00"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('환율 고시처')}</span>
            <input
              type="text"
              required
              value={values.exchange_rate_source}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, exchange_rate_source: e.target.value }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('환율 기준일')}</span>
            <input
              type="date"
              required
              value={values.exchange_rate_date}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, exchange_rate_date: e.target.value }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('결제일자')}</span>
            <input
              type="date"
              required
              value={values.settled_on}
              disabled={busy || !isReceived}
              onChange={(e) => setValues((prev) => ({ ...prev, settled_on: e.target.value }))}
              className="w-full min-h-[44px] px-3 border rounded text-sm"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={busy || !isReceived}
          className="min-h-[44px] px-4 border rounded text-sm bg-blue-600 text-white disabled:opacity-50"
        >
          {busy ? t('처리 중...') : t('외화 결제 실행')}
        </button>
      </form>
    </div>
  );
}
