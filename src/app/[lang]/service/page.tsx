'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ServiceStatsPanel from '@/components/service/ServiceStatsPanel';
import ServiceList from '@/components/service/ServiceList';
import ServiceIntakeModal from '@/components/service/ServiceIntakeModal';
import ServiceDetailModal from '@/components/service/ServiceDetailModal';
import { ServiceTicket, ServiceTicketStatus, TicketStats } from '@/lib/service/types';

export default function ServicePage() {
  const { t } = useLanguage();
  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [stats, setStats] = useState<TicketStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<ServiceTicketStatus | 'ALL'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<ServiceTicket | null>(null);
  const [isIntakeOpen, setIsIntakeOpen] = useState(false);

  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      const url = selectedStatus === 'ALL'
        ? '/api/service/tickets'
        : `/api/service/tickets?status=${selectedStatus}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.tickets)) {
        setTickets(data.tickets);
      }
    } catch (err) {
      console.error('[SERVICE_PAGE] fetch tickets error:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedStatus]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/service/tickets/stats');
      const data = await res.json();
      if (data.success && data.stats) {
        setStats(data.stats);
      }
    } catch (err) {
      console.error('[SERVICE_PAGE] fetch stats error:', err);
    }
  }, []);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleCreateTicket = async (ticketData: any) => {
    const res = await fetch('/api/service/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticketData),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || t('AS 접수 등록 중 오류가 발생했습니다.'));
      return;
    }
    await fetchTickets();
    await fetchStats();
  };

  const handleAssign = async (ticketId: string, assigneeUid: string, assigneeName: string) => {
    const res = await fetch(`/api/service/tickets/${ticketId}/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assignee_uid: assigneeUid, assignee_name: assigneeName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || t('배정 처리 중 오류가 발생했습니다.'));
      return;
    }
    const data = await res.json();
    setSelectedTicket(data.ticket);
    await fetchTickets();
    await fetchStats();
  };

  const handleAddPart = async (ticketId: string, warehouseId: string, part: any) => {
    const res = await fetch(`/api/service/tickets/${ticketId}/parts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ warehouse_id: warehouseId, parts: [part] }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || t('부품 출고 중 오류가 발생했습니다.'));
      return;
    }
    const data = await res.json();
    setSelectedTicket(data.ticket);
    await fetchTickets();
  };

  const handleComplete = async (ticketId: string, laborMinutes: number, laborRate: number) => {
    const res = await fetch(`/api/service/tickets/${ticketId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ labor_minutes: laborMinutes, labor_rate: laborRate }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || t('수리 완료 처리 중 오류가 발생했습니다.'));
      return;
    }
    const data = await res.json();
    setSelectedTicket(data.ticket);
    await fetchTickets();
    await fetchStats();
  };

  const handleCharge = async (ticketId: string) => {
    const res = await fetch(`/api/service/tickets/${ticketId}/charge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (res.status === 409) {
        alert(t('해당 월의 회계 장부가 마감되어 청구할 수 없습니다.'));
      } else {
        alert(err.error || t('청구 처리 중 오류가 발생했습니다.'));
      }
      return;
    }
    const data = await res.json();
    setSelectedTicket(data.ticket);
    await fetchTickets();
    await fetchStats();
  };

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('AS·서비스 관리')}</h1>
          <p className="text-xs text-slate-500 mt-1">{t('고장 접수부터 보증 판정, 부품 출고, 수리 완료 및 유상 청구까지 통합 관리합니다.')}</p>
        </div>
      </div>

      <ServiceStatsPanel stats={stats} loading={loading} />

      <ServiceList
        tickets={tickets}
        loading={loading}
        selectedStatus={selectedStatus}
        onSelectStatus={setSelectedStatus}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onSelectTicket={setSelectedTicket}
        onOpenIntake={() => setIsIntakeOpen(true)}
      />

      <ServiceIntakeModal
        isOpen={isIntakeOpen}
        onClose={() => setIsIntakeOpen(false)}
        onSubmit={handleCreateTicket}
      />

      <ServiceDetailModal
        ticket={selectedTicket}
        isOpen={!!selectedTicket}
        onClose={() => setSelectedTicket(null)}
        onAssign={handleAssign}
        onAddPart={handleAddPart}
        onComplete={handleComplete}
        onCharge={handleCharge}
      />
    </div>
  );
}
