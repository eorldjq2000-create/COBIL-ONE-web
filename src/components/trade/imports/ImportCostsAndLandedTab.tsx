'use client';

import React, { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { v2Mutate } from '@/lib/v2/client';
import { useTradeContext } from '../TradeV2Provider';
import { useTradeWrite } from '../useTradeWrite';
import { landedCostInput, landedCostRow, parseRows } from '../tradeV2.schemas';
import { formatKrw } from './types';
import type { ImportShipment } from './types';

interface ImportCostsAndLandedTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportCostsAndLandedTab({ t, shipment, onUpdate }: ImportCostsAndLandedTabProps) {
  const messageLabels = new Map([
    ["입력값을 확인하세요", t("입력값을 확인하세요")],
    ["부대비용 등록 중 오류가 발생했습니다.", t("부대비용 등록 중 오류가 발생했습니다.")],
    ["부대비용을 저장했습니다.", t("부대비용을 저장했습니다.")],
    ["부대비용 배부 처리 중 오류가 발생했습니다.", t("부대비용 배부 처리 중 오류가 발생했습니다.")],
    ["입고원가 배부가 완료되었습니다.", t("입고원가 배부가 완료되었습니다.")],
  ]);
  const context = useTradeContext();
  const query = useV2List<unknown>('landed-costs', { limit: 200, filters: { import_shipment_id: shipment.id } }, context);
  useV2Realtime(context.companyId, ['landed_cost'], query.refetch);
  const mutation = useTradeWrite('landed-costs');

  const [values, setValues] = useState({ cost_type: '', amount_krw: '', allocation_method: 'BY_VALUE' });
  const [message, setMessage] = useState<string | null>(null);
  const [allocating, setAllocating] = useState(false);

  let rows: ReturnType<typeof landedCostRow.parse>[] = [];
  let invalid = false;
  try {
    rows = parseRows(landedCostRow, query.data ?? []);
  } catch {
    invalid = true;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.busy) return;
    setMessage(null);
    const input = landedCostInput.safeParse({ import_shipment_id: shipment.id, ...values });
    if (!input.success) {
      setMessage('입력값을 확인하세요');
      return;
    }
    const result = await mutation.write(input.data, {}, landedCostRow.parse);
    if (!result.ok) {
      setMessage('부대비용 등록 중 오류가 발생했습니다.');
      return;
    }
    setValues({ cost_type: '', amount_krw: '', allocation_method: 'BY_VALUE' });
    setMessage('부대비용을 저장했습니다.');
    void query.refetch();
  };

  const handleAllocate = async () => {
    if (allocating || rows.length === 0 || shipment.status !== 'CUSTOMS_CLEARED') return;
    setAllocating(true);
    setMessage(null);
    try {
      const targetCost = rows[0];
      const payload = {
        row_version: shipment.row_version,
        landed_cost_id: targetCost.id,
        lines: [
          {
            goods_receipt_line_id: crypto.randomUUID(),
            weight: '1.0',
            allocated_amount_krw: String(targetCost.amount_krw),
          },
        ],
      };
      const res = await v2Mutate<{ id: string; status: ImportShipment['status']; row_version: string | number }>(
        `/api/v2/trade/imports/${encodeURIComponent(shipment.id)}/allocate`,
        {
          method: 'POST',
          companyId: context.companyId,
          branchId: context.branchId,
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify(payload),
        }
      );
      setMessage('입고원가 배부가 완료되었습니다.');
      onUpdate({ ...shipment, status: (res.status ?? 'RECEIVED') as ImportShipment['status'], row_version: Number(res.row_version) });
    } catch {
      setMessage('부대비용 배부 처리 중 오류가 발생했습니다.');
    } finally {
      setAllocating(false);
    }
  };

  return (
    <div className="p-5 border rounded-lg space-y-4">
      <h3 className="font-bold text-base">{t('수입 부대비용 및 입고원가')}</h3>
      {query.loading && <p role="status">{t('불러오는 중...')}</p>}
      {(query.error || invalid) && <p role="alert">{t('부대비용 정보를 불러오지 못했습니다.')}</p>}
      {!query.loading && !query.error && !invalid && (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {rows.map((row) => (
            <li key={row.id} className="py-2 flex justify-between items-center text-sm">
              <span>{row.cost_type} · {row.allocation_method}</span>
              <span className="font-mono font-medium">{formatKrw(row.amount_krw)}</span>
            </li>
          ))}
          {rows.length === 0 && <li className="py-2 text-neutral-500 text-sm">{t('등록된 부대비용이 없습니다.')}</li>}
        </ul>
      )}
      {message && <p role="status" className="text-sm text-neutral-700">{messageLabels.get(message) ?? t('처리 중 오류가 발생했습니다')}</p>}
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('비용 항목')}</span>
          <input
            type="text"
            required
            value={values.cost_type}
            disabled={mutation.busy}
            onChange={(e) => setValues((prev) => ({ ...prev, cost_type: e.target.value }))}
            className="w-full min-h-[44px] px-3 border rounded text-sm"
            placeholder={t('예: 해상운임, 보관료')}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('금액 (원)')}</span>
          <input
            type="text"
            required
            inputMode="numeric"
            value={values.amount_krw}
            disabled={mutation.busy}
            onChange={(e) => setValues((prev) => ({ ...prev, amount_krw: e.target.value }))}
            className="w-full min-h-[44px] px-3 border rounded text-sm"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('배부 기준')}</span>
          <select
            value={values.allocation_method}
            disabled={mutation.busy}
            onChange={(e) => setValues((prev) => ({ ...prev, allocation_method: e.target.value }))}
            className="w-full min-h-[44px] px-3 border rounded text-sm"
          >
            <option value="BY_VALUE">BY_VALUE</option>
            <option value="BY_WEIGHT">BY_WEIGHT</option>
            <option value="BY_QUANTITY">BY_QUANTITY</option>
            <option value="MANUAL">MANUAL</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={mutation.busy || query.loading || Boolean(query.error) || invalid || !values.cost_type.trim() || !values.amount_krw.trim()}
          className="min-h-[44px] px-4 border rounded text-sm bg-neutral-900 text-white disabled:opacity-50"
        >
          {t('부대비용 저장')}
        </button>
      </form>
      <div className="pt-2 border-t flex items-center justify-between">
        <p className="text-xs text-neutral-500">
          {shipment.status === 'CUSTOMS_CLEARED'
            ? t('통관완료된 수입 건에 대해 등록된 부대비용을 입고원가로 배부합니다.')
            : t('통관완료(CUSTOMS_CLEARED) 상태에서 배부 실행이 가능합니다.')}
        </p>
        <button
          type="button"
          onClick={handleAllocate}
          disabled={allocating || rows.length === 0 || shipment.status !== 'CUSTOMS_CLEARED'}
          className="min-h-[44px] px-4 border rounded text-sm bg-blue-600 text-white disabled:opacity-50"
        >
          {allocating ? t('배부 실행 중...') : t('입고원가 배부 실행')}
        </button>
      </div>
    </div>
  );
}
