'use client';

import React, { useState } from 'react';
import { useTradeWrite } from '../useTradeWrite';
import { shipmentPatch, shipmentRow } from '../tradeV2.schemas';
import ShipmentFields from './ShipmentFields';
import type { ImportShipment } from './types';

interface ImportShipmentTabProps {
  t: (key: string) => string; shipment: ImportShipment; onUpdate: (updated: ImportShipment) => void;
}
export default function ImportShipmentTab({ t, shipment, onUpdate }: ImportShipmentTabProps) {
  const messageLabels = new Map([
    ["입력값을 확인하세요", t("입력값을 확인하세요")],
    ["다른 사람이 먼저 고쳤습니다. 목록을 새로 불러온 뒤 다시 고치세요", t("다른 사람이 먼저 고쳤습니다. 목록을 새로 불러온 뒤 다시 고치세요")],
    ["선적 정보 저장 중 오류가 발생했습니다.", t("선적 정보 저장 중 오류가 발생했습니다.")],
    ["선적 정보가 저장되었습니다.", t("선적 정보가 저장되었습니다.")],
    ["선적 처리 중 오류가 발생했습니다.", t("선적 처리 중 오류가 발생했습니다.")],
    ["선적 완료 처리되었습니다.", t("선적 완료 처리되었습니다.")],
  ]);
  const [values, setValues] = useState({
    incoterm: shipment.incoterm ?? '', vessel_or_flight: shipment.vessel_or_flight ?? '',
    shipped_on: shipment.shipped_on ?? '', arrived_on: shipment.arrived_on ?? '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const mutation = useTradeWrite('import-shipments');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.busy) return;
    setMessage(null);
    const input = shipmentPatch.safeParse({ ...values, row_version: shipment.row_version });
    if (!input.success) { setMessage('입력값을 확인하세요'); return; }
    const result = await mutation.write(input.data, { id: shipment.id, method: 'PATCH' }, shipmentRow.parse);
    if (!result.ok) {
      setMessage(result.code === 'VERSION_CONFLICT' ? '다른 사람이 먼저 고쳤습니다. 목록을 새로 불러온 뒤 다시 고치세요' : '선적 정보 저장 중 오류가 발생했습니다.');
      return;
    }
    onUpdate({ ...shipmentRow.parse(result.value), supplier_name: shipment.supplier_name });
    setMessage('선적 정보가 저장되었습니다.');
  };
  const handleShip = async () => {
    if (mutation.busy || shipment.status !== 'PLANNED') return;
    setMessage(null);
    const result = await mutation.write({ from: shipment.status, to: 'SHIPPED' }, { id: shipment.id, method: 'POST', action: 'transition' }, shipmentRow.parse);
    if (!result.ok) {
      setMessage('선적 처리 중 오류가 발생했습니다.');
      return;
    }
    onUpdate({ ...shipmentRow.parse(result.value), supplier_name: shipment.supplier_name });
    setMessage('선적 완료 처리되었습니다.');
  };
  return <div className="space-y-4">
    <form onSubmit={save} className="p-5 border rounded-lg space-y-4">
      <h3 className="font-bold">{t('선적 기본정보')}</h3>
      {message && <p role="status">{messageLabels.get(message) ?? t('처리 중 오류가 발생했습니다')}</p>}
      <ShipmentFields t={t} values={values} onChange={setValues} disabled={mutation.busy || shipment.status !== 'PLANNED'} />
      <div className="flex gap-2">
        <button type="submit" disabled={mutation.busy || shipment.status !== 'PLANNED'} className="min-h-[44px] px-4 border rounded">
          {mutation.busy ? t('저장 중...') : t('정보 저장')}
        </button>
        {shipment.status === 'PLANNED' && (
          <button type="button" onClick={handleShip} disabled={mutation.busy} className="min-h-[44px] px-4 bg-blue-600 text-white rounded">
            {mutation.busy ? t('처리 중...') : t('선적 완료 처리')}
          </button>
        )}
      </div>
    </form>
  </div>;
}
