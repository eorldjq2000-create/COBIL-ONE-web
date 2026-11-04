'use client';

import { useState, useEffect, useCallback } from 'react';
import { auth } from '@/lib/firebase';
import { SupportTicketItem, TicketStatusFilter } from '@/lib/support/supportReply';
import { toast } from 'sonner';

export function useSupportInbox() {
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>('all');
  const [companyFilter, setCompanyFilter] = useState('');
  const [truncated, setTruncated] = useState(false);

  const fetchTickets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (companyFilter.trim().length > 0) params.set('company', companyFilter.trim());

      const url = `/api/admin/support-tickets${params.toString() ? `?${params.toString()}` : ''}`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '문의 목록을 불러오지 못했습니다.');
      }

      setTickets(data.tickets || []);
      setTruncated(Boolean(data.truncated));
    } catch (err: any) {
      console.error('[useSupportInbox] fetch error:', err);
      toast.error(err.message || '문의 목록을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [statusFilter, companyFilter]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const submitReply = async (ticketId: string, reply: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error('로그인 세션이 만료되었습니다. 다시 로그인해주세요.');
        return { success: false, error: '인증 토큰 부재' };
      }

      const res = await fetch(`/api/admin/support-tickets/${ticketId}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reply }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errorMsg = data.error || '답변 저장에 실패했습니다.';
        toast.error(errorMsg);
        return { success: false, error: errorMsg };
      }

      if (data.audited === false) {
        toast.warning('답변은 저장됐으나 감사 기록에 실패했습니다');
      } else {
        toast.success(data.first ? '답변이 등록되었습니다.' : '답변이 수정되었습니다.');
      }

      // 목록 갱신
      await fetchTickets(true);
      return { success: true, audited: data.audited };
    } catch (err: any) {
      console.error('[useSupportInbox] reply error:', err);
      const errorMsg = err.message || '답변 처리 중 오류가 발생했습니다.';
      toast.error(errorMsg);
      return { success: false, error: errorMsg };
    }
  };

  return {
    tickets,
    isLoading,
    isRefreshing,
    statusFilter,
    setStatusFilter,
    companyFilter,
    setCompanyFilter,
    truncated,
    fetchTickets,
    submitReply,
  };
}
