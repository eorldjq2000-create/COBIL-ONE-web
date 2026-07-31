import { useQuery } from "@tanstack/react-query";
import { collectionGroup, query, where, getDocs, collection, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

interface UseInventoryValuationProps {
  companyCode: string | undefined;
  branchName?: string; // Optional, e.g., "본사", "전체" 등 (Analytics 뷰용)
  isExecutive?: boolean;
}

export function useInventoryValuation({ companyCode, branchName, isExecutive = true }: UseInventoryValuationProps) {
  return useQuery({
    queryKey: ["inventoryValuation", companyCode, branchName],
    queryFn: async () => {
      if (!companyCode || companyCode === "BLOCK_ACCESS") {
        return { totalAssetValue: 0, lastMonthValuation: 0, inventoryGrowthRate: null };
      }

      // 1. 현재 재고 가치 실시간 산출
      let totalAssetValue = 0;
      const itemsRef = collectionGroup(db, "items");
      
      let itemsQuery = query(itemsRef, where("company_code", "==", companyCode));
      if (branchName && branchName !== "전체") {
         const filterBranch = branchName === "본사 (Headquarters)" ? "본사" : branchName;
         itemsQuery = query(itemsRef, where("company_code", "==", companyCode), where("branch_name", "==", filterBranch));
      }

      const snapshot = await getDocs(itemsQuery);

      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data() as any;
        const qty = Number(data.quantity || 0);
        const price = Number(data.price || 0);
        totalAssetValue += Math.floor(qty * price);
      });

      // (Fallback for old architecture)
      if (snapshot.empty) {
        const invRef = collection(db, "Companies", companyCode, "inventory");
        const invSnap = await getDocs(invRef);
        invSnap.docs.forEach((docSnap) => {
          const data = docSnap.data() as any;
          const qty = Number(data.quantity || data.stock || 0);
          const price = Number(data.price || data.unit_price || 0);
          totalAssetValue += Math.floor(qty * price);
        });
      }

      // 2. 전월 스냅샷 대조
      let lastMonthValuation = 0;
      let inventoryGrowthRate: number | null = null;
      
      try {
        const d = new Date();
        const lastMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const lastMonthStr = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, "0")}`;
        
        const snapshotRef = doc(db, `Companies/${companyCode}/inventory_snapshots`, lastMonthStr);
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
    enabled: !!companyCode && isExecutive, // 권한이 있을 때만 쿼리 실행
    staleTime: 5 * 60 * 1000, // 5분
    gcTime: 10 * 60 * 1000,   // 10분
  });
}
