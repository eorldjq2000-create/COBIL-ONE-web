import { useState, useEffect, useMemo } from "react"
import { collection, query, onSnapshot, where, doc, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { z } from "zod"
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions"

export const warehouseQueryKeys = {
  all: ['warehouse'] as const,
  lists: () => [...warehouseQueryKeys.all, 'list'] as const,
  list: (company_code: string) => [...warehouseQueryKeys.lists(), company_code] as const,
}

const ListSchema = z.object({
  list_name: z.coerce.string().min(1, "창고 이름을 입력해주세요."),
  branch_id: z.string().nullish().catch(null)
})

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

  // Mutations (With Zod & Optimistic UI via React Query & Optimistic Lock Prep)
  const createListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, list_name: string, branch_id: string }) => {
      // Zod Validation (Fail-Fast)
      const parseResult = ListSchema.safeParse(payload)
      if (!parseResult.success) {
        console.error("Validation Error:", parseResult.error.issues)
        throw new Error(parseResult.error.issues[0].message)
      }

      const { addDoc, collection } = await import("firebase/firestore")
      return addDoc(collection(db, "Companies", payload.company_code, "Inventory_Lists"), {
        company_code: payload.company_code,
        list_name: parseResult.data.list_name,
        branch_id: parseResult.data.branch_id || null,
        is_deleted: false,
        created_at: serverTimestamp(),
        version: 1 // Optimistic Lock 기반 마련
      })
    },
    onMutate: async (variables) => {
      toast.loading("창고 추가 중...", { id: 'create-list-toast' })
      const queryKey = warehouseQueryKeys.list(variables.company_code)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      
      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return []
        return [...old, { list_id: 'temp_new', list_name: variables.list_name, branch_id: variables.branch_id, is_deleted: false }]
      })
      return { previous }
    },
    onError: (err, variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error(err.message || "창고 생성에 실패했습니다.", { id: 'create-list-toast' })
    },
    onSuccess: (data, variables) => {
      toast.success("새 창고가 추가되었습니다.", { id: 'create-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  const updateListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, listId: string, list_name: string, branch_id?: string }) => {
      const parseResult = ListSchema.safeParse(payload)
      if (!parseResult.success) {
        console.error("Validation Error:", parseResult.error.issues)
        throw new Error(parseResult.error.issues[0].message)
      }

      const { updateDoc, increment } = await import("firebase/firestore")
      const updateData: any = {
        list_name: parseResult.data.list_name,
        version: increment(1)
      }
      
      // branch_id가 명시적으로 전달된 경우에만 업데이트에 포함
      if (payload.branch_id !== undefined) {
        updateData.branch_id = payload.branch_id || null;
      }
      
      return updateDoc(doc(db, "Companies", payload.company_code, "Inventory_Lists", payload.listId), updateData)
    },
    onMutate: async (variables) => {
      toast.loading("창고 수정 중...", { id: 'update-list-toast' })
      const queryKey = warehouseQueryKeys.list(variables.company_code)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      
      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return []
        return old.map((item: any) => item.list_id === variables.listId ? { 
          ...item, 
          list_name: variables.list_name, 
          ...(variables.branch_id !== undefined ? { branch_id: variables.branch_id || null } : {}) 
        } : item)
      })
      return { previous }
    },
    onError: (err, variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error(err.message || "창고 수정 실패", { id: 'update-list-toast' })
    },
    onSuccess: (data, variables) => {
      toast.success("창고 정보가 변경되었습니다.", { id: 'update-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  const deleteListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, listId: string }) => {
      const { updateDoc, increment } = await import("firebase/firestore")
      return updateDoc(doc(db, "Companies", payload.company_code, "Inventory_Lists", payload.listId), {
        is_deleted: true,
        version: increment(1)
      })
    },
    onMutate: async (variables) => {
      toast.loading("창고 삭제 중...", { id: 'delete-list-toast' })
      const queryKey = warehouseQueryKeys.list(variables.company_code)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      
      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return []
        return old.filter((item: any) => item.list_id !== variables.listId)
      })
      return { previous }
    },
    onError: (err, variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error("창고 삭제 실패", { id: 'delete-list-toast' })
    },
    onSuccess: (data, variables) => {
      toast.success("창고가 삭제되었습니다.", { id: 'delete-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  return {
    lists: optimisticLists,
    folders,
    createListMutation,
    updateListMutation,
    deleteListMutation
  }
}
