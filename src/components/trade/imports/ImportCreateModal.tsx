'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useTradeParties } from '../useTradeParties';
import { useTradeWrite } from '../useTradeWrite';
import { shipmentInput, shipmentRow, partyName } from '../tradeV2.schemas';
import TradePending from '../TradePending';
import ShipmentFields, { emptyShipmentFields } from './ShipmentFields';
import type { ImportShipment } from './types';

interface ImportCreateModalProps {
  t: (key: string) => string; isOpen: boolean; onClose: () => void;
  onCreated: (shipment: ImportShipment) => void;
}

export default function ImportCreateModal({ t, isOpen, onClose, onCreated }: ImportCreateModalProps) {
  const [supplierId, setSupplierId] = useState('');
  const [values, setValues] = useState(emptyShipmentFields);
  const [error, setError] = useState(false);
  const parties = useTradeParties(isOpen);
  const mutation = useTradeWrite('import-shipments');
  if (!isOpen) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.busy) return;
    setError(false);
    const input = shipmentInput.safeParse({ supplier_id: supplierId, ...values });
    if (!input.success || !parties.rows.some(party => party.id === supplierId)) { setError(true); return; }
    const result = await mutation.write(input.data, {}, shipmentRow.parse);
    if (!result.ok) { setError(true); return; }
    const created = shipmentRow.parse(result.value);
    onCreated({ ...created, supplier_name: partyName(parties.rows, created.supplier_id) });
    onClose();
  };

  return <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form role="dialog" aria-modal="true" aria-labelledby="import-create-title" onSubmit={submit}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 bg-white rounded-lg space-y-4">
        <h2 id="import-create-title" className="text-lg font-bold">{t('신규 수입 등록')}</h2>
        {(error || parties.failed) && <p role="alert">{t('수입 건 등록에 실패했습니다. 입력값과 거래처 조회 상태를 확인하세요.')}</p>}
        <label className="block space-y-1">
          <span>{t('공급사')}</span>
          <select required value={supplierId} disabled={mutation.busy || parties.loading || parties.failed}
            onChange={event => setSupplierId(event.target.value)} className="w-full min-h-[44px] border rounded px-3">
            <option value="">{t('공급사를 선택하세요')}</option>
            {parties.rows.map(party => <option key={party.id} value={party.id}>{party.trade_name || party.legal_name}</option>)}
          </select>
        </label>
        <ShipmentFields t={t} values={values} onChange={setValues} disabled={mutation.busy} />
        <TradePending t={t} message="발주·품목·환율·B/L·도착예정일 연결은 준비 중입니다." />
        <div className="flex justify-end gap-2">
          <button type="button" disabled={mutation.busy} onClick={onClose} className="min-h-[44px] px-4 border rounded">{t('취소')}</button>
          <button type="submit" disabled={mutation.busy || parties.loading || parties.failed} className="min-h-[44px] px-4 bg-blue-600 text-white rounded">
            {mutation.busy ? t('등록 중...') : t('수입 건 등록')}
          </button>
        </div>
      </form>
    </div>
  </ModalPortal>;
}
