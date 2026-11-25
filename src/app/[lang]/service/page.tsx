'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ServiceStatsPanel from '@/components/service/ServiceStatsPanel';
import ServiceList from '@/components/service/ServiceList';
import ServiceIntakeModal from '@/components/service/ServiceIntakeModal';
import ServiceDetailModal from '@/components/service/ServiceDetailModal';
import { ServiceTicket, ServiceTicketStatus, TicketStats } from '@/lib/service/types';
import { v2Fetch } from '@/lib/v2/client';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export default function ServicePage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || '';
  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [stats, setStats] = useState<TicketStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<ServiceTicketStatus | 'ALL'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<ServiceTicket | null>(null);
  const [isIntakeOpen, setIsIntakeOpen] = useState(false);
  const partIdempotencyRef = useRef<{ attemptKey: string; key: string } | null>(null);
  const completeIdempotencyRef = useRef<{ attemptKey: string; key: string } | null>(null);

  const getHeaders = (withKey = false): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (companyId) h['x-company-id'] = companyId;
    if (withKey) h['Idempotency-Key'] = crypto.randomUUID();
    return h;
  };

  const mapRow = (r: any): ServiceTicket => ({
    id: r.id, no: r.ticket_no || r.no || r.id?.slice(0, 8),
    client_id: r.party_id || r.client_id || '', client_name: r.client_name || r.party_name,
    item_id: r.item_id || '', item_name: r.item_name, serial: r.serial_id || r.serial,
    symptom: r.subject || r.symptom || '', mode: r.mode || 'CARRY_IN',
    warranty: r.warranty || (r.warranty_contract_id ? 'IN' : 'OUT'),
    status: r.status || 'RECEIVED', assignee_uid: r.assignee_uid, assignee_name: r.assignee_name,
    photos: r.photos || [], history: r.history || [],
    parts: r.parts || [], labor_minutes: r.labor_minutes, labor_rate: r.labor_rate,
    charge_total: r.charge_total, invoice_ref: r.invoice_ref,
    created_at: r.created_at || new Date().toISOString(), updated_at: r.updated_at || new Date().toISOString(),
    is_recurrent: r.is_recurrent,
  });

  const computeTicketStats = (rows: any[]): TicketStats => {
    const status_counts: Record<ServiceTicketStatus, number> = { RECEIVED: 0, ASSIGNED: 0, IN_REPAIR: 0, DONE: 0, CLOSED: 0, CANCELLED: 0 };
    const statusAlias: Record<string, ServiceTicketStatus> = { TRIAGED: 'ASSIGNED', IN_SERVICE: 'IN_REPAIR', COMPLETED: 'DONE' };
    const symptomMap = new Map<string, number>();
    let recurrent_count = 0;
    for (const r of rows) {
      const raw = String(r.status || 'RECEIVED');
      const key = statusAlias[raw] || (raw in status_counts ? (raw as ServiceTicketStatus) : 'RECEIVED');
      status_counts[key] += 1;
      if (r.is_recurrent) recurrent_count += 1;
      const symptom = String(r.subject || r.symptom || '').trim();
      if (symptom) symptomMap.set(symptom, (symptomMap.get(symptom) || 0) + 1);
    }
    const total_count = rows.length;
    const recurrent_rate = total_count > 0 ? Math.round((recurrent_count / total_count) * 1000) / 10 : 0;
    const symptom_breakdown = Array.from(symptomMap.entries()).map(([symptom, count]) => ({ symptom, count })).sort((a, b) => b.count - a.count).slice(0, 5);
    return { total_count, recurrent_count, recurrent_rate, status_counts, symptom_breakdown };
  };

  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      const q = selectedStatus !== 'ALL' ? `?status=${encodeURIComponent(selectedStatus)}` : '';
      const res = await v2AuthFetch(`/api/v2/r/service-tickets${q}`, { headers: getHeaders() });
      if (res.ok) setTickets(((await res.json()).rows || []).map(mapRow));
    } catch (err) { console.error('[SERVICE_PAGE] fetch tickets error:', err); } finally { setLoading(false); }
  }, [selectedStatus, companyId]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await v2AuthFetch('/api/v2/r/service-tickets?limit=200', { headers: getHeaders() });
      if (res.ok) setStats(computeTicketStats((await res.json()).rows || []));
    } catch (err) { console.error('[SERVICE_PAGE] fetch stats error:', err); }
  }, [companyId]);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);
  useEffect(() => { fetchStats(); }, [fetchStats]);

  const handleCreateTicket = async (ticketData: any) => {
    const res = await v2AuthFetch('/api/v2/r/service-tickets', {
      method: 'POST', headers: getHeaders(true),
      body: JSON.stringify({
        ticket_no: `ST-${Date.now().toString().slice(-6)}`, party_id: ticketData.client_id, item_id: ticketData.item_id,
        serial_id: ticketData.serial || null, warranty_contract_id: null, subject: ticketData.symptom,
        warranty_decision: ticketData.warranty ? { status: ticketData.warranty } : null,
      }),
    });
    if (!res.ok) { const err = await res.json().catch(() => ({})); alert(err.error || t('AS 접수 등록 중 오류가 발생했습니다.')); return; }
    await fetchTickets(); await fetchStats();
  };

  const handleAssign = async (ticketId: string, _assigneeUid: string, _assigneeName: string) => {
    const res = await v2AuthFetch(`/api/v2/r/service-tickets/${ticketId}/transition`, {
      method: 'POST', headers: getHeaders(true), body: JSON.stringify({ from: 'RECEIVED', to: 'TRIAGED' }),
    });
    if (!res.ok) { const err = await res.json().catch(() => ({})); alert(err?.error?.message || err?.error || t('배정 처리 중 오류가 발생했습니다.')); return; }
    const updated = await res.json().catch(() => null);
    if (updated) setSelectedTicket(mapRow(updated));
    await fetchTickets(); await fetchStats();
  };

  const handleAddPart = async (ticketId: string, warehouseId: string, part: any) => {
    const attemptKey = JSON.stringify({ ticketId, warehouseId, part });
    if (!partIdempotencyRef.current || partIdempotencyRef.current.attemptKey !== attemptKey) {
      partIdempotencyRef.current = { attemptKey, key: crypto.randomUUID() };
    }
    const idempotencyKey = partIdempotencyRef.current.key;
    try {
      const data = await v2Fetch<{ ticket: any; part_usages: any[] }>(`/api/v2/service/tickets/${ticketId}/parts`, {
        method: 'POST', companyId, headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ warehouse_id: warehouseId, parts: [part] }),
      });
      partIdempotencyRef.current = null;
      setSelectedTicket(mapRow(data.ticket));
      await fetchTickets();
    } catch (err: any) {
      alert(err?.error?.message || err?.message || t('부품 출고 중 오류가 발생했습니다.'));
    }
  };

  const handleComplete = async (ticketId: string, laborMinutes: number, laborRate: number) => {
    const attemptKey = JSON.stringify({ ticketId, laborMinutes, laborRate });
    if (!completeIdempotencyRef.current || completeIdempotencyRef.current.attemptKey !== attemptKey) {
      completeIdempotencyRef.current = { attemptKey, key: crypto.randomUUID() };
    }
    const idempotencyKey = completeIdempotencyRef.current.key;
    try {
      const data = await v2Fetch<{ ticket: any; labor_charge: any }>(`/api/v2/service/tickets/${ticketId}/complete`, {
        method: 'POST', companyId, headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ labor_minutes: laborMinutes, labor_rate: laborRate }),
      });
      completeIdempotencyRef.current = null;
      setSelectedTicket(mapRow(data.ticket));
      await fetchTickets(); await fetchStats();
    } catch (err: any) {
      alert(err?.error?.message || err?.message || t('수리 완료 처리 중 오류가 발생했습니다.'));
    }
  };

  const handleCharge = async (ticketId: string) => {
    const res = await v2AuthFetch(`/api/v2/service/tickets/${ticketId}/charge`, {
      method: 'POST', headers: getHeaders(true), body: JSON.stringify({}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(res.status === 409 ? t('해당 월의 회계 장부가 마감되어 청구할 수 없습니다.') : err?.error?.message || err?.error || t('청구 처리 중 오류가 발생했습니다.'));
      return;
    }
    const data = await res.json().catch(() => null);
    if (data?.ticket) setSelectedTicket(mapRow(data.ticket));
    await fetchTickets(); await fetchStats();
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
        tickets={tickets} loading={loading} selectedStatus={selectedStatus}
        onSelectStatus={setSelectedStatus} searchTerm={searchTerm}
        onSearchChange={setSearchTerm} onSelectTicket={setSelectedTicket}
        onOpenIntake={() => setIsIntakeOpen(true)}
      />
      <ServiceIntakeModal isOpen={isIntakeOpen} onClose={() => setIsIntakeOpen(false)} onSubmit={handleCreateTicket} />
      <ServiceDetailModal
        ticket={selectedTicket} isOpen={!!selectedTicket} onClose={() => setSelectedTicket(null)}
        onAssign={handleAssign} onAddPart={handleAddPart} onComplete={handleComplete} onCharge={handleCharge}
      />
    </div>
  );
}
