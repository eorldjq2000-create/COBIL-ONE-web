'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  AssignTicketInput,
  CloseTicketInput,
  CreateTicketInput,
  HelpdeskCategory,
  HelpdeskFaq,
  HelpdeskPriority,
  HelpdeskStatus,
  InternalTicket,
  TicketStats,
} from '@/lib/helpdesk/types';
import HelpdeskStatsPanel from './HelpdeskStatsPanel';
import HelpdeskTicketList from './HelpdeskTicketList';
import HelpdeskIntakeModal from './HelpdeskIntakeModal';
import HelpdeskDetailModal from './HelpdeskDetailModal';
import HelpdeskFaqAccordion from './HelpdeskFaqAccordion';

export default function HelpdeskMain() {
  const { t } = useLanguage();
  const [tickets, setTickets] = useState<InternalTicket[]>([]);
  const [stats, setStats] = useState<TicketStats>({
    total: 0, open: 0, assigned: 0, in_progress: 0, resolved: 0, closed: 0, breached: 0,
  });
  const [faqs, setFaqs] = useState<HelpdeskFaq[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedStatus, setSelectedStatus] = useState<HelpdeskStatus | 'ALL'>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<HelpdeskCategory | 'ALL'>('ALL');
  const [selectedPriority, setSelectedPriority] = useState<HelpdeskPriority | 'ALL'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedTicket, setSelectedTicket] = useState<InternalTicket | null>(null);
  const [isIntakeOpen, setIsIntakeOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (selectedStatus !== 'ALL') q.set('status', selectedStatus);
      if (selectedCategory !== 'ALL') q.set('category', selectedCategory);
      if (selectedPriority !== 'ALL') q.set('priority', selectedPriority);
      if (searchTerm.trim()) q.set('search', searchTerm.trim());

      const [resTickets, resStats, resFaqs] = await Promise.all([
        fetch(`/api/helpdesk/tickets?${q.toString()}`).then((r) => r.json()),
        fetch('/api/helpdesk/stats').then((r) => r.json()),
        fetch('/api/helpdesk/faq').then((r) => r.json()),
      ]);

      if (resTickets.success) setTickets(resTickets.tickets || []);
      if (resStats.success) setStats(resStats.stats);
      if (resFaqs.success) setFaqs(resFaqs.faqs || []);
    } catch (err) {
      console.error('[HD-2] loadData error:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, selectedCategory, selectedPriority, searchTerm]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateTicket = async (input: CreateTicketInput) => {
    const res = await fetch('/api/helpdesk/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '티켓 등록에 실패했습니다.');
    await loadData();
  };

  const handleAssign = async (id: string, input: AssignTicketInput) => {
    const res = await fetch(`/api/helpdesk/tickets/${id}/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '담당자 배정에 실패했습니다.');
    if (json.ticket) setSelectedTicket(json.ticket);
    await loadData();
  };

  const handleStatusChange = async (id: string, status: HelpdeskStatus, note?: string) => {
    const res = await fetch(`/api/helpdesk/tickets/${id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '상태 변경에 실패했습니다.');
    if (json.ticket) setSelectedTicket(json.ticket);
    await loadData();
  };

  const handleCloseTicket = async (id: string, input: CloseTicketInput) => {
    const res = await fetch(`/api/helpdesk/tickets/${id}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '티켓 종결에 실패했습니다.');
    if (json.ticket) setSelectedTicket(json.ticket);
    await loadData();
  };

  const handleAddComment = async (id: string, content: string, isInternal: boolean) => {
    const res = await fetch(`/api/helpdesk/tickets/${id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, is_internal: isInternal }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '댓글 등록에 실패했습니다.');
    if (json.ticket) setSelectedTicket(json.ticket);
    await loadData();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t('사내 헬프데스크')}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('IT, 소프트웨어, 시설 및 총무 업무 요청을 접수하고 실시간 SLA를 모니터링합니다.')}
          </p>
        </div>
      </div>

      <HelpdeskStatsPanel stats={stats} />

      <HelpdeskTicketList
        tickets={tickets}
        loading={loading}
        selectedStatus={selectedStatus}
        onSelectStatus={setSelectedStatus}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedPriority={selectedPriority}
        onSelectPriority={setSelectedPriority}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onOpenIntake={() => setIsIntakeOpen(true)}
        onSelectTicket={setSelectedTicket}
      />

      <HelpdeskFaqAccordion faqs={faqs} />

      <HelpdeskIntakeModal
        isOpen={isIntakeOpen}
        onClose={() => setIsIntakeOpen(false)}
        onSubmit={handleCreateTicket}
      />

      <HelpdeskDetailModal
        ticket={selectedTicket}
        isOpen={!!selectedTicket}
        onClose={() => setSelectedTicket(null)}
        onAssign={handleAssign}
        onStatusChange={handleStatusChange}
        onCloseTicket={handleCloseTicket}
        onAddComment={handleAddComment}
      />
    </div>
  );
}
