'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ServiceTicket, ServiceTicketStatus } from '@/lib/service/types';
import ServiceStatusBadge from './ServiceStatusBadge';
import WarrantyBadge from './WarrantyBadge';

interface ServiceListProps {
  tickets: ServiceTicket[];
  loading: boolean;
  selectedStatus: ServiceTicketStatus | 'ALL';
  onSelectStatus: (status: ServiceTicketStatus | 'ALL') => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  onSelectTicket: (ticket: ServiceTicket) => void;
  onOpenIntake: () => void;
}

const STATUS_TABS: Array<{ id: ServiceTicketStatus | 'ALL'; label: string }> = [
  { id: 'ALL', label: '전체' },
  { id: 'RECEIVED', label: '접수' },
  { id: 'ASSIGNED', label: '배정' },
  { id: 'IN_REPAIR', label: '수리 중' },
  { id: 'DONE', label: '완료' },
  { id: 'CLOSED', label: '종결' },
];

export default function ServiceList({
  tickets, loading, selectedStatus, onSelectStatus, searchTerm, onSearchChange, onSelectTicket, onOpenIntake,
}: ServiceListProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => onSelectStatus(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                selectedStatus === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t(tab.label)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('번호, 거래처, 품목, 시리얼 검색')}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs w-56"
          />
          <button
            onClick={onOpenIntake}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold flex items-center gap-1 shadow-sm"
          >
            <span>+</span>
            <span>{t('접수 등록')}</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-600">
          <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase">
            <tr>
              <th className="px-4 py-3">{t('번호')}</th>
              <th className="px-4 py-3">{t('거래처')}</th>
              <th className="px-4 py-3">{t('품목')}</th>
              <th className="px-4 py-3">{t('시리얼')}</th>
              <th className="px-4 py-3">{t('보증')}</th>
              <th className="px-4 py-3">{t('담당자')}</th>
              <th className="px-4 py-3">{t('상태')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-slate-400">
                  {t('AS 목록을 불러오는 중...')}
                </td>
              </tr>
            ) : tickets.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-slate-400">
                  {t('해당 조건의 AS 티켓이 없습니다.')}
                </td>
              </tr>
            ) : (
              tickets.map((tkt) => (
                <tr
                  key={tkt.id}
                  onClick={() => onSelectTicket(tkt)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 font-mono font-medium text-slate-900">
                    {tkt.no}
                    {tkt.is_recurrent && (
                      <span className="ml-1.5 text-[10px] text-rose-600 font-bold">[{t('재발')}]</span>
                    )}
                  </td>
                  <td className="px-4 py-3">{tkt.client_name || tkt.client_id}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{tkt.item_name || tkt.item_id}</td>
                  <td className="px-4 py-3 font-mono">{tkt.serial || '-'}</td>
                  <td className="px-4 py-3">
                    <WarrantyBadge status={tkt.warranty} />
                  </td>
                  <td className="px-4 py-3">{tkt.assignee_name || tkt.assignee_uid || t('미배정')}</td>
                  <td className="px-4 py-3">
                    <ServiceStatusBadge status={tkt.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
