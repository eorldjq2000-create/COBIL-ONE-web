'use client';

import React, { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { toKstDateString } from '@/lib/kst';
import { useTradeContext } from '../TradeV2Provider';
import { useTradeWrite } from '../useTradeWrite';
import { customsInput, customsRow, parseRows } from '../tradeV2.schemas';
import TradePending from '../TradePending';
import type { ImportShipment } from './types';

interface ImportCustomsTabProps {
  t: (key: string) => string; shipment: ImportShipment; onUpdate: (updated: ImportShipment) => void;
}
export default function ImportCustomsTab({ t, shipment }: ImportCustomsTabProps) {
  const messageLabels = new Map([
    ["입력값을 확인하세요", t("입력값을 확인하세요")],
    ["통관 정보 등록 중 오류가 발생했습니다.", t("통관 정보 등록 중 오류가 발생했습니다.")],
    ["통관 신고를 저장했습니다. 선적 상태는 변경되지 않습니다.", t("통관 신고를 저장했습니다. 선적 상태는 변경되지 않습니다.")],
  ]);
  const context = useTradeContext();
  const query = useV2List<unknown>('customs-declarations', { limit: 200, filters: { import_shipment_id: shipment.id } }, context);
  useV2Realtime(context.companyId, ['customs_declaration'], query.refetch);
  const mutation = useTradeWrite('customs-declarations');
  const [values, setValues] = useState({ declaration_no: '', declared_on: toKstDateString(), hs_code: '', customs_amount_krw: '' });
  const [message, setMessage] = useState<string | null>(null);
  let rows: ReturnType<typeof customsRow.parse>[] = [];
  let invalid = false;
  try { rows = parseRows(customsRow, query.data ?? []); } catch { invalid = true; }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutation.busy) return;
    setMessage(null);
    const input = customsInput.safeParse({ import_shipment_id: shipment.id, ...values });
    if (!input.success) { setMessage('입력값을 확인하세요'); return; }
    const result = await mutation.write(input.data, {}, customsRow.parse);
    if (!result.ok) { setMessage('통관 정보 등록 중 오류가 발생했습니다.'); return; }
    setValues({ declaration_no: '', declared_on: toKstDateString(), hs_code: '', customs_amount_krw: '' });
    setMessage('통관 신고를 저장했습니다. 선적 상태는 변경되지 않습니다.');
    void query.refetch();
  };
  return <div className="p-5 border rounded-lg space-y-4">
    <h3 className="font-bold">{t('수입 통관 신고')}</h3>
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    {(query.error || invalid) && <p role="alert">{t('통관 정보를 불러오지 못했습니다.')}</p>}
    {!query.loading && !query.error && !invalid && <ul>
      {rows.map(row => <li key={row.id} className="p-2 border-b">
        {row.declaration_no} · {row.declared_on} · {row.hs_code || '—'} · {row.customs_amount_krw} {t('원')}
      </li>)}
      {rows.length === 0 && <li>{t('등록된 통관 신고가 없습니다.')}</li>}
    </ul>}
    {message && <p role="status">{messageLabels.get(message) ?? t('처리 중 오류가 발생했습니다')}</p>}
    <form onSubmit={submit} className="space-y-3">
      {([
        ['declaration_no', t('수입신고번호'), 'text'], ['declared_on', t('신고일'), 'date'],
        ['hs_code', t('HS 코드'), 'text'], ['customs_amount_krw', t('신고금액 (원)'), 'text'],
      ] as const).map(([key, label, type]) => <label key={key} className="block space-y-1">
        <span>{label}</span>
        <input type={type} required={key !== 'hs_code'} value={values[key]} disabled={mutation.busy}
          inputMode={key === 'customs_amount_krw' ? 'numeric' : undefined}
          onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))}
          className="w-full min-h-[44px] px-3 border rounded" />
      </label>)}
      <button type="submit" disabled={mutation.busy || query.loading || Boolean(query.error) || invalid} className="min-h-[44px] px-4 border rounded">{t('통관 신고 저장')}</button>
    </form>
    <TradePending t={t} message="관세청 조회·세액 상세·통관 상태 확정은 준비 중입니다." />
  </div>;
}
