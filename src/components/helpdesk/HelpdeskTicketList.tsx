'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  HelpdeskCategory,
  HelpdeskPriority,
  HelpdeskStatus,
  InternalTicket,
} from '@/lib/helpdesk/types';
import HelpdeskStatusBadge from './HelpdeskStatusBadge';
import HelpdeskPriorityBadge from './HelpdeskPriorityBadge';
import HelpdeskCategoryBadge from './HelpdeskCategoryBadge';
import HelpdeskSlaIndicator from './HelpdeskSlaIndicator';

interface Props {
  tickets: InternalTicket[];
  loading: boolean;
  selectedStatus: HelpdeskStatus | 'ALL';
  onSelectStatus: (s: HelpdeskStatus | 'ALL') => void;
  selectedCategory: HelpdeskCategory | 'ALL';
  onSelectCategory: (c: HelpdeskCategory | 'ALL') => void;
  selectedPriority: HelpdeskPriority | 'ALL';
  onSelectPriority: (p: HelpdeskPriority | 'ALL') => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  onOpenIntake: () => void;
  onSelectTicket: (ticket: InternalTicket) => void;
}

const STATUS_TABS: Array<{ id: HelpdeskStatus | 'ALL'; label: string }> = [
  { id: 'ALL', label: '전체' },
  { id: 'OPEN', label: '접수' },
  { id: 'ASSIGNED', label: '배정됨' },
  { id: 'IN_PROGRESS', label: '처리중' },
  { id: 'RESOLVED', label: '해결완료' },
  { id: 'CLOSED', label: '종결' },
];

export default function HelpdeskTicketList({
  tickets, loading, selectedStatus, onSelectStatus, selectedCategory, onSelectCategory,
  selectedPriority, onSelectPriority, searchTerm, onSearchChange, onOpenIntake, onSelectTicket,
}: Props) {
  const { t } = useLanguage();
  const tr = t;

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden">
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
              {tr(tab.label)}
            </button>
          ))}
        </div>

        <button
          onClick={onOpenIntake}
          className="px-3.5 py-1.5 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 shadow-xs"
        >
          + {t('새 요청 등록')}
        </button>
      </div>

      <div className="p-3 bg-slate-50/50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
        <select
          value={selectedCategory}
          onChange={(e) => onSelectCategory(e.target.value as any)}
          className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">{t('전체 분류')}</option>
          <option value="IT_EQUIPMENT">{t('IT 장비/PC')}</option>
          <option value="SOFTWARE">{t('소프트웨어/계정')}</option>
          <option value="FACILITY">{t('시설/총무')}</option>
          <option value="HR">{t('인사/노무')}</option>
          <option value="GENERAL">{t('일반 문의')}</option>
        </select>

        <select
          value={selectedPriority}
          onChange={(e) => onSelectPriority(e.target.value as any)}
          className="border border-slate-300 rounded px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">{t('전체 우선순위')}</option>
          <option value="URGENT">{t('긴급')}</option>
          <option value="HIGH">{t('높음')}</option>
          <option value="NORMAL">{t('보통')}</option>
          <option value="LOW">{t('낮음')}</option>
        </select>

        <input
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t('티켓번호, 제목, 요청자, 담당자 검색')}
          className="border border-slate-300 rounded px-2.5 py-1.5 bg-white w-60 ml-auto"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <th className="py-2.5 px-3 font-semibold">{t('티켓 번호')}</th>
              <th className="py-2.5 px-3 font-semibold">{t('제목')}</th>
              <th className="py-2.5 px-3 font-semibold">{t('요청자')}</th>
              <th className="py-2.5 px-3 font-semibold">{t('담당자')}</th>
              <th className="py-2.5 px-3 font-semibold">{t('SLA 기한')}</th>
              <th className="py-2.5 px-3 font-semibold">{t('상태')}</th>
              <th className="py-2.5 px-3 font-semibold text-right">{t('관리')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  {t('티켓 목록을 불러오는 중입니다...')}
                </td>
              </tr>
            ) : tickets.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  {t('조회된 헬프데스크 티켓이 없습니다.')}
                </td>
              </tr>
            ) : (
              tickets.map((tkt) => (
                <tr key={tkt.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-3 font-mono font-bold text-blue-600">
                    {tkt.ticket_no}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <HelpdeskCategoryBadge category={tkt.category} />
                      <HelpdeskPriorityBadge priority={tkt.priority} />
                      <span className="font-medium text-slate-900 hover:underline cursor-pointer" onClick={() => onSelectTicket(tkt)}>
                        {tkt.title}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {tkt.requester.name} {tkt.requester.department && `(${tkt.requester.department})`}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {tkt.assignee ? tkt.assignee.name : <span className="text-slate-400">{t('미배정')}</span>}
                  </td>
                  <td className="py-2.5 px-3">
                    <HelpdeskSlaIndicator slaDue={tkt.sla_due} resolvedAt={tkt.resolved_at} />
                  </td>
                  <td className="py-2.5 px-3">
                    <HelpdeskStatusBadge status={tkt.status} />
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      onClick={() => onSelectTicket(tkt)}
                      className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded border border-blue-200"
                    >
                      {t('상세보기')}
                    </button>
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
