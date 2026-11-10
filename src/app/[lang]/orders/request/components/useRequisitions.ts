"use client";

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import type { CreatePurchaseRequestInput } from '@/lib/purchase/purchaseRequest.schema';
import {
  mapRequisitionRow,
  type PurchaseRequestItemRecord,
  type PurchaseRequestRecord,
} from './requisition.logic';

export type { PurchaseRequestItemRecord, PurchaseRequestRecord };

export async function fetchRequisitionsApi(companyCode?: string | null) {
  const headers: Record<string, string> = {};
  if (companyCode) headers['x-company-id'] = companyCode;
  return fetch('/api/v2/r/purchase-requisitions', { headers });
}

export async function submitRequisitionApi(id: string, rowVersion = 1, companyCode?: string | null) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
  };
  if (companyCode) headers['x-company-id'] = companyCode;
  return fetch(`/api/v2/purchasing/requisitions/${id}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ row_version: rowVersion }),
  });
}

export async function cancelRequisitionApi(id: string, reason = '구매요청 취소', companyCode?: string | null) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
  };
  if (companyCode) headers['x-company-id'] = companyCode;
  return fetch(`/api/v2/r/purchase-requisitions/${id}/cancel`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason }),
  });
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
      const res = await fetchRequisitionsApi(appUser.company_code);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 목록을 불러오지 못했습니다.');
      }
      const data = await res.json();
      const rawList = Array.isArray(data.rows) ? data.rows : Array.isArray(data.data) ? data.data : [];
      setRequisitions(rawList.map(mapRequisitionRow));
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
      const v2Payload = {
        header: {
          request_date: payload.needed_by || new Date().toISOString().slice(0, 10),
          title: payload.title,
          reason: payload.reason || null,
          department_id: payload.department_id || null,
        },
        lines: (payload.items || []).map((it) => ({
          item_id: it.item_id,
          quantity: String(it.quantity),
          required_on: payload.needed_by || null,
          est_unit_price_krw: it.est_price !== undefined ? String(it.est_price) : null,
        })),
      };

      const res = await fetch('/api/v2/d/purchase-requisitions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...(appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}),
        },
        body: JSON.stringify(v2Payload),
      });

      if (!res.ok && (res.status === 404 || res.status === 503)) {
        const fallbackRes = await fetch('/api/trade/purchase-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(payload),
        });
        if (!fallbackRes.ok) {
          const errJson = await fallbackRes.json().catch(() => ({}));
          throw new Error(errJson.error || '구매요청서 등록에 실패했습니다.');
        }
      } else if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 등록에 실패했습니다.');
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

  const submitRequisition = async (id: string, rowVersion?: number): Promise<boolean> => {
    try {
      const version = rowVersion ?? requisitions.find((r) => r.id === id)?.row_version ?? 1;
      const res = await submitRequisitionApi(id, version, appUser?.company_code);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 결재 상신에 실패했습니다.');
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

  const cancelRequisition = async (id: string, reason = '구매요청 취소'): Promise<boolean> => {
    try {
      const res = await cancelRequisitionApi(id, reason, appUser?.company_code);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 취소에 실패했습니다.');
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
