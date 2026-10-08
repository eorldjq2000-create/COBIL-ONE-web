"use client"

import { useState, useEffect } from "react"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot, limit } from "firebase/firestore"
import { isCompanyWideScope, getViewableBranchSet } from '@/utils/permissions'
import type { RankType } from "@/contexts/AuthContext"
import type { Client, WarehouseOption } from "./types"
import { isHqBranch } from "@/lib/branch/isHqBranch"
import { subscribeScoped, getClientBranchScope } from "@/lib/branch/clientScope"

interface UseClientsDataParams {
  company_code?: string | null
  rank?: RankType | null
  role?: string | null
  branch?: string | null
  allowedBranches?: string[] | null
  currentViewBranchId?: string | null
}

export function useClientsData({
  company_code,
  rank,
  role,
  branch,
  allowedBranches,
  currentViewBranchId
}: UseClientsDataParams) {
  const [serverClients, setServerClients] = useState<Client[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([])

  useEffect(() => {
    if (!company_code) return

    // ponytail: 규칙상 목록 100건 상한 — 거래처 100곳 넘는 고객은 서버 목록 API + 더 보기
    const q = query(
      collection(db, "Companies", company_code, "Clients"),
      where("is_deleted", "==", false), limit(100)
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let fetched = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Client[]

      if (getClientBranchScope() === 'ALL') {
        const isMaster = isCompanyWideScope(rank ?? undefined, role)
        const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || isHqBranch(currentViewBranchId)

        if (!isMaster || !isHQView) {
          if (isMaster) {
            fetched = fetched.filter(client => {
              const wIds = client.warehouse_ids || ['ALL']
              if (wIds.includes('ALL')) return true
              const assignedBranches = warehouses
                .filter(w => wIds.includes(w.id))
                .map(w => w.name.split('] ')[0]?.replace('[', '') || '공통')
              return assignedBranches.includes('공통') || assignedBranches.includes(currentViewBranchId!)
            })
          } else {
            const viewable = getViewableBranchSet(rank ?? undefined, role, branch, allowedBranches)
            fetched = fetched.filter(client => {
              const wIds = client.warehouse_ids || ['ALL']
              if (wIds.includes('ALL')) return true
              const assignedBranches = warehouses
                .filter(w => wIds.includes(w.id))
                .map(w => w.name.split('] ')[0]?.replace('[', '') || '공통')
              return assignedBranches.includes('공통') || (viewable !== 'ALL' && assignedBranches.some(b => viewable.has(b)))
            })
          }
        }
      }

      setServerClients(fetched)
    })

    const listsQuery = query(
      collection(db, "Companies", company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    )

    const unsubLists = subscribeScoped(listsQuery, snap => {
      let fetched = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        return { 
          id: doc.id, 
          name: `[${b}] ${data.list_name || "이름 없음"}`,
          branch_id: b
        }
      })

      if (getClientBranchScope() === 'ALL') {
        const isMaster = isCompanyWideScope(rank ?? undefined, role)
        const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || isHqBranch(currentViewBranchId)

        if (!isMaster || !isHQView) {
          if (isMaster) {
            fetched = fetched.filter(list => 
              list.branch_id === "공통" || list.branch_id === currentViewBranchId
            );
          } else {
            const viewable = getViewableBranchSet(rank ?? undefined, role, branch, allowedBranches)
            fetched = fetched.filter(list => 
              list.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(list.branch_id))
            );
          }
        }
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (isHqBranch(branchId)) return 2;
        return 3;
      };

      fetched.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.name.split('] ')[1] || a.name;
        const bName = b.name.split('] ')[1] || b.name;
        return aName.localeCompare(bName);
      });
      setWarehouses(fetched)
    })

    return () => {
      unsubscribe()
      unsubLists()
    }
  }, [company_code, rank, role, branch, allowedBranches, currentViewBranchId])

  return { serverClients, warehouses }
}
