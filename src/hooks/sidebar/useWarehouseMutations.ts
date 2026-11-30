import { z } from "zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { db } from "@/lib/firebase"
import { isLocalInstallMode } from "@/lib/local/localMode"
import { v2Fetch } from "@/lib/v2/client"
import { HQ_BRANCH_UID, COMMON_BRANCH, normalizeBranchValue } from "@/lib/branch/branchScope"
import { isHqBranch } from "@/lib/branch/isHqBranch"
import { warehouseQueryKeys } from "./warehouseQueryKeys"

export function resolveWarehouseBranchUid(user?: any, selectedBranch?: string | null): string {
  const isHQ = user?.role === 'master' || user?.role === 'admin' || isHqBranch(user?.branch_uid || user?.branch) || Boolean(user?.custom_permissions?.canViewAllBranches)
  if (!isHQ) {
    const rawBranch = user?.branch_uid || user?.branch
    const norm = normalizeBranchValue(rawBranch)
    if (!norm || norm === HQ_BRANCH_UID || norm === COMMON_BRANCH || isHqBranch(norm)) return HQ_BRANCH_UID
    return norm
  }
  if (selectedBranch !== undefined && selectedBranch !== null && selectedBranch !== '') {
    if (isHqBranch(selectedBranch) || selectedBranch === HQ_BRANCH_UID) return HQ_BRANCH_UID
    if (selectedBranch === COMMON_BRANCH || normalizeBranchValue(selectedBranch) === COMMON_BRANCH) return COMMON_BRANCH
    const norm = normalizeBranchValue(selectedBranch)
    return norm ?? selectedBranch
  }
  if (isHqBranch(user?.branch_uid || user?.branch)) return HQ_BRANCH_UID
  return COMMON_BRANCH
}

export const ListSchema = z.object({
  list_name: z.coerce.string().min(1, "창고 이름을 입력해주세요."),
  branch_id: z.string().nullish().catch(null),
  branch_uid: z.string().nullish().catch(null),
  capacity_pallets: z.coerce.number().int().min(0).nullish().catch(null)
})

export function useWarehouseMutations(company_code: string | undefined, appUser?: any) {
  const queryClient = useQueryClient()

  const createListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, list_name: string, branch_id?: string | null, branch_uid?: string | null, capacity_pallets?: number | null, appUser?: any }) => {
      const parseResult = ListSchema.safeParse(payload)
      if (!parseResult.success) {
        console.error("Validation Error:", parseResult.error.issues)
        throw new Error(parseResult.error.issues[0].message)
      }
      if (isLocalInstallMode() || !db) {
        return v2Fetch('/api/v2/r/warehouses', {
          method: 'POST',
          body: JSON.stringify({ code: `WH-${Date.now().toString(36).toUpperCase()}`, name: parseResult.data.list_name, warehouse_type: 'GENERAL' }),
        })
      }

      const currentUser = payload.appUser ?? appUser
      let resolvedUid: string | null = null
      if (currentUser) {
        resolvedUid = resolveWarehouseBranchUid(currentUser, payload.branch_uid ?? payload.branch_id)
      } else if (payload.branch_uid !== undefined && payload.branch_uid !== null) {
        resolvedUid = resolveWarehouseBranchUid(undefined, payload.branch_uid)
      }

      const { addDoc, collection, serverTimestamp } = await import("firebase/firestore")
      const docData: Record<string, any> = {
        company_code: payload.company_code,
        list_name: parseResult.data.list_name,
        branch_id: parseResult.data.branch_id || null,
        is_deleted: false,
        created_at: serverTimestamp(),
        version: 1
      }
      if (resolvedUid !== null) {
        docData.branch_uid = resolvedUid
      }
      if (parseResult.data.capacity_pallets !== undefined && parseResult.data.capacity_pallets !== null) {
        docData.capacity_pallets = parseResult.data.capacity_pallets
      }

      return addDoc(collection(db, "Companies", payload.company_code, "Inventory_Lists"), docData)
    },
    onMutate: async (variables) => {
      const { toast } = await import("sonner")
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
    onError: async (err: any, variables, context) => {
      const { toast } = await import("sonner")
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error(err.message || "창고 생성에 실패했습니다.", { id: 'create-list-toast' })
    },
    onSuccess: async (data, variables) => {
      const { toast } = await import("sonner")
      toast.success("새 창고가 추가되었습니다.", { id: 'create-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  const updateListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, listId: string, list_name: string, branch_id?: string | null, branch_uid?: string | null, capacity_pallets?: number | null }) => {
      if (isLocalInstallMode() || !db) throw new Error("로컬 모드에서는 지원되지 않는 구형 창고 작업입니다.")
      const parseResult = ListSchema.safeParse(payload)
      if (!parseResult.success) {
        console.error("Validation Error:", parseResult.error.issues)
        throw new Error(parseResult.error.issues[0].message)
      }

      const { updateDoc, doc, increment } = await import("firebase/firestore")
      const updateData: any = {
        list_name: parseResult.data.list_name,
        version: increment(1)
      }
      
      if (payload.branch_id !== undefined) {
        updateData.branch_id = payload.branch_id || null;
      }
      if (parseResult.data.capacity_pallets !== undefined) {
        updateData.capacity_pallets = parseResult.data.capacity_pallets;
      }
      
      return updateDoc(doc(db, "Companies", payload.company_code, "Inventory_Lists", payload.listId), updateData)
    },
    onMutate: async (variables) => {
      const { toast } = await import("sonner")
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
    onError: async (err: any, variables, context) => {
      const { toast } = await import("sonner")
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error(err.message || "창고 수정 실패", { id: 'update-list-toast' })
    },
    onSuccess: async (data, variables) => {
      const { toast } = await import("sonner")
      toast.success("창고 정보가 변경되었습니다.", { id: 'update-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  const deleteListMutation = useMutation({
    mutationFn: async (payload: { company_code: string, listId: string }) => {
      if (isLocalInstallMode() || !db) throw new Error("로컬 모드에서는 지원되지 않는 구형 창고 작업입니다.")
      const { updateDoc, doc, increment } = await import("firebase/firestore")
      return updateDoc(doc(db, "Companies", payload.company_code, "Inventory_Lists", payload.listId), {
        is_deleted: true,
        version: increment(1)
      })
    },
    onMutate: async (variables) => {
      const { toast } = await import("sonner")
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
    onError: async (err, variables, context) => {
      const { toast } = await import("sonner")
      if (context?.previous) {
        queryClient.setQueryData(warehouseQueryKeys.list(variables.company_code), context.previous)
      }
      toast.error("창고 삭제 실패", { id: 'delete-list-toast' })
    },
    onSuccess: async (data, variables) => {
      const { toast } = await import("sonner")
      toast.success("창고가 삭제되었습니다.", { id: 'delete-list-toast' })
      queryClient.invalidateQueries({ queryKey: warehouseQueryKeys.list(variables.company_code) })
    }
  })

  return { createListMutation, updateListMutation, deleteListMutation }
}
