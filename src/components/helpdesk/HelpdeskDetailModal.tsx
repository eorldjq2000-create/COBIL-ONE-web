'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  AssignTicketInput,
  CloseTicketInput,
  HelpdeskStatus,
  InternalTicket,
} from '@/lib/helpdesk/types';
import HelpdeskStatusBadge from './HelpdeskStatusBadge';
import HelpdeskPriorityBadge from './HelpdeskPriorityBadge';
import HelpdeskCategoryBadge from './HelpdeskCategoryBadge';
import HelpdeskSlaIndicator from './HelpdeskSlaIndicator';
import HelpdeskCommentSection from './HelpdeskCommentSection';
import HelpdeskCloseSection from './HelpdeskCloseSection';
import { formatWon } from './formatters';

interface Props {
  ticket: InternalTicket | null;
  isOpen: boolean;
  onClose: () => void;
  onAssign: (id: string, input: AssignTicketInput) => Promise<void>;
  onStatusChange: (id: string, status: HelpdeskStatus, note?: string) => Promise<void>;
  onCloseTicket: (id: string, input: CloseTicketInput) => Promise<void>;
  onAddComment: (id: string, content: string, isInternal: boolean) => Promise<void>;
}

export default function HelpdeskDetailModal({
  ticket, isOpen, onClose, onAssign, onStatusChange, onCloseTicket, onAddComment,
}: Props) {
  const { t } = useLanguage();
  const [assignName, setAssignName] = useState('');
  const [showAssignInput, setShowAssignInput] = useState(false);
  const [rating, setRating] = useState(5);
  const [showCloseSection, setShowCloseSection] = useState(false);
  const [costAmount, setCostAmount] = useState<number>(0);
  const [costDesc, setCostDesc] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  if (!isOpen || !ticket) return null;

  const handleAssign = async () => {
    if (!assignName.trim()) return;
    setActionLoading(true);
    try {
      await onAssign(ticket.id, {
        assignee_uid: `uid_${assignName.trim()}`,
        assignee_name: assignName.trim(),
      });
      setShowAssignInput(false);
      setAssignName('');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCloseSubmit = async () => {
    setActionLoading(true);
    try {
      const costItems = costAmount > 0 ? [{ description: costDesc.trim() || '정산 비용', amount: costAmount }] : [];
      await onCloseTicket(ticket.id, { satisfaction: { rating }, cost_items: costItems });
      setShowCloseSection(false);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-slate-200">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                {ticket.ticket_no}
              </span>
              <HelpdeskCategoryBadge category={ticket.category} />
              <HelpdeskPriorityBadge priority={ticket.priority} />
              <HelpdeskStatusBadge status={ticket.status} />
            </div>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold text-sm">✕</button>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">{ticket.title}</h2>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded text-xs text-slate-600">
                <div><span className="text-slate-400">{t('요청자')}:</span> {ticket.requester.name} ({ticket.requester.department || '-'})</div>
                <div><span className="text-slate-400">{t('담당자')}:</span> {ticket.assignee?.name || t('미배정')}</div>
                <div><span className="text-slate-400">{t('SLA 기한')}:</span> <HelpdeskSlaIndicator slaDue={ticket.sla_due} resolvedAt={ticket.resolved_at} /></div>
              </div>
            </div>

            <div className="bg-slate-50/50 p-3 rounded border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
              {ticket.content}
            </div>

            {ticket.total_cost && ticket.total_cost > 0 ? (
              <div className="bg-blue-50/60 p-2.5 rounded border border-blue-200 text-xs flex justify-between items-center text-blue-900">
                <span>{t('정산 및 청구 금액')} (VAT 포함)</span>
                <span className="font-bold font-mono">{formatWon(ticket.total_cost)}</span>
              </div>
            ) : null}

            {ticket.satisfaction && (
              <div className="bg-emerald-50 p-2.5 rounded border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <span>{t('만족도 평점')}:</span>
                <span className="text-amber-500 font-bold">{'★'.repeat(ticket.satisfaction.rating)}</span>
                {ticket.satisfaction.feedback && <span className="text-slate-600">({ticket.satisfaction.feedback})</span>}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              {ticket.status === 'OPEN' && (
                <>
                  <button onClick={() => setShowAssignInput(!showAssignInput)} className="px-3 py-1 bg-indigo-600 text-white rounded text-xs font-medium hover:bg-indigo-700">
                    {t('담당 배정')}
                  </button>
                  <button onClick={() => onStatusChange(ticket.id, 'IN_PROGRESS')} className="px-3 py-1 bg-amber-600 text-white rounded text-xs font-medium hover:bg-amber-700">
                    {t('처리 시작')}
                  </button>
                  <button onClick={() => onStatusChange(ticket.id, 'CANCELLED')} className="px-3 py-1 bg-slate-200 text-slate-700 rounded text-xs font-medium hover:bg-slate-300">
                    {t('취소')}
                  </button>
                </>
              )}
              {ticket.status === 'ASSIGNED' && (
                <>
                  <button onClick={() => onStatusChange(ticket.id, 'IN_PROGRESS')} className="px-3 py-1 bg-amber-600 text-white rounded text-xs font-medium hover:bg-amber-700">
                    {t('처리 시작')}
                  </button>
                  <button onClick={() => setShowAssignInput(!showAssignInput)} className="px-3 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded text-xs font-medium">
                    {t('담당자 변경')}
                  </button>
                </>
              )}
              {ticket.status === 'IN_PROGRESS' && (
                <button onClick={() => onStatusChange(ticket.id, 'RESOLVED')} className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-medium hover:bg-emerald-700">
                  {t('해결 완료')}
                </button>
              )}
              {ticket.status === 'RESOLVED' && (
                <>
                  <button onClick={() => setShowCloseSection(!showCloseSection)} className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700">
                    {t('종결 및 만족도 평가')}
                  </button>
                  <button onClick={() => onStatusChange(ticket.id, 'REOPENED')} className="px-3 py-1 bg-purple-600 text-white rounded text-xs font-medium hover:bg-purple-700">
                    {t('재오픈')}
                  </button>
                </>
              )}
              {ticket.status === 'REOPENED' && (
                <button onClick={() => onStatusChange(ticket.id, 'IN_PROGRESS')} className="px-3 py-1 bg-amber-600 text-white rounded text-xs font-medium hover:bg-amber-700">
                  {t('처리 재개')}
                </button>
              )}
            </div>

            {showAssignInput && (
              <div className="p-3 bg-indigo-50 rounded border border-indigo-200 flex items-center gap-2">
                <input
                  type="text"
                  value={assignName}
                  onChange={(e) => setAssignName(e.target.value)}
                  placeholder={t('배정할 담당자 이름을 입력하세요 (예: 김IT)')}
                  className="text-xs border border-indigo-300 rounded px-2.5 py-1 flex-1 bg-white"
                />
                <button onClick={handleAssign} disabled={actionLoading || !assignName.trim()} className="px-3 py-1 bg-indigo-600 text-white rounded text-xs font-medium hover:bg-indigo-700 disabled:opacity-50">
                  {t('배정 저장')}
                </button>
              </div>
            )}

            {showCloseSection && (
              <HelpdeskCloseSection
                rating={rating} setRating={setRating}
                costAmount={costAmount} setCostAmount={setCostAmount}
                costDesc={costDesc} setCostDesc={setCostDesc}
                onSubmit={handleCloseSubmit} loading={actionLoading}
              />
            )}

            <HelpdeskCommentSection
              comments={ticket.comments || []}
              onAddComment={(content, isInternal) => onAddComment(ticket.id, content, isInternal)}
            />
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
