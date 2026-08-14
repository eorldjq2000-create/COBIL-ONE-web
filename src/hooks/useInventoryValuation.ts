import { useQuery } from "@tanstack/react-query";
import { collectionGroup, query, where, getDocs, collection, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

interface UseInventoryValuationProps {
  company_code: string | undefined;
  branchName?: string; // Optional, e.g., "본사", "전체" 등 (Analytics 뷰용)
  isExecutive?: boolean;
}

export function useInventoryValuation({ company_code, branchName, isExecutive = true }: UseInventoryValuationProps) {
  return useQuery({
    queryKey: ["inventoryValuation", company_code, branchName],
    queryFn: async () => {
      if (!company_code || company_code === "BLOCK_ACCESS") {
        return { totalAssetValue: 0, lastMonthValuation: 0, inventoryGrowthRate: null };
      }

      // 1. Fetch active lists to build O(1) filter set (Parent Orphan Check)
      const activeListIdSet = new Set<string>();
      const listsRef = collection(db, "Companies", company_code, "Lists");
      const listsSnap = await getDocs(listsRef);
      listsSnap.docs.forEach(doc => {
        const data = doc.data() as any;
        if (data.is_deleted !== true) {
          activeListIdSet.add(doc.id);
        }
      });

      // 2. 현재 재고 가치 실시간 산출
      let totalAssetValue = 0;
      const itemsRef = collectionGroup(db, "items");
      
      let itemsQuery = query(itemsRef, where("company_code", "==", company_code));
      if (branchName && branchName !== "전체") {
         const filterBranch = branchName === "본사 (Headquarters)" ? "본사" : branchName;
         itemsQuery = query(itemsRef, where("company_code", "==", company_code), where("branch_name", "==", filterBranch));
      }

      const snapshot = await getDocs(itemsQuery);

      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data() as any;
        const listId = docSnap.ref.parent.parent?.id || "";
        
        // Memory Filter & Parent Orphan Check
        if (data.is_deleted !== true && activeListIdSet.has(listId)) {
          const qty = Number(data.quantity || 0);
          const price = Number(data.price || 0);
          totalAssetValue += Math.floor(qty * price);
        }
      });

      // (Fallback for old architecture)
      if (snapshot.empty) {
        const invRef = collection(db, "Companies", company_code, "inventory");
        const invSnap = await getDocs(invRef);
        invSnap.docs.forEach((docSnap) => {
          const data = docSnap.data() as any;
          if (data.is_deleted !== true) {
            const qty = Number(data.quantity || data.stock || 0);
            const price = Number(data.price || data.unit_price || 0);
            totalAssetValue += Math.floor(qty * price);
          }
        });
      }

      // 2. 전월 스냅샷 대조
      let lastMonthValuation = 0;
      let inventoryGrowthRate: number | null = null;
      
      try {
        const d = new Date();
        const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const lastMonthStr = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, "0")}`;
        
        const snapshotRef = doc(db, `Companies/${company_code}/inventory_snapshots`, lastMonthStr);
        const prevSnap = await getDoc(snapshotRef);
        
        if (prevSnap.exists()) {
          lastMonthValuation = Math.floor(prevSnap.data().total_valuation_amount || 0);
          if (lastMonthValuation > 0) {
            inventoryGrowthRate = ((totalAssetValue - lastMonthValuation) / lastMonthValuation) * 100;
          } else {
            inventoryGrowthRate = 0;
          }
        }
      } catch (e) {
        console.error("Failed to calculate growth rate:", e);
      }

      return { totalAssetValue, lastMonthValuation, inventoryGrowthRate };
    },
    enabled: !!company_code && isExecutive, // 권한이 있을 때만 쿼리 실행
    staleTime: 5 * 60 * 1000, // 5분
    gcTime: 10 * 60 * 1000,   // 10분
  });
}
