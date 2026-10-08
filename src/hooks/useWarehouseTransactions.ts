"use client"

import { useState, useEffect } from "react"
import { collection, query, onSnapshot, where, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions"
import { AppUser } from "@/contexts/AuthContext"
import { isHqBranch } from "@/lib/branch/isHqBranch"
import { subscribeScoped, getClientBranchScope } from "@/lib/branch/clientScope"

export interface Transaction {
  id: string
  company_code: string
  list_id: string
  folder_id?: string
  item_id: string
  item_name: string
  sku_code?: string
  type: "IN" | "OUT" | "ADJUST"
  sub_type?: string
  warehouse_id?: string
  note?: string
  quantity: number
  target?: string
  memo?: string
  user_name?: string
  created_at?: string | number | { seconds?: number; toDate?: () => Date } | null
  month?: string
}

export function getKSTMonth(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 7);
}

export function useWarehouseTransactions(appUser: AppUser | null, currentViewBranchId: string | null, highlightId: string | null, tParam: string | null) {
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(highlightId)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [lists, setLists] = useState<{list_id: string, list_name: string, branch_id?: string}[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [sortDirection, setSortDirection] = useState<"desc" | "asc">("desc")
  const [selectedMonth, setSelectedMonth] = useState<string>(getKSTMonth())
  const [showTodayOnly, setShowTodayOnly] = useState(false)
  const [selectedListId, setSelectedListId] = useState("all")
  const [filterType, setFilterType] = useState<"ALL" | "IN" | "OUT" | "PRODUCTION">("ALL")
  const [selectedDetailTx, setSelectedDetailTx] = useState<Transaction | null>(null)

  useEffect(() => {
    setActiveHighlightId(highlightId)
  }, [highlightId, tParam])

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code
    const listsQuery = query(
      collection(db, "Companies", company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    )
    const unsubLists = subscribeScoped(listsQuery, snap => {
      let fetchedLists = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        return { 
          list_id: doc.id, 
          list_name: `[${b}] ${data.list_name || "이름 없음"}`,
          branch_id: b
        }
      });
      
      if (getClientBranchScope() === 'ALL') {
        const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
        const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || isHqBranch(currentViewBranchId);
        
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
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (isHqBranch(branchId)) return 2;
        return 3;
      };

      fetchedLists.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.list_name.split('] ')[1] || a.list_name;
        const bName = b.list_name.split('] ')[1] || b.list_name;
        return aName.localeCompare(bName);
      });
      setLists(fetchedLists);
    })
    return () => unsubLists()
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code
    setLoading(true)

    const q = query(
      collection(db, "Companies", company_code, "Inventory_Transactions"),
      orderBy("created_at", "desc"),
      limit(1000)
    )

    const unsub = subscribeScoped(q, (snapshot) => {
      const allData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];

      const filtered = allData.filter(item => {
        if (!selectedMonth || selectedMonth === "all") return true;
        if (item.date && typeof item.date === 'string') {
          return item.date.startsWith(selectedMonth);
        }
        if (item.created_at) {
          const itemDate = item.created_at.toDate ? item.created_at.toDate() : new Date(item.created_at.seconds ? item.created_at.seconds * 1000 : item.created_at);
          const kstDate = new Date(itemDate.getTime() + (9 * 60 * 60 * 1000));
          return kstDate.toISOString().startsWith(selectedMonth);
        }
        return false;
      });

      filtered.sort((a, b) => {
        const getMillis = (item: any) => {
          if (item.created_at?.toMillis) return item.created_at.toMillis();
          if (item.created_at?.seconds) return item.created_at.seconds * 1000;
          if (item.date) return new Date(item.date).getTime();
          return 0;
        };
        return getMillis(b) - getMillis(a);
      });

      setTransactions(filtered as Transaction[]);
      setLoading(false);
    }, (error) => {
      console.error("Transactions fetch error:", error);
      setLoading(false);
    }, { orderBy: "created_at", direction: "desc", limit: 1000 });

    return () => unsub();
  }, [appUser?.company_code, selectedMonth]);

  return {
    activeHighlightId,
    setActiveHighlightId,
    transactions,
    lists,
    loading,
    searchQuery,
    setSearchQuery,
    sortDirection,
    setSortDirection,
    selectedMonth,
    setSelectedMonth,
    showTodayOnly,
    setShowTodayOnly,
    selectedListId,
    setSelectedListId,
    filterType,
    setFilterType,
    selectedDetailTx,
    setSelectedDetailTx
  }
}
