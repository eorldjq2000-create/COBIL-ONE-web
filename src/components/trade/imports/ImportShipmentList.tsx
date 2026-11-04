'use client';

import React from 'react';
import type { ImportShipment, ImportShipmentStatus } from './types';
import ImportStatusBadge from './ImportStatusBadge';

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

function getStatusTabLabel(key: ImportShipmentStatus | 'ALL', t: (k: string) => string): string {
  switch (key) {
    case 'ALL': return t('전체');
    case 'ORDERED': return t('발주완료');
    case 'SHIPPED': return t('선적완료');
    case 'ARRIVED': return t('도착완료');
    case 'CLEARED': return t('통관완료');
    case 'RECEIVED': return t('입고완료');
    case 'CLOSED': return t('정산마감');
    default: return '';
  }
}

export default function ImportShipmentList({
  t,
  list,
  loading,
  statusFilter,
  onStatusFilter,
  keyword,
  onKeyword,
  onSelectShipment,
  onOpenCreate,
}: ImportShipmentListProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">{t('수입관리')}</h1>
          <p className="text-sm text-gray-500">{t('해외 발주부터 선적·통관·부대비용 배분 및 외환 결제까지 추적합니다.')}</p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="min-h-[44px] inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg shadow-sm"
        >
          {t('수입 건 등록')}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row justify-between gap-3 border-b border-gray-200 pb-3">
        <div className="flex flex-wrap gap-1">
          {(['ALL', 'ORDERED', 'SHIPPED', 'ARRIVED', 'CLEARED', 'RECEIVED', 'CLOSED'] as const).map((tabKey) => {
            const active = statusFilter === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => onStatusFilter(tabKey)}
                className={`min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  active
                    ? 'bg-blue-100 text-blue-800'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {getStatusTabLabel(tabKey, t)}
              </button>
            );
          })}
        </div>
        <div className="w-full sm:w-64">
          <input
            type="text"
            value={keyword}
            onChange={(e) => onKeyword(e.target.value)}
            placeholder={t('관리번호, 공급사, B/L 검색')}
            className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-gray-600 font-medium">
              <tr>
                <th className="px-4 py-3 text-left">{t('관리번호')}</th>
                <th className="px-4 py-3 text-left">{t('공급사')}</th>
                <th className="px-4 py-3 text-center">{t('통화')}</th>
                <th className="px-4 py-3 text-left">{t('B/L 번호')}</th>
                <th className="px-4 py-3 text-center">{t('도착예정일')}</th>
                <th className="px-4 py-3 text-center">{t('상태')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    {t('데이터를 불러오는 중입니다...')}
                  </td>
                </tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    {t('조회된 수입 건이 없습니다.')}
                  </td>
                </tr>
              ) : (
                list.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => onSelectShipment(item.id)}
                    className="hover:bg-blue-50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-blue-600">
                      {item.shipment_no}
                    </td>
                    <td className="px-4 py-3 text-gray-900">
                      {item.supplier_name}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-gray-700">
                      {item.currency}
                    </td>
                    <td className="px-4 py-3 font-mono text-gray-700">
                      {item.bl_no || '-'}
                    </td>
                    <td className="px-4 py-3 text-center text-gray-600">
                      {item.eta || '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <ImportStatusBadge status={item.status} t={t} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
