import type { AppUser } from '@/contexts/AuthContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { WarehouseRow } from '@/hooks/warehouse/v2Types';
import type { Branch, TransferLog } from './types';

export function useBranchTransferSubscriptions(_user: AppUser | null, _branch: string | null, _month: string) {
  const warehouses = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  const branches: Branch[] = (warehouses.data ?? []).map(row => ({ list_id: row.id, list_name: row.name }));
  return { branches, logs: [] as TransferLog[] };
}
