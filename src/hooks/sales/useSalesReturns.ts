import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/lib/apiClient';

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

  return useMutation({
    mutationFn: async (params: {
      idempotencyKey: string;
      payload: SubmitSalesReturnPayload;
    }): Promise<SubmitSalesReturnResponse> => {
      const lines = (params.payload.items || []).map((it) => ({
        sales_order_line_id: it.item_id,
        quantity: Number(it.qty) || 1,
        reason: params.payload.reason_code || 'RETURN',
      }));
      const res = await apiFetch('/api/v2/sales/returns', {
        method: 'POST',
        headers: {
          'Idempotency-Key': params.idempotencyKey,
        },
        body: JSON.stringify({
          sales_order_id: params.payload.shipmentId,
          requested_on: params.payload.returned_at || new Date().toISOString().slice(0, 10),
          lines,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to submit sales return');
      }
      return data;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['salesReturnHistory', vars.payload.shipmentId] });
      queryClient.invalidateQueries({ queryKey: ['sales_receivables'] });
      queryClient.invalidateQueries({ queryKey: ['shipments'] });
    },
  });
}
