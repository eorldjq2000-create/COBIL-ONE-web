import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/lib/apiClient';

export interface ClientReceivableItem {
  client_id: string | null;
  name: string;
  totalSales: number;
  totalCollected: number;
  totalReturned?: number;
  receivable: number;
  lastActivityAt?: string | null;
}

export type ClientReceivablesResult = Array<ClientReceivableItem> & {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
};

interface RawClientItem {
  client_id?: string | null;
  client_name?: string | null;
  name?: string | null;
  totalSales?: number | null;
  totalCollected?: number | null;
  totalReturned?: number | null;
  receivable?: number | null;
  lastActivityAt?: string | null;
  [key: string]: unknown;
}

export function mapClientReceivables(rawClients: unknown): ClientReceivableItem[] {
  if (!Array.isArray(rawClients)) return [];
  return rawClients.map(raw => {
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as RawClientItem;
    const totalSales = Number(item.totalSales || 0);
    const totalCollected = Number(item.totalCollected || 0);
    const totalReturned = Number(item.totalReturned || 0);
    const receivable = typeof item.receivable === 'number'
      ? item.receivable
      : (totalSales - totalCollected - totalReturned);
    const resolvedName = item.name || item.client_name || '기타';
    const clientId = typeof item.client_id === 'string' && item.client_id.trim() ? item.client_id.trim() : null;

    return {
      client_id: clientId,
      name: String(resolvedName),
      totalSales,
      totalCollected,
      ...(totalReturned > 0 ? { totalReturned } : {}),
      receivable,
      lastActivityAt: typeof item.lastActivityAt === 'string' ? item.lastActivityAt : null,
    };
  });
}

export interface UseClientReceivablesOptions {
  company_code?: string | null;
  isDemoMode?: boolean;
}

export function useClientReceivables({
  company_code,
  isDemoMode,
}: UseClientReceivablesOptions): ClientReceivablesResult {
  const apiFetch = useApiClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['sales_receivables', company_code, isDemoMode],
    queryFn: async () => {
      if (!company_code) return [];
      const res = await apiFetch('/api/sales/receivables');
      if (!res.ok) {
        throw new Error('Failed to fetch sales receivables');
      }
      const json = await res.json();
      return mapClientReceivables(json?.clients);
    },
    enabled: !!company_code,
    staleTime: 60 * 1000,
  });

  const list = data || [];
  const result = [...list] as ClientReceivablesResult;
  result.isLoading = isLoading;
  result.isError = isError;
  result.error = error;

  return result;
}
