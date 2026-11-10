'use client';

import React, { useState, useRef } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { toKstDateString } from '@/lib/kst';
import { v2Mutate } from '@/lib/v2/client';
import { useTradeContext } from '../TradeV2Provider';
import { customsInput, customsRow, parseRows } from '../tradeV2.schemas';
import type { ImportShipment } from './types';

interface ImportCustomsTabProps {
  t: (key: string) => string; shipment: ImportShipment; onUpdate: (updated: ImportShipment) => void;
}
export default function ImportCustomsTab({ t, shipment, onUpdate }: ImportCustomsTabProps) {
  const messageLabels = new Map([
    ["입력값을 확인하세요", t("입력값을 확인하세요")],
    ["통관 정보 등록 중 오류가 발생했습니다.", t("통관 정보 등록 중 오류가 발생했습니다.")],
    ["통관 신고 및 확정이 완료되었습니다.", t("통관 신고 및 확정이 완료되었습니다.")],
  ]);
  const context = useTradeContext();
  const query = useV2List<unknown>('customs-declarations', { limit: 200, filters: { import_shipment_id: shipment.id } }, context);
  useV2Realtime(context.companyId, ['customs_declaration'], query.refetch);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState({ declaration_no: '', declared_on: toKstDateString(), hs_code: '', customs_amount_krw: '' });
  const [message, setMessage] = useState<string | null>(null);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  let rows: ReturnType<typeof customsRow.parse>[] = [];
  let invalid = false;
  try { rows = parseRows(customsRow, query.data ?? []); } catch { invalid = true; }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    const input = customsInput.safeParse({ import_shipment_id: shipment.id, ...values });
    if (!input.success) { setMessage('입력값을 확인하세요'); return; }
    setBusy(true);
    try {
      const payload = {
        row_version: shipment.row_version,
        declaration_no: values.declaration_no.trim(),
        declared_on: values.declared_on,
        ...(values.hs_code.trim() ? { hs_code: values.hs_code.trim() } : {}),
        customs_amount_krw: values.customs_amount_krw.trim(),
      };
      const method = 'POST';
      const path = `/api/v2/trade/imports/${encodeURIComponent(shipment.id)}/customs`;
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
      setValues({ declaration_no: '', declared_on: toKstDateString(), hs_code: '', customs_amount_krw: '' });
      setMessage('통관 신고 및 확정이 완료되었습니다.');
      onUpdate({ ...shipment, status: (res.status ?? 'CUSTOMS_CLEARED') as ImportShipment['status'], row_version: Number(res.row_version) });
      void query.refetch();
    } catch {
      setMessage('통관 정보 등록 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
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
        <input type={type} required={key !== 'hs_code'} value={values[key]} disabled={busy}
          inputMode={key === 'customs_amount_krw' ? 'numeric' : undefined}
          onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))}
          className="w-full min-h-[44px] px-3 border rounded" />
      </label>)}
      <button type="submit" disabled={busy || query.loading || Boolean(query.error) || invalid} className="min-h-[44px] px-4 border rounded">{t('통관 신고 저장')}</button>
    </form>
  </div>;
}
