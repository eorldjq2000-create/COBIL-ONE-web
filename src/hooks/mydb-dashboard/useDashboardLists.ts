import { useEffect, useState } from "react";
import type { AppUser } from "@/contexts/AuthContext";
import { v2Fetch } from "@/lib/v2/client";
import { getViewableBranchSet, isCompanyWideScope } from "@/utils/permissions";
import { sortWarehouseLists } from "@/lib/warehouse/warehouseSort";
import { isHqBranch } from "@/lib/branch/isHqBranch";
import { getClientBranchScope } from "@/lib/branch/clientScope";
import type { InventoryList } from "./types";

interface WarehouseRow {
  id: string;
  name: string;
  code?: string;
  warehouse_type?: string;
  branch_id?: string;
  status?: string;
}

interface UseDashboardListsParams {
  appUser: AppUser | null;
  currentViewBranchId: string | null;
  isDemoMode: boolean;
}

export function useDashboardLists({
  appUser,
  currentViewBranchId,
  isDemoMode,
}: UseDashboardListsParams) {
  const [lists, setLists] = useState<InventoryList[]>([]);
  const companyCode = appUser?.company_code;
  const rank = appUser?.rank;
  const role = appUser?.role;
  const branch = appUser?.branch;
  const allowedBranches = appUser?.custom_permissions?.allowedBranches;

  useEffect(() => {
    if (!companyCode) return;
    const controller = new AbortController();

    async function loadLists() {
      try {
        const res = await v2Fetch<{ rows: WarehouseRow[] }>('/api/v2/r/warehouses', {
          companyId: companyCode || undefined,
          branchId: currentViewBranchId,
          signal: controller.signal,
        });

        let fetchedLists: InventoryList[] = (res.rows || []).map((row) => {
          const branchId = row.branch_id || "공통";
          const displayName = `[${branchId}] ${row.name || row.code || '창고'}`;
          return {
            list_id: row.id,
            list_name: displayName,
            branch_id: branchId,
          };
        });

        if (getClientBranchScope() === 'ALL') {
          const isMaster = isCompanyWideScope(rank, role);
          const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || (currentViewBranchId ? isHqBranch(currentViewBranchId) : true);

          if (!isMaster || !isHQView) {
            if (isMaster) {
              fetchedLists = fetchedLists.filter((list) =>
                list.branch_id === "공통" || list.branch_id === currentViewBranchId
              );
            } else {
              const viewable = getViewableBranchSet(rank, role, branch, allowedBranches);
              fetchedLists = fetchedLists.filter((list) =>
                list.branch_id === "공통" || (viewable !== 'ALL' && Boolean(list.branch_id && viewable.has(list.branch_id)))
              );
            }
          }
        }

        fetchedLists = sortWarehouseLists(fetchedLists);

        if (isDemoMode) {
          fetchedLists.unshift({
            list_id: "demo-list",
            list_name: "[본사] 시연용 창고 (데모)",
            branch_id: "본사",
          });
        }

        setLists(fetchedLists);
      } catch (err: any) {
        if (controller.signal.aborted) return;
        console.error("Lists load error:", err);
      }
    }

    loadLists();
    return () => controller.abort();
  }, [companyCode, rank, role, branch, allowedBranches, currentViewBranchId, isDemoMode]);

  return { lists };
}
