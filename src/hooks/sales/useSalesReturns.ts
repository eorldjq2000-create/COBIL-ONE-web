import { useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/lib/apiClient';
import { v2Fetch } from '@/lib/v2/client';

export interface SalesReturnRecordItem {
  item_id: string;
  item_name?: string;
  qty: number;
  unit_price: number;
  supply: number;
  vat: number;
}

export interface SalesReturnHistoryEntry {
  returnId: string;
  returnNo: string;
  created_at: string;
  returned_at?: string;
  reason_code: string;
  restock: boolean;
  items: SalesReturnRecordItem[];
  supply_amount: number;
  vat: number;
  total_amount: number;
  memo: string;
}

export interface SubmitSalesReturnPayload {
  shipmentId: string;
  reason_code: string;
  memo?: string;
  restock: boolean;
  returned_at?: string;
  items: Array<{ item_id: string; qty: number }>;
}

export interface SubmitSalesReturnResponse {
  success: boolean;
  idempotent?: boolean;
  returnId: string;
  returnNo: string;
  returned_at?: string;
  supply_amount: number;
  vat: number;
  total_amount: number;
  restocked: boolean;
  journalCreated: boolean;
  salesOrderStatus: string;
  remainingQtyByItem: Record<string, number>;
}

export function useSalesReturnHistory(shipmentId: string | null | undefined) {
  const apiFetch = useApiClient();

  return useQuery({
    queryKey: ['salesReturnHistory', shipmentId],
    queryFn: async (): Promise<SalesReturnHistoryEntry[]> => {
      if (!shipmentId) return [];
      const res = await apiFetch(`/api/v2/r/sales-returns?sales_order_id=${encodeURIComponent(shipmentId)}`);
      if (!res.ok) throw new Error('Failed to fetch sales return history');
      const data = await res.json();
      return (data?.rows || data?.items || []) as SalesReturnHistoryEntry[];
    },
    enabled: Boolean(shipmentId),
    staleTime: 1000 * 30,
  });
}

export function useSubmitSalesReturn() {
  const apiFetch = useApiClient();
  const queryClient = useQueryClient();
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (params: {
      idempotencyKey?: string;
      payload: SubmitSalesReturnPayload;
    }): Promise<SubmitSalesReturnResponse> => {
      const lines = (params.payload.items || []).map((it) => ({
        sales_order_line_id: it.item_id,
        quantity: Number(it.qty) || 1,
        reason: params.payload.reason_code || 'RETURN',
      }));
      const path = '/api/v2/sales/returns';
      const method = 'POST';
      const body = JSON.stringify({
        sales_order_id: params.payload.shipmentId,
        requested_on: params.payload.returned_at || new Date().toISOString().slice(0, 10),
        lines,
      });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: params.idempotencyKey || crypto.randomUUID() };
      }
      const headers = { 'Idempotency-Key': idemRef.current.key };
      try {
        let data: SubmitSalesReturnResponse;
        try {
          data = await v2Fetch<SubmitSalesReturnResponse>(path, { method, headers, body });
        } catch (fetchErr: any) {
          if (fetchErr?.message?.includes("getAccessSession")) {
            const res = await apiFetch(path, { method, headers, body });
            data = await res.json();
            if (!res.ok) throw new Error((data as any)?.error || 'Failed to submit sales return');
          } else { throw fetchErr; }
        }
        idemRef.current = null;
        return data;
      } catch (err: any) {
        throw new Error(err?.message || 'Failed to submit sales return');
      }
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['salesReturnHistory', vars.payload.shipmentId] });
      queryClient.invalidateQueries({ queryKey: ['sales_receivables'] });
      queryClient.invalidateQueries({ queryKey: ['shipments'] });
    },
  });
}
