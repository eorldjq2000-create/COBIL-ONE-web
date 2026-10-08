import { useState, useEffect } from "react"
import { collection, query, where, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions"
import { AppUser } from "@/contexts/AuthContext"
import { Branch, TransferLog } from "./types"
import { isHqBranch } from "@/lib/branch/isHqBranch"
import { subscribeScoped, getClientBranchScope } from "@/lib/branch/clientScope"

export function useBranchTransferSubscriptions(
  appUser: AppUser | null,
  currentViewBranchId: string | null,
  logMonth: string
) {
  const [branches, setBranches] = useState<Branch[]>([])
  const [logs, setLogs] = useState<TransferLog[]>([])

  useEffect(() => {
    if (!appUser?.company_code) return

    const q = query(
      collection(db, "Companies", appUser.company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    )

    const unsubscribe = subscribeScoped(q, (snap) => {
      const fetched = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        const displayName = `[${b}] ${data.list_name}`
        return {
          list_id: doc.id,
          list_name: displayName,
          branch_id: b
        }
      })

      let filteredBranches = fetched
      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role)
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || isHqBranch(currentViewBranchId)
      
      if (getClientBranchScope() === 'ALL') {
        if (!isMaster || !isHQView) {
          if (isMaster) {
            filteredBranches = fetched.filter(item => 
              item.branch_id === "공통" || item.branch_id === currentViewBranchId
            );
          } else {
            const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches)
            filteredBranches = fetched.filter(item => 
              item.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(item.branch_id))
            );
          }
        }
      }
      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1
        if (isHqBranch(branchId)) return 2
        return 3
      }

      filteredBranches.sort((a, b) => {
        const pA = getPriority(a.branch_id)
        const pB = getPriority(b.branch_id)
        if (pA !== pB) return pA - pB
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id)
        }
        const aName = a.list_name.split('] ')[1] || a.list_name
        const bName = b.list_name.split('] ')[1] || b.list_name
        return aName.localeCompare(bName)
      })

      setBranches(filteredBranches)
    }, (error) => {
      console.error("Error fetching branches:", error)
      toast.error("지점 목록 실시간 동기화 중 오류가 발생했습니다.")
    })

    return () => unsubscribe()
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  useEffect(() => {
    if (!appUser?.company_code) return
    const startDate = new Date(`${logMonth}-01T00:00:00`)
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1)

    const logsQuery = query(
      collection(db, "Companies", appUser.company_code, "Transfer_Logs"),
      where("created_at", ">=", startDate),
      where("created_at", "<", endDate)
    )

    const unsubscribe = onSnapshot(logsQuery, (snapshot) => {
      const fetchedLogs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as TransferLog[]
      setLogs(fetchedLogs)
    })
    return () => unsubscribe()
  }, [appUser?.company_code, logMonth])

  return {
    branches,
    logs
  }
}
