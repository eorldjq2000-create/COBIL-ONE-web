"use client";

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import type { CreatePurchaseRequestInput } from '@/lib/purchase/purchaseRequest.schema';

export interface PurchaseRequestItemRecord {
  item_id: string;
  item_name?: string;
  spec?: string;
  quantity: number;
  est_price?: number;
}

export interface PurchaseRequestRecord {
  id: string;
  pr_number?: string;
  title: string;
  reason?: string;
  needed_by: string;
  department_id?: string;
  requester_name?: string;
  created_by: string;
  created_at?: string;
  status: string;
  effective_status?: string;
  submit_seq?: number;
  approval_id?: string;
  rfq_id?: string;
  po_id?: string;
  items: PurchaseRequestItemRecord[];
}

export function useRequisitions() {
  const { appUser } = useAuth();
  const [requisitions, setRequisitions] = useState<PurchaseRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRequisitions = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/trade/purchase-requests');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '구매요청서 목록을 불러오지 못했습니다.');
      }
      const data = await res.json();
      const list = Array.isArray(data.purchase_requests)
        ? data.purchase_requests
        : Array.isArray(data.data)
        ? data.data
        : [];
      setRequisitions(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchRequisitions();
  }, [fetchRequisitions]);

  const createRequisition = async (payload: CreatePurchaseRequestInput): Promise<boolean> => {
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch('/api/trade/purchase-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '구매요청서 등록에 실패했습니다.');
      }
      toast.success('구매요청서가 등록되었습니다.');
      await fetchRequisitions();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return false;
    }
  };

  const submitRequisition = async (id: string, approvalLine?: string[]): Promise<boolean> => {
    try {
      const res = await fetch(`/api/trade/purchase-requests/${id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approval_line: approvalLine }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '구매요청서 결재 상신에 실패했습니다.');
      }
      toast.success('결재 요청이 상신되었습니다.');
      await fetchRequisitions();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return false;
    }
  };

  const cancelRequisition = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/trade/purchase-requests/${id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '구매요청서 취소에 실패했습니다.');
      }
      toast.success('구매요청서가 취소되었습니다.');
      await fetchRequisitions();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      toast.error(msg);
      return false;
    }
  };

  return {
    requisitions,
    loading,
    error,
    refresh: fetchRequisitions,
    createRequisition,
    submitRequisition,
    cancelRequisition,
  };
}
