import { useState, useEffect, useMemo } from "react"
import { collection, query, onSnapshot, where } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext"
import { useQueryClient } from "@tanstack/react-query"
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions"
import { warehouseQueryKeys } from "./warehouseQueryKeys"
import { useWarehouseMutations, ListSchema } from "./useWarehouseMutations"

export { warehouseQueryKeys, ListSchema }

export function useSidebarWarehouse(appUser: any, currentViewBranchId: string | null) {
  const [lists, setLists] = useState<any[]>([])
  const [folders, setFolders] = useState<any[]>([])
  const { pendingQueue } = useOfflineSyncQueueContext()
  const queryClient = useQueryClient()

  // Real-time listener for lists
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code

    const listsQuery = query(
      collection(db, "Companies", company_code, "Inventory_Lists"), 
      where("is_deleted", "==", false)
    )
    
    const unsubscribe = onSnapshot(listsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const d = doc.data()
        const b = d.branch_id || "공통"
        return { 
          list_id: doc.id, 
          ...d,
          branch_id: b,
          list_name: `[${b}] ${d.list_name}`
        }
      }) as any[]
      const getPriority = (branchId: string | null | undefined) => {
        if (!branchId || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      data.sort((a, b) => {
        const priorityA = getPriority(a.branch_id);
        const priorityB = getPriority(b.branch_id);

        if (priorityA !== priorityB) {
          return priorityA - priorityB;
        }

        if (priorityA === 3 && a.branch_id !== b.branch_id) {
          return (a.branch_id || '').localeCompare(b.branch_id || '');
        }

        return a.list_name.localeCompare(b.list_name);
      });
      
      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";

      const filteredData = data.filter(item => {
        if (!item.branch_id) return true
        
        if (isMaster && !isHQView) {
          return item.branch_id === currentViewBranchId || item.branch_id === "공통" || item.list_name === currentViewBranchId;
        }

        if (isMaster) return true;

        const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
        if (viewable === 'ALL') return true;

        return item.branch_id === "공통" || viewable.has(item.branch_id) || viewable.has(item.list_name);
      })
        
      setLists(filteredData)
      // QueryClient에도 캐싱해두어 다른 곳에서 쉽게 참조하도록 함
      queryClient.setQueryData(warehouseQueryKeys.list(company_code), filteredData)
    }, (error) => {
      console.error("Sidebar lists load error:", error)
    })

    return () => unsubscribe()
  }, [appUser?.company_code, appUser?.branch, appUser?.role, appUser?.rank, appUser?.custom_permissions, queryClient, currentViewBranchId])

  // [Phase 8.0] 로컬-퍼스트 옵티미스틱 UI 병합
  const optimisticLists = useMemo(() => {
    let result = [...lists]
    
    const relevantPending = pendingQueue.filter(a => a.collectionName === 'Inventory_Lists')
    relevantPending.forEach(action => {
       if (action.type === 'CREATE') {
         result.push({
           list_id: `temp_${action.id}`,
           list_name: action.data.list_name || '',
           branch_id: action.data.branch_id || null,
           is_deleted: action.data.is_deleted || false
         })
       } else if ((action.type === 'UPDATE' || action.type === 'SET') && action.docId) {
         const idx = result.findIndex(r => r.list_id === action.docId)
         if (idx !== -1) {
           result[idx] = { ...result[idx], ...action.data }
         }
       }
    })
    
    result.sort((a, b) => (a.list_name || '').localeCompare(b.list_name || ''))
    return result
  }, [lists, pendingQueue])

  const { createListMutation, updateListMutation, deleteListMutation } = useWarehouseMutations(appUser?.company_code)

  return {
    lists: optimisticLists,
    folders,
    createListMutation,
    updateListMutation,
    deleteListMutation
  }
}
