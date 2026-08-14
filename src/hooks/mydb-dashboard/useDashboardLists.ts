import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import type { AppUser } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { getViewableBranchSet, isCompanyWideScope } from "@/utils/permissions";
import type { InventoryList } from "./types";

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

  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    const listsQuery = query(
      collection(db, "Companies", appUser.company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    );

    const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {
      let fetchedLists = snapshot.docs.map(doc => {
        const data = doc.data();
        const branchId = data.branch_id || "공통";
        const displayName = `[${branchId}] ${data.list_name}`;
        return { 
          list_id: doc.id, 
          list_name: displayName,
          branch_id: data.branch_id || "공통"
        };
      });

      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        if (isMaster) {
          fetchedLists = fetchedLists.filter(list => 
            list.branch_id === "공통" || list.branch_id === currentViewBranchId
          );
        } else {
          const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
          fetchedLists = fetchedLists.filter(list => 
            list.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(list.branch_id))
          );
        }
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetchedLists.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        // If same branch, sort by list_name
        const aName = a.list_name.split('] ')[1] || a.list_name;
        const bName = b.list_name.split('] ')[1] || b.list_name;
        return aName.localeCompare(bName);
      });

      if (isDemoMode) {
        fetchedLists.unshift({
          list_id: "demo-list",
          list_name: "[본사] 시연용 창고 (데모)",
          branch_id: "본사"
        });
      }

      setLists(fetchedLists);
    }, (error) => {
      console.error("Lists load error:", error);
    });
    return () => unsubscribeLists();
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId, isDemoMode]);

  // Fetch all items count for all employees to enable global inventory search

  return { lists };
}
