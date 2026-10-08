"use client";

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import type { CreateRfqInput, SubmitQuoteInput } from '@/lib/purchase/rfq.schema';
import type { RfqComparisonResult } from '@/lib/purchase/rfqCompare';

export interface RfqRecord {
  id: string;
  rfq_number?: string;
  pr_id: string;
  title?: string;
  due_date: string;
  status: string;
  vendors: Array<{ vendor_id: string; vendor_name?: string }>;
  items: Array<{ item_id: string; item_name?: string; spec?: string; quantity: number }>;
  award_key?: string;
  awarded_vendor_id?: string;
  award_reason?: string;
  po_id?: string;
  created_at?: string;
}

export interface RfqDetailData {
  rfq: RfqRecord;
  quotes: any[];
  comparison?: RfqComparisonResult;
  result?: RfqComparisonResult;
}

export function useRfqs() {
  const { appUser } = useAuth();
  const [rfqs, setRfqs] = useState<RfqRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RfqDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchRfqs = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    try {
      const res = await fetch('/api/trade/rfqs');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'RFQ 목록을 불러오지 못했습니다.');
      }
      const data = await res.json();
      const list = Array.isArray(data.rfqs) ? data.rfqs : Array.isArray(data.data) ? data.data : [];
      setRfqs(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchRfqs();
  }, [fetchRfqs]);

  const fetchRfqDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/trade/rfqs/${id}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'RFQ 상세를 불러오지 못했습니다.');
      }
      const data: RfqDetailData = await res.json();
      setDetail(data);
      return data;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return null;
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedRfqId) {
      fetchRfqDetail(selectedRfqId);
    } else {
      setDetail(null);
    }
  }, [selectedRfqId, fetchRfqDetail]);

  const createRfq = async (payload: CreateRfqInput): Promise<boolean> => {
    try {
      const res = await fetch('/api/trade/rfqs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'RFQ 생성에 실패했습니다.');
      }
      toast.success('RFQ가 성공적으로 생성되었습니다.');
      await fetchRfqs();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return false;
    }
  };

  const submitQuote = async (rfqId: string, payload: SubmitQuoteInput): Promise<boolean> => {
    try {
      const res = await fetch(`/api/trade/rfqs/${rfqId}/quotes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '견적 등록에 실패했습니다.');
      }
      toast.success('견적이 저장되었습니다.');
      await fetchRfqDetail(rfqId);
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return false;
    }
  };

  const awardRfq = async (
    rfqId: string,
    payload: { vendor_id: string; expected_date: string; reason?: string }
  ): Promise<string | null> => {
    try {
      const res = await fetch(`/api/trade/rfqs/${rfqId}/award`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || errJson.message || '낙찰 처리에 실패했습니다.');
      }
      const data = await res.json();
      const poId = data.poId || data.po_id || 'OK';
      await fetchRfqs();
      await fetchRfqDetail(rfqId);
      return poId;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return null;
    }
  };

  return {
    rfqs,
    loading,
    selectedRfqId,
    setSelectedRfqId,
    detail,
    detailLoading,
    refresh: fetchRfqs,
    fetchRfqDetail,
    createRfq,
    submitQuote,
    awardRfq,
  };
}
