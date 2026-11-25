"use client";

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { v2AuthFetch } from '@/lib/v2/authFetch';
import type { CreateRfqInput, SubmitQuoteInput } from '@/lib/purchase/rfq.schema';
import type { RfqComparisonResult } from '@/lib/purchase/rfqCompare';

export interface RfqRecord {
  id: string;
  rfq_number?: string;
  pr_id: string;
  title?: string;
  due_date: string;
  status: string;
  row_version?: number;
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

function mapRfqRow(r: any): RfqRecord {
  return {
    id: r.id,
    rfq_number: r.document_no || r.id?.slice(0, 8),
    pr_id: r.requisition_id || '',
    title: r.document_no || '',
    due_date: r.closes_at ? String(r.closes_at).slice(0, 10) : '',
    status: r.status === 'CLOSED' ? 'AWARDED' : r.status || 'OPEN',
    row_version: r.row_version ?? 1,
    vendors: Array.isArray(r.vendors) ? r.vendors : [],
    items: Array.isArray(r.items) ? r.items : [],
    created_at: r.created_at,
  };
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
      const res = await v2AuthFetch('/api/v2/r/request-for-quotes');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || 'RFQ 목록을 불러오지 못했습니다.');
      }
      const data = await res.json();
      const raw = Array.isArray(data.rows) ? data.rows : Array.isArray(data.rfqs) ? data.rfqs : [];
      setRfqs(raw.map(mapRfqRow));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => { fetchRfqs(); }, [fetchRfqs]);

  const fetchRfqDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const [rfqRes, quotesRes] = await Promise.all([
        v2AuthFetch(`/api/v2/r/request-for-quotes/${id}`),
        v2AuthFetch(`/api/v2/r/supplier-quotes?rfq_id=${encodeURIComponent(id)}`),
      ]);
      if (!rfqRes.ok) {
        const errJson = await rfqRes.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || 'RFQ 상세를 불러오지 못했습니다.');
      }
      const rfqRaw = await rfqRes.json();
      const quotesJson = quotesRes.ok ? await quotesRes.json() : { rows: [] };
      const quotes = Array.isArray(quotesJson.rows) ? quotesJson.rows : [];
      let items: RfqRecord['items'] = [];
      if (rfqRaw.requisition_id) {
        const linesRes = await v2AuthFetch(`/api/v2/r/purchase-requisition-lines?requisition_id=${encodeURIComponent(rfqRaw.requisition_id)}`);
        if (linesRes.ok) {
          const linesJson = await linesRes.json();
          items = (linesJson.rows || []).map((l: any) => ({ item_id: l.item_id, quantity: Number(l.quantity || 1) }));
        }
      }
      const rfq = mapRfqRow({
        ...rfqRaw,
        items,
        vendors: quotes.map((q: any) => ({ vendor_id: q.supplier_id, vendor_name: q.supplier_id })),
      });
      const assembled: RfqDetailData = {
        rfq,
        quotes: quotes.map((q: any) => ({ ...q, vendor_id: q.supplier_id })),
      };
      setDetail(assembled);
      return assembled;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '오류가 발생했습니다.');
      return null;
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedRfqId) fetchRfqDetail(selectedRfqId);
    else setDetail(null);
  }, [selectedRfqId, fetchRfqDetail]);

  const postJson = (path: string, body: Record<string, unknown>) => v2AuthFetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body),
  });

  const createRfq = async (payload: CreateRfqInput): Promise<boolean> => {
    try {
      const res = await postJson('/api/v2/purchasing/rfqs', {
        requisition_id: payload.pr_id || null,
        closes_at: payload.due_date ? `${payload.due_date}T23:59:59Z` : null,
        title: payload.title || null,
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error?.message || e.error || 'RFQ 생성에 실패했습니다.'); }
      toast.success('RFQ가 성공적으로 생성되었습니다.');
      await fetchRfqs();
      return true;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '오류가 발생했습니다.');
      return false;
    }
  };

  const submitQuote = async (rfqId: string, payload: SubmitQuoteInput): Promise<boolean> => {
    try {
      const res = await postJson(`/api/v2/purchasing/rfqs/${rfqId}/quotes`, {
        supplier_id: payload.vendor_id,
        currency_code: 'KRW',
        lines: payload.lines.map((l) => ({ item_id: l.item_id, quantity: 1, unit_price: l.unit_price })),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error?.message || e.error || '견적 등록에 실패했습니다.'); }
      toast.success('견적이 저장되었습니다.');
      await fetchRfqDetail(rfqId);
      return true;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '오류가 발생했습니다.');
      return false;
    }
  };

  const awardRfq = async (rfqId: string, payload: { vendor_id: string; expected_date: string; reason?: string }): Promise<string | null> => {
    try {
      const quote = detail?.quotes?.find((q: any) => (q.supplier_id || q.vendor_id) === payload.vendor_id);
      if (!quote?.id) throw new Error('선택한 거래처의 견적을 찾을 수 없습니다.');
      const res = await postJson(`/api/v2/purchasing/rfqs/${rfqId}/award`, {
        quote_id: quote.id, row_version: detail?.rfq?.row_version ?? 1, order_date: payload.expected_date,
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error?.message || e.error || '낙찰 처리에 실패했습니다.'); }
      const data = await res.json();
      await fetchRfqs();
      await fetchRfqDetail(rfqId);
      return data.document_no || data.purchase_order_id || 'OK';
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : '오류가 발생했습니다.');
      return null;
    }
  };

  return {
    rfqs, loading, selectedRfqId, setSelectedRfqId, detail, detailLoading,
    refresh: fetchRfqs, fetchRfqDetail, createRfq, submitQuote, awardRfq,
  };
}
