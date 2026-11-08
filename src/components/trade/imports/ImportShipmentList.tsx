'use client';

import React from 'react';
import type { ImportShipment, ImportShipmentStatus } from './types';
import ImportStatusBadge, { importStatuses, importStatusLabel } from './ImportStatusBadge';

interface ImportShipmentListProps {
  t: (key: string) => string;
  list: ImportShipment[];
  loading: boolean;
  statusFilter: ImportShipmentStatus | 'ALL';
  onStatusFilter: (status: ImportShipmentStatus | 'ALL') => void;
  keyword: string;
  onKeyword: (kw: string) => void;
  onSelectShipment: (id: string) => void;
  onOpenCreate: () => void;
}

export default function ImportShipmentList(props: ImportShipmentListProps) {
  const { t, list, loading } = props;
  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-3">
        <h1 className="text-xl font-bold">{t('수입관리')}</h1>
        <button type="button" onClick={props.onOpenCreate} className="min-h-[44px] px-4 bg-blue-600 text-white rounded">{t('수입 건 등록')}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {(['ALL', ...Object.keys(importStatuses)] as (ImportShipmentStatus | 'ALL')[]).map(status => (
          <button key={status} type="button" aria-pressed={props.statusFilter === status} onClick={() => props.onStatusFilter(status)}
            className="min-h-[44px] px-3 border rounded aria-pressed:bg-blue-100">
            {status === 'ALL' ? t('전체') : importStatusLabel(status, t)}
          </button>
        ))}
        <input aria-label={t('수입 검색')} placeholder={t('관리번호, 공급사, 선박·항공편 검색')} value={props.keyword}
          onChange={event => props.onKeyword(event.target.value)} className="min-h-[44px] px-3 border rounded" />
      </div>
      {loading ? <p role="status">{t('데이터를 불러오는 중입니다...')}</p> : (
        <div className="overflow-x-auto border rounded">
          <table className="min-w-full text-sm text-left">
            <thead><tr>{[t('관리번호'), t('공급사'), t('인코텀즈'), t('선박·항공편'), t('선적일'), t('도착일'), t('상태')].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={7} className="p-4">{t('조회된 수입 건이 없습니다.')}</td></tr>}
              {list.map(shipment => (
                <tr key={shipment.id} className="border-t">
                  <td className="p-3"><button type="button" className="min-h-[44px] text-blue-700 underline" onClick={() => props.onSelectShipment(shipment.id)}>{shipment.document_no}</button></td>
                  <td className="p-3">{shipment.supplier_name || t('거래처명 확인 필요')}</td>
                  <td className="p-3">{shipment.incoterm || '—'}</td>
                  <td className="p-3">{shipment.vessel_or_flight || '—'}</td>
                  <td className="p-3">{shipment.shipped_on || '—'}</td>
                  <td className="p-3">{shipment.arrived_on || '—'}</td>
                  <td className="p-3"><ImportStatusBadge status={shipment.status} t={t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
