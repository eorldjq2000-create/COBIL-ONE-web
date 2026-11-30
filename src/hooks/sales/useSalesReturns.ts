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
  sales_order_id?: string;
  reason_code: string;
  memo?: string;
  restock: boolean;
  returned_at?: string;
  items: Array<{ item_id: string; sales_order_line_id?: string; qty: number }>;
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
  const queryClient = useQueryClient();
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  return useMutation({
    mutationFn: async (params: {
      idempotencyKey?: string;
      payload: SubmitSalesReturnPayload;
    }): Promise<SubmitSalesReturnResponse> => {
      let salesOrderId = params.payload.sales_order_id;
      if (!salesOrderId) {
        const ship = await v2Fetch<{ sales_order_id?: string }>(`/api/v2/r/shipments/${encodeURIComponent(params.payload.shipmentId)}`);
        salesOrderId = ship?.sales_order_id;
      }
      if (!salesOrderId) throw new Error('출하 건의 수주 ID를 찾을 수 없습니다.');
      const needsLineLookup = (params.payload.items || []).some((it) => !it.sales_order_line_id);
      const lineMap = new Map<string, string>();
      if (needsLineLookup) {
        const sLines = await v2Fetch<{ rows?: Array<{ item_id?: string; sales_order_line_id?: string }> }>(
          `/api/v2/r/shipment-lines?shipment_id=${encodeURIComponent(params.payload.shipmentId)}&limit=200`
        );
        for (const r of sLines?.rows ?? []) {
          if (r.item_id && r.sales_order_line_id && !lineMap.has(r.item_id)) lineMap.set(r.item_id, r.sales_order_line_id);
        }
      }
      const lines = (params.payload.items || []).map((it) => ({
        sales_order_line_id: it.sales_order_line_id || lineMap.get(it.item_id) || it.item_id,
        quantity: Number(it.qty) || 1,
        reason: params.payload.reason_code || 'RETURN',
      }));
      const path = '/api/v2/sales/returns';
      const method = 'POST';
      const body = JSON.stringify({
        sales_order_id: salesOrderId,
        requested_on: params.payload.returned_at || new Date().toISOString().slice(0, 10),
        lines,
      });
      const sig = JSON.stringify([method, path, body]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: params.idempotencyKey || crypto.randomUUID() };
      }
      const headers = { 'Idempotency-Key': idemRef.current.key };
      try {
        const data = await v2Fetch<SubmitSalesReturnResponse>(path, { method, headers, body });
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
